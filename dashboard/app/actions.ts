'use server'

import type { ResultSetHeader, RowDataPacket } from 'mysql2'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { endSession, requireUser, startSession, verifyPassword } from '@/lib/auth'
import { db, logActivity } from '@/lib/db'
import { importTracker, STATUSES, type ImportedSection, type Status } from '@/lib/importer'
import { encrypt, getMailSettings, NOTIFIABLE, notifyStatus, saveSettings, sendTestEmail } from '@/lib/mail'
import { publishEvent, republishIfLive, unpublishEvent } from '@/lib/tracker'

export type FormState = { error?: string; ok?: string } | undefined

const text = (fd: FormData, key: string, max: number) => {
  const v = String(fd.get(key) ?? '').trim().replace(/\s+/g, ' ')
  return v ? v.slice(0, max) : null
}
const url = (fd: FormData, key: string) => {
  const v = text(fd, key, 255)
  return v && /^https?:\/\//i.test(v) ? v : null // never store javascript: or other schemes we later render as links
}
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/
const email = (fd: FormData, key: string) => {
  const v = text(fd, key, 190)?.toLowerCase() ?? null
  return v && EMAIL.test(v) ? v : null
}
// ponytail: after() is best-effort (lost if the server stops mid-send); the activity log shows sent/failed. Queue table if that matters.
const notifyLater = (userId: number, ...recipientIds: number[]) =>
  after(async () => {
    for (const id of recipientIds) await notifyStatus(userId, id) // one at a time: Gmail throttles parallel logins
  })
const status = (fd: FormData): Status => {
  const s = String(fd.get('status'))
  return (STATUSES as readonly string[]).includes(s) ? (s as Status) : 'PENDING'
}

// ---------- auth ----------

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const username = text(fd, 'username', 60) ?? ''
  const password = String(fd.get('password') ?? '')
  const [[user]] = await db.query<RowDataPacket[]>('SELECT id, username, password_hash FROM users WHERE username = ?', [username])
  if (!user || !(await verifyPassword(password, user.password_hash))) return { error: 'Wrong username or password.' }
  await startSession(user.id, user.username)
  await logActivity(user.id, 'login', null)
  redirect('/')
}

export async function logout() {
  await endSession()
  redirect('/login')
}

// ---------- events ----------

export async function createEvent(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser()
  const name = text(fd, 'name', 150)
  if (!name) return { error: 'Give the event a name.' }
  const slug = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event'
  let id: number
  try {
    const [r] = await db.execute<ResultSetHeader>('INSERT INTO events (name, slug, description) VALUES (?, ?, ?)', [
      name,
      slug,
      text(fd, 'description', 500),
    ])
    id = r.insertId
  } catch (e) {
    if ((e as { code?: string }).code === 'ER_DUP_ENTRY') return { error: 'An event with this name already exists.' }
    throw e
  }
  await logActivity(user.id, 'event.create', id, name)
  redirect(`/events/${id}`)
}

export async function updateEvent(eventId: number, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser()
  const name = text(fd, 'name', 150)
  if (!name) return { error: 'Give the event a name.' }
  // slug stays fixed: it is the event's key on the public tracker
  await db.execute('UPDATE events SET name = ?, description = ? WHERE id = ?', [name, text(fd, 'description', 500), eventId])
  await logActivity(user.id, 'event.update', eventId, name)
  await republishIfLive(eventId)
  revalidatePath(`/events/${eventId}`)
  return { ok: 'Saved.' }
}

export async function deleteEvent(eventId: number, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser()
  const [[event]] = await db.query<RowDataPacket[]>('SELECT name, published_at FROM events WHERE id = ?', [eventId])
  if (!event) redirect('/')
  if (String(fd.get('confirm') ?? '').trim() !== 'DELETE') return { error: 'Type DELETE to confirm.' }
  if (event.published_at) {
    try {
      await unpublishEvent(eventId)
    } catch (e) {
      return { error: `Could not remove it from the public tracker first: ${(e as Error).message}` }
    }
  }
  await db.execute('DELETE FROM events WHERE id = ?', [eventId]) // recipients cascade
  await logActivity(user.id, 'event.delete', eventId, event.name)
  redirect('/')
}

