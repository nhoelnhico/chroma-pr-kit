import { timingSafeEqual } from 'node:crypto'
import type { ResultSetHeader, RowDataPacket } from 'mysql2'
import { db, maxRows, STATUSES } from '@/lib/db'

// Called only by the on-prem dashboard. Bearer TRACKER_SYNC_SECRET on every request.
export const dynamic = 'force-dynamic'

function authorized(req: Request) {
  const secret = process.env.TRACKER_SYNC_SECRET
  if (!secret || secret.length < 32) return false
  const given = Buffer.from(req.headers.get('authorization') ?? '')
  const want = Buffer.from(`Bearer ${secret}`)
  return given.length === want.length && timingSafeEqual(given, want)
}
const fail = (status: number, error: string) => Response.json({ error }, { status })
const SLUG = /^[a-z0-9-]{1,160}$/

async function usage() {
  const [events] = await db.query<RowDataPacket[]>(
    `SELECT e.slug, e.name, e.synced_at, COUNT(r.id) \`rows\`
     FROM tracker_events e LEFT JOIN tracker_rows r ON r.event_slug = e.slug
     GROUP BY e.slug, e.name, e.synced_at ORDER BY e.synced_at DESC`,
  )
  const list = events.map((e) => ({ slug: e.slug, name: e.name, synced_at: e.synced_at, rows: Number(e.rows) }))
  return { rows: list.reduce((n, e) => n + e.rows, 0), maxRows: maxRows(), events: list }
}

export async function GET(req: Request) {
  if (!authorized(req)) return fail(401, 'Wrong sync secret')
  return Response.json(await usage())
}

/** Replace every row of one event. Body: { slug, name, rows: [{ ref_id, display_name, name_key, tracking_no, status, items }] } */
export async function PUT(req: Request) {
  if (!authorized(req)) return fail(401, 'Wrong sync secret')
  const body = await req.json().catch(() => null)
  if (!body || !SLUG.test(body.slug) || typeof body.name !== 'string' || !Array.isArray(body.rows)) return fail(400, 'Bad payload')

  const rows: unknown[][] = []
  for (const r of body.rows) {
    const items = r.items && typeof r.items === 'object' ? JSON.stringify(r.items) : null
    if (
      !Number.isInteger(r.ref_id) || typeof r.display_name !== 'string' || typeof r.name_key !== 'string' ||
      !STATUSES.includes(r.status) || (r.tracking_no != null && typeof r.tracking_no !== 'string') || (items && items.length > 4000)
    )
      return fail(400, `Bad row ${JSON.stringify(r).slice(0, 120)}`)
    rows.push([body.slug, r.ref_id, r.display_name.slice(0, 80), r.name_key.slice(0, 160), r.tracking_no?.slice(0, 60) || null, r.status, items])
  }

  const current = await usage()
  const others = current.rows - (current.events.find((e) => e.slug === body.slug)?.rows ?? 0)
  if (others + rows.length > current.maxRows)
    return fail(413, `Tracker is full: ${others} + ${rows.length} rows is over the ${current.maxRows} limit. Back up and remove finished events first.`)

  const conn = await db.getConnection()
  try {
    await conn.beginTransaction()
    await conn.execute('DELETE FROM tracker_rows WHERE event_slug = ?', [body.slug])
    for (let i = 0; i < rows.length; i += 500)
      await conn.query('INSERT INTO tracker_rows (event_slug, ref_id, display_name, name_key, tracking_no, status, items) VALUES ?', [rows.slice(i, i + 500)])
    await conn.execute(
      'INSERT INTO tracker_events (slug, name, synced_at) VALUES (?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE name = VALUES(name), synced_at = VALUES(synced_at)',
      [body.slug, body.name.slice(0, 150)],
    )
    await conn.commit()
  } catch (e) {
    await conn.rollback()
    throw e
  } finally {
    conn.release()
  }
  return Response.json({ ok: true, rows: rows.length })
}

/** Remove one event from the tracker. Body: { slug } */
export async function DELETE(req: Request) {
  if (!authorized(req)) return fail(401, 'Wrong sync secret')
  const body = await req.json().catch(() => null)
  if (!body || !SLUG.test(body.slug)) return fail(400, 'Bad payload')
  await db.execute('DELETE FROM tracker_rows WHERE event_slug = ?', [body.slug])
  const [r] = await db.execute<ResultSetHeader>('DELETE FROM tracker_events WHERE slug = ?', [body.slug])
  return Response.json({ ok: true, removed: r.affectedRows })
}
