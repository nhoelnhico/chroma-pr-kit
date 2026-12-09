import 'server-only'
import type { RowDataPacket } from 'mysql2'
import { asItems, db, type Status } from './db'

export type Match = {
  event_name: string
  display_name: string
  tracking_no: string | null
  status: Status
  items: Record<string, string> | null
}

/** Same normalisation the dashboard uses for name_key. */
export const nameKey = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

/**
 * Tracking number: exact match. Name: every word must appear (2+ words, 2+ letters each),
 * so one letter can't list everyone. Max 10 results, masked names only.
 */
export async function search(raw: string): Promise<{ error: string } | { matches: Match[] }> {
  const q = raw.trim().slice(0, 100)
  const compact = q.replace(/[\s-]/g, '').toUpperCase()
  const select = `SELECT e.name event_name, r.display_name, r.tracking_no, r.status, r.items
                  FROM tracker_rows r JOIN tracker_events e ON e.slug = r.event_slug`
  if (/^[A-Z0-9]{8,40}$/.test(compact) && /\d{5}/.test(compact)) {
    const [rows] = await db.query<RowDataPacket[]>(`${select} WHERE r.tracking_no = ? LIMIT 10`, [compact])
    return { matches: rows.map((r) => ({ ...r, items: asItems(r.items) }) as Match) }
  }
  const words = nameKey(q).split(' ').filter(Boolean)
  if (words.length < 2 || words.some((w) => w.length < 2))
    return { error: 'Type your first and last name, or your tracking / order number.' }
  // ponytail: LIKE '%word%' scans tracker_rows; fine up to CLOUD_MAX_ROWS (20k). Add a FULLTEXT index past ~200k rows.
  const [rows] = await db.query<RowDataPacket[]>(
    `${select} WHERE ${words.map(() => 'r.name_key LIKE ?').join(' AND ')} ORDER BY e.synced_at DESC LIMIT 10`,
    words.map((w) => `%${w}%`),
  )
  return { matches: rows.map((r) => ({ ...r, items: asItems(r.items) }) as Match) }
}