export async function publish(eventId: number, _: FormState): Promise<FormState> {
  const user = await requireUser()
  try {
    const n = await publishEvent(eventId)
    await logActivity(user.id, 'tracker.publish', eventId, `${n} rows`)
    revalidatePath('/', 'layout')
    return { ok: `Published ${n} recipients to the tracker.` }
  } catch (e) {
    revalidatePath('/', 'layout')
    return { error: (e as Error).message }
  }
}

export async function unpublish(eventId: number, _: FormState): Promise<FormState> {
  const user = await requireUser()
  try {
    await unpublishEvent(eventId)
    await logActivity(user.id, 'tracker.remove', eventId)
    revalidatePath('/', 'layout')
    return { ok: 'Removed from the public tracker. The data is still here on the dashboard.' }
  } catch (e) {
    return { error: (e as Error).message }
  }
}

// ---------- recipients ----------

export async function quickUpdate(recipientId: number, fd: FormData) {
  const user = await requireUser()
  const [[r]] = await db.query<RowDataPacket[]>('SELECT event_id, status FROM recipients WHERE id = ?', [recipientId])
  if (!r) return
  const s = status(fd)
  const tracking = text(fd, 'tracking_no', 60)?.toUpperCase() ?? null
  await db.execute('UPDATE recipients SET status = ?, tracking_no = ? WHERE id = ?', [s, tracking, recipientId])
  await logActivity(user.id, 'recipient.status', r.event_id, `#${recipientId} ${s} ${tracking ?? ''}`)
  if (s !== r.status) notifyLater(user.id, recipientId)
  await republishIfLive(r.event_id)
  revalidatePath(`/events/${r.event_id}`)
}

/** Items textarea: one "Product: shades" per line. */
function parseItems(raw: string) {
  const items: Record<string, string> = {}
  for (const line of raw.split(/\r?\n/)) {
    const i = line.indexOf(':')
    const key = (i > 0 ? line.slice(0, i) : line).trim().slice(0, 80)
    const value = (i > 0 ? line.slice(i + 1) : '').trim().slice(0, 300)
    if (key) items[key] = value
  }
  return items
}

export async function saveRecipient(eventId: number, recipientId: number | null, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser()
  const name = text(fd, 'name', 150)
  if (!name) return { error: 'Name is required.' }
  const mail = email(fd, 'email')
  if (text(fd, 'email', 190) && !mail) return { error: 'That email address does not look right.' }
  const [[before]] = recipientId
    ? await db.query<RowDataPacket[]>('SELECT status FROM recipients WHERE id = ? AND event_id = ?', [recipientId, eventId])
    : [[undefined]]
  const values = [
    text(fd, 'list_group', 150) ?? '',
    status(fd),
    text(fd, 'tracking_no', 60)?.toUpperCase() ?? null,
    name,
    mail,
    text(fd, 'notes', 255),
    url(fd, 'ig_link'),
    url(fd, 'tiktok_link'),
    JSON.stringify(parseItems(String(fd.get('items') ?? ''))),
    text(fd, 'house', 150),
    text(fd, 'street', 150),
    text(fd, 'barangay', 150),
    text(fd, 'city', 150),
    text(fd, 'province', 150),
    text(fd, 'zip', 10),
    text(fd, 'landmark', 255),
    text(fd, 'contact', 40),
    text(fd, 'emergency_contact', 80),
  ]
  const cols = 'list_group, status, tracking_no, name, email, notes, ig_link, tiktok_link, items, house, street, barangay, city, province, zip, landmark, contact, emergency_contact'
  if (recipientId) {
    const [r] = await db.execute<ResultSetHeader>(
      `UPDATE recipients SET ${cols.split(', ').map((c) => `${c} = ?`).join(', ')} WHERE id = ? AND event_id = ?`,
      [...values, recipientId, eventId],
    )
    if (!r.affectedRows) return { error: 'This recipient no longer exists.' }
  } else {
    const [ins] = await db.execute<ResultSetHeader>(`INSERT INTO recipients (event_id, ${cols}) VALUES (?${', ?'.repeat(values.length)})`, [eventId, ...values])
    recipientId = ins.insertId
  }
  await logActivity(user.id, before ? 'recipient.update' : 'recipient.create', eventId, name)
  if (values[1] !== before?.status) notifyLater(user.id, recipientId)
  await republishIfLive(eventId)
  redirect(`/events/${eventId}`)
}

