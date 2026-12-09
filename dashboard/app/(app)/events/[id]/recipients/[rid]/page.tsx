import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { RowDataPacket } from 'mysql2'
import { asItems, db } from '@/lib/db'
import { getEvent } from '../../data'
import { RecipientForm } from '../recipient-form'

export default async function EditRecipientPage({ params }: { params: Promise<{ id: string; rid: string }> }) {
  const { id, rid } = await params
  const event = await getEvent(id)
  const [[r]] = await db.query<RowDataPacket[]>('SELECT * FROM recipients WHERE id = ? AND event_id = ?', [Number(rid) || 0, event.id])
  if (!r) notFound()
  const items = Object.entries(asItems(r.items)).map(([k, v]) => `${k}: ${v}`).join('\n')
  const plain = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v == null ? null : String(v)]))
  return (
    <>
      <nav className="crumbs small"><Link href={`/events/${event.id}`}>← {event.name}</Link></nav>
      <h1>{r.name}</h1>
      <RecipientForm eventId={event.id} recipient={{ ...plain, items, id: r.id }} />
    </>
  )
}
