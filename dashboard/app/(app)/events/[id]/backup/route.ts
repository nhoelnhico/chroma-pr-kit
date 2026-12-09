import type { RowDataPacket } from 'mysql2'
import { currentUser } from '@/lib/auth'
import { asItems, db, logActivity } from '@/lib/db'
import { toCsv } from '@/lib/importer'

// Full backup of one event (addresses included). Re-importable: same column names as the tracker sheet.
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return new Response('Sign in first', { status: 401 })
  const id = Number((await ctx.params).id)
  const [[event]] = await db.query<RowDataPacket[]>('SELECT id, name, slug FROM events WHERE id = ?', [id])
  if (!event) return new Response('Not found', { status: 404 })
  const [rows] = await db.query<RowDataPacket[]>('SELECT * FROM recipients WHERE event_id = ? ORDER BY list_group, id', [id])

  for (const r of rows) r.items = asItems(r.items)
  const itemKeys = [...new Set(rows.flatMap((r) => Object.keys(r.items)))]
  const head = ['NO.', 'STATUS', 'OID/TRACKER', 'NAME', 'EMAIL', 'IG LINK', 'TIKTOK LINK', ...itemKeys, 'House/Building #', 'Street', 'Barangay',
    'City/Municipality', 'Province', 'Zip Code', 'Pin Address/Nearby', 'Contact Number', 'Emergency Contact Number']
  const out: (string | number | null)[][] = []
  let group: string | null = null
  let n = 0
  for (const r of rows) {
    if (r.list_group !== group) {
      if (group !== null) out.push([])
      out.push([r.list_group || event.name]) // section title row, like the original sheet
      out.push(head)
      group = r.list_group
      n = 0
    }
    n++
    out.push([r.seq_no ?? n, // the importer needs a number in NO.
       r.status.replace('_', ' '), r.tracking_no, `${r.name}${r.notes ? ` (${r.notes})` : ''}`, r.email, r.ig_link, r.tiktok_link,
      ...itemKeys.map((k) => r.items[k] ?? ''), r.house, r.street, r.barangay, r.city, r.province, r.zip, r.landmark, r.contact, r.emergency_contact])
  }
  await logActivity(user.id, 'event.backup', id, `${rows.length} rows`)
  const stamp = new Date().toISOString().slice(0, 10)
  return new Response(toCsv(out), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${event.slug}-backup-${stamp}.csv"`,
      'cache-control': 'no-store',
    },
  })
}
