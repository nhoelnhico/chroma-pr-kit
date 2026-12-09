import 'server-only'
import type { RowDataPacket } from 'mysql2'
import { asItems, db } from './db'

// Talks to the public tracker (web/ on Vercel). Only name, status, tracking no. and items leave
// this machine: addresses and phone numbers stay on-prem.

export type CloudUsage = {
  rows: number
  maxRows: number
  events: { slug: string; name: string; rows: number; synced_at: string }[]
}

async function call(method: 'GET' | 'PUT' | 'DELETE', body?: unknown) {
  const url = process.env.TRACKER_URL
  const secret = process.env.TRACKER_SYNC_SECRET
  if (!url || !secret) throw new Error('TRACKER_URL / TRACKER_SYNC_SECRET are not set in .env.local')
  const res = await fetch(new URL('/api/sync', url), {
    method,
    headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? `Tracker answered HTTP ${res.status}`)
  return data
}

export const trackerConfigured = () => !!(process.env.TRACKER_URL && process.env.TRACKER_SYNC_SECRET)

export async function cloudUsage(): Promise<CloudUsage> {
  return call('GET')
}

/** "Merlo dela Peña Quiambao" -> "merlo dela pena quiambao" (search key) */
export const nameKey = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

/** "Merlo dela Peña Quiambao" -> "Merlo Q." (what the public page shows) */
export const maskName = (s: string) => {
  const parts = s.trim().split(/\s+/)
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0]
}

/** Replace the event's rows on the tracker with the current on-prem data. Records success/failure on the event. */
export async function publishEvent(eventId: number) {
  const [[event]] = await db.query<RowDataPacket[]>('SELECT id, name, slug FROM events WHERE id = ?', [eventId])
  if (!event) throw new Error('Event not found')
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, name, status, tracking_no, items FROM recipients
     WHERE event_id = ? AND status <> 'REMOVED' ORDER BY id`,
    [eventId],
  )
  try {
    await call('PUT', {
      slug: event.slug,
      name: event.name,
      rows: rows.map((r) => ({
        ref_id: r.id,
        display_name: maskName(r.name),
        name_key: nameKey(r.name),
        tracking_no: r.tracking_no,
        status: r.status,
        items: asItems(r.items),
      })),
    })
    await db.execute('UPDATE events SET published_at = NOW(), publish_error = NULL WHERE id = ?', [eventId])
  } catch (e) {
    await db.execute('UPDATE events SET publish_error = ? WHERE id = ?', [String((e as Error).message).slice(0, 500), eventId])
    throw e
  }
  return rows.length
}

export async function unpublishEvent(eventId: number) {
  const [[event]] = await db.query<RowDataPacket[]>('SELECT slug FROM events WHERE id = ?', [eventId])
  if (!event) throw new Error('Event not found')
  await call('DELETE', { slug: event.slug })
  await db.execute('UPDATE events SET published_at = NULL, publish_error = NULL WHERE id = ?', [eventId])
}

/** After an edit: keep the tracker in step if the event is live. Never fails the edit itself. */
export async function republishIfLive(eventId: number) {
  const [[e]] = await db.query<RowDataPacket[]>('SELECT published_at FROM events WHERE id = ?', [eventId])
  if (e?.published_at) await publishEvent(eventId).catch(() => {}) // error is saved on events.publish_error
}
