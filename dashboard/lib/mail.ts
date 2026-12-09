import 'server-only'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import nodemailer from 'nodemailer'
import { db, logActivity } from './db'
import type { Status } from './importer'

// Gmail SMTP settings live in the `settings` table, edited on /settings.
// The app password is encrypted with a key derived from SESSION_SECRET:
// changing SESSION_SECRET means re-entering the app password.

export type MailSettings = {
  smtp_user: string
  has_pass: boolean
  from_name: string
  reply_to: string
  notify_enabled: boolean
  notify_statuses: Status[]
}

export const NOTIFIABLE: Status[] = ['SHIPPED', 'DELIVERED', 'LACK_INFO', 'RETURNED']

const key = () => createHash('sha256').update(`grwm-settings:${process.env.SESSION_SECRET ?? ''}`).digest()

export function encrypt(plain: string) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.')
}

function decrypt(stored: string) {
  const [iv, tag, data] = stored.split('.').map((s) => Buffer.from(s, 'base64'))
  const d = createDecipheriv('aes-256-gcm', key(), iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(data), d.final()]).toString('utf8')
}

async function readAll() {
  const [rows] = await db.query<RowDataPacket[]>('SELECT name, value FROM settings')
  return Object.fromEntries(rows.map((r) => [r.name, r.value ?? ''])) as Record<string, string>
}

export async function getMailSettings(): Promise<MailSettings> {
  const s = await readAll()
  return {
    smtp_user: s.smtp_user ?? '',
    has_pass: !!s.smtp_pass,
    from_name: s.from_name || 'GRWM Cosmetics PR',
    reply_to: s.reply_to ?? '',
    notify_enabled: s.notify_enabled === '1',
    notify_statuses: (s.notify_statuses ?? NOTIFIABLE.join(',')).split(',').filter((x): x is Status => NOTIFIABLE.includes(x as Status)),
  }
}

export async function saveSettings(values: Record<string, string | null>) {
  for (const [name, value] of Object.entries(values))
    await db.execute('INSERT INTO settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)', [name, value])
}

async function transport() {
  const s = await readAll()
  if (!s.smtp_user || !s.smtp_pass) throw new Error('Gmail is not set up yet (Settings → Email).')
  let pass: string
  try {
    pass = decrypt(s.smtp_pass)
  } catch {
    throw new Error('Saved app password can no longer be read (SESSION_SECRET changed). Enter it again in Settings.')
  }
  return {
    s,
    tx: nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: s.smtp_user, pass } }),
  }
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const COPY: Record<string, { subject: string; line: string }> = {
  SHIPPED: { subject: 'Your GRWM package is on the way', line: 'Good news: your GRWM PR package has shipped and is on its way to you.' },
  DELIVERED: { subject: 'Your GRWM package has been delivered', line: 'Your GRWM PR package has been delivered. Enjoy, and tag us when you get ready with GRWM!' },
  LACK_INFO: { subject: 'We need your details for your GRWM package', line: 'We could not ship your GRWM PR package yet because your address or contact details are incomplete. Please reply to this email with your complete details.' },
  RETURNED: { subject: 'Your GRWM package was returned to us', line: 'The courier could not deliver your GRWM PR package and it was returned to us. Please reply to this email so we can arrange a re-delivery.' },
}

function render(name: string, status: string, tracking: string | null, eventName: string) {
  const copy = COPY[status]
  const base = process.env.TRACKER_URL ?? ''
  const link = base && tracking ? `${base.replace(/\/$/, '')}/?q=${encodeURIComponent(tracking)}#results` : base
  const first = name.split(/\s+/)[0]
  const text = [
    `Hi ${first},`, '', copy.line, '',
    tracking ? `Tracking / order no.: ${tracking}` : '',
    link ? `Track your package: ${link}` : '', '',
    `— GRWM Cosmetics PR team (${eventName})`,
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n')
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#2b1b22">
  <p style="color:#b7306b;font-weight:bold;letter-spacing:2px;font-size:12px;text-transform:uppercase">${esc(eventName)}</p>
  <p>Hi ${esc(first)},</p><p>${esc(copy.line)}</p>
  ${tracking ? `<p>Tracking / order no.: <b style="font-family:monospace;font-size:16px">${esc(tracking)}</b></p>` : ''}
  ${link ? `<p><a href="${esc(link)}" style="display:inline-block;background:#b7306b;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">Track my package</a></p>` : ''}
  <p style="color:#74626a;font-size:13px">GRWM Cosmetics · Chromaesthetics Inc.</p></div>`
  return { subject: copy.subject, text, html }
}

/**
 * Email the KOL about their new status, if notifications are on for that status and they have an email.
 * Never throws: the outcome goes to the activity log.
 */
export async function notifyStatus(userId: number, recipientId: number) {
  try {
    const settings = await getMailSettings()
    const [[r]] = await db.query<RowDataPacket[]>(
      'SELECT r.name, r.email, r.status, r.tracking_no, r.event_id, e.name event_name FROM recipients r JOIN events e ON e.id = r.event_id WHERE r.id = ?',
      [recipientId],
    )
    if (!r?.email || !settings.notify_enabled || !settings.notify_statuses.includes(r.status)) return
    const { s, tx } = await transport()
    const msg = render(r.name, r.status, r.tracking_no, r.event_name)
    await tx.sendMail({ from: { name: s.from_name || 'GRWM Cosmetics PR', address: s.smtp_user }, replyTo: s.reply_to || undefined, to: r.email, ...msg })
    await logActivity(userId, 'email.sent', r.event_id, `#${recipientId} ${r.status} → ${r.email}`)
  } catch (e) {
    const msg = (e as Error).message
    const why = /Invalid login|535/.test(msg) ? 'Gmail refused the login (check address / app password in Settings)' : msg
    await logActivity(userId, 'email.failed', null, `#${recipientId}: ${why}`).catch(() => {})
  }
}

export async function sendTestEmail(to: string) {
  const { s, tx } = await transport()
  const msg = render('Test', 'SHIPPED', 'MP0000000000', 'Test email from the PR dashboard')
  await tx.sendMail({ from: { name: s.from_name || 'GRWM Cosmetics PR', address: s.smtp_user }, replyTo: s.reply_to || undefined, to, ...msg, subject: `[Test] ${msg.subject}` })
}