export async function deleteRecipient(eventId: number, recipientId: number) {
  const user = await requireUser()
  await db.execute('DELETE FROM recipients WHERE id = ? AND event_id = ?', [recipientId, eventId])
  await logActivity(user.id, 'recipient.delete', eventId, `#${recipientId}`)
  await republishIfLive(eventId)
  redirect(`/events/${eventId}`)
}

// ---------- CSV import ----------

export type ImportState =
  | {
      error?: string
      csv?: string
      fileName?: string
      replace?: boolean
      total?: number
      preview?: { group: string; warnings: string[]; count: number; sample: ImportedSection['rows'] }[]
    }
  | undefined

const MAX_IMPORT_BYTES = 2 * 1024 * 1024

export async function importCsv(eventId: number, _: ImportState, fd: FormData): Promise<ImportState> {
  const user = await requireUser()
  // Preview returns the CSV text; the commit step posts it back (React resets the file input after an action).
  const file = fd.get('file')
  const picked = file instanceof File && file.size > 0
  let csv = picked ? '' : String(fd.get('csv') ?? '')
  const fileName = picked ? file.name : String(fd.get('file_name') ?? '').slice(0, 200)
  if (picked) {
    if (file.size > MAX_IMPORT_BYTES) return { error: 'File is larger than 2 MB. Is this the right CSV?' }
    if (!/\.csv$/i.test(file.name)) return { error: 'Upload a .csv file (Google Sheets: File → Download → CSV).' }
    csv = await file.text()
  }
  if (!csv) return { error: 'Choose the CSV file exported from the tracker sheet.' }
  if (csv.length > MAX_IMPORT_BYTES) return { error: 'File is larger than 2 MB. Is this the right CSV?' }

  const sections = importTracker(csv)
  const rows = sections.flatMap((s) => s.rows)
  if (!rows.length) return { error: 'No numbered rows with a NAME were found in this file.' }

  if (fd.get('mode') !== 'commit') {
    return {
      csv,
      fileName,
      replace: fd.get('replace') === 'on',
      total: rows.length,
      preview: sections.map((s) => ({ group: s.group, warnings: s.warnings, count: s.rows.length, sample: s.rows.slice(0, 3) })),
    }
  }

  const conn = await db.getConnection()
  try {
    await conn.beginTransaction()
    if (fd.get('replace') === 'on') await conn.execute('DELETE FROM recipients WHERE event_id = ?', [eventId])
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500)
      await conn.query(
        `INSERT INTO recipients (event_id, list_group, seq_no, status, tracking_no, name, email, notes, ig_link, tiktok_link, items,
           house, street, barangay, city, province, zip, landmark, contact, emergency_contact) VALUES ?`,
        [
          chunk.map((r) => [
            eventId, r.list_group.slice(0, 150), r.seq_no, r.status, r.tracking_no?.slice(0, 60) ?? null, r.name.slice(0, 150), r.email,
            r.notes?.slice(0, 255) ?? null, r.ig_link && /^https?:\/\//i.test(r.ig_link) ? r.ig_link : null,
            r.tiktok_link && /^https?:\/\//i.test(r.tiktok_link) ? r.tiktok_link : null, JSON.stringify(r.items),
            r.house, r.street, r.barangay, r.city, r.province, r.zip, r.landmark, r.contact?.slice(0, 40) ?? null,
            r.emergency_contact?.slice(0, 80) ?? null,
          ]),
        ],
      )
    }
    await conn.commit()
  } catch (e) {
    await conn.rollback()
    return { error: `Import failed, nothing was saved: ${(e as Error).message}` }
  } finally {
    conn.release()
  }
  await logActivity(user.id, 'recipient.import', eventId, `${rows.length} rows from ${fileName}${fd.get('replace') === 'on' ? ' (replaced)' : ''}`)
  await republishIfLive(eventId)
  redirect(`/events/${eventId}`)
}

// ---------- settings ----------

export async function saveMailSettings(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser()
  const smtpUser = email(fd, 'smtp_user')
  if (text(fd, 'smtp_user', 190) && !smtpUser) return { error: 'Gmail address does not look right.' }
  const replyTo = email(fd, 'reply_to')
  if (text(fd, 'reply_to', 190) && !replyTo) return { error: 'Reply-to address does not look right.' }
  const pass = String(fd.get('smtp_pass') ?? '').replace(/\s+/g, '') // Google shows app passwords as "abcd efgh ijkl mnop"
  if (pass && pass.length !== 16) return { error: 'A Gmail app password is 16 letters (spaces are fine). Leave it blank to keep the saved one.' }
  const enabled = fd.get('notify_enabled') === 'on'
  if (enabled && !smtpUser) return { error: 'Enter the Gmail address before turning notifications on.' }
  const statuses = fd.getAll('notify_statuses').map(String).filter((x) => NOTIFIABLE.includes(x as Status))
  const values: Record<string, string | null> = {
    smtp_user: smtpUser,
    from_name: text(fd, 'from_name', 80),
    reply_to: replyTo,
    notify_enabled: enabled ? '1' : '0',
    notify_statuses: statuses.join(','),
  }
  if (pass) values.smtp_pass = encrypt(pass)
  if (fd.get('clear_pass') === 'on') values.smtp_pass = null
  if (enabled && !pass && !(await getMailSettings()).has_pass) return { error: 'Enter the Gmail app password before turning notifications on.' }
  await saveSettings(values)
  await logActivity(user.id, 'settings.email', null, `user=${smtpUser ?? '-'} notify=${enabled ? statuses.join('/') || 'none' : 'off'}${pass ? ' (app password changed)' : ''}`)
  revalidatePath('/settings')
  return { ok: 'Saved.' }
}

export async function testMail(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser()
  const to = email(fd, 'to')
  if (!to) return { error: 'Enter the address to send the test to.' }
  try {
    await sendTestEmail(to)
    await logActivity(user.id, 'email.test', null, to)
    return { ok: `Test email sent to ${to}. Check the inbox (and spam).` }
  } catch (e) {
    const msg = (e as Error).message
    return { error: /Invalid login|535/.test(msg) ? 'Gmail refused the login. Check the address and app password (2-Step Verification must be on).' : msg }
  }
}

// ---------- bulk actions (checkboxes on the event page) ----------

export async function bulkUpdate(eventId: number, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser()
  const ids = [...new Set(fd.getAll('ids').map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 500)
  if (!ids.length) return { error: 'Tick at least one recipient first.' }
  const op = fd.get('op')

  if (op === 'delete') {
    const [r] = await db.query<ResultSetHeader>('DELETE FROM recipients WHERE event_id = ? AND id IN (?)', [eventId, ids])
    await logActivity(user.id, 'recipient.bulk_delete', eventId, `${r.affectedRows} rows: #${ids.join(', #')}`)
    await republishIfLive(eventId)
    revalidatePath(`/events/${eventId}`)
    return { ok: `Deleted ${r.affectedRows} recipient${r.affectedRows === 1 ? '' : 's'}.` }
  }

  if (op === 'status') {
    const s = String(fd.get('bulk_status'))
    if (!(STATUSES as readonly string[]).includes(s)) return { error: 'Choose the new status.' }
    const [before] = await db.query<RowDataPacket[]>('SELECT id, status FROM recipients WHERE event_id = ? AND id IN (?)', [eventId, ids])
    const changed = before.filter((r) => r.status !== s).map((r) => r.id as number)
    if (changed.length) await db.query('UPDATE recipients SET status = ? WHERE event_id = ? AND id IN (?)', [s, eventId, changed])
    await logActivity(user.id, 'recipient.bulk_status', eventId, `${changed.length} → ${s}: #${changed.join(', #')}`)
    if (changed.length) notifyLater(user.id, ...changed)
    await republishIfLive(eventId)
    revalidatePath(`/events/${eventId}`)
    return { ok: `${changed.length} recipient${changed.length === 1 ? '' : 's'} set to ${s.replace('_', ' ').toLowerCase()}${changed.length < before.length ? ` (${before.length - changed.length} already were)` : ''}.` }
  }
  return { error: 'Unknown action.' }
}
