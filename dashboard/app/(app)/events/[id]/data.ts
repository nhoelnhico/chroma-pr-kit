import 'server-only'
import type { RowDataPacket } from 'mysql2'
import { notFound } from 'next/navigation'
import { db } from '@/lib/db'

export async function getEvent(idParam: string) {
  const id = Number(idParam)
  if (!Number.isInteger(id) || id < 1) notFound()
  const [[event]] = await db.query<RowDataPacket[]>(
    'SELECT id, name, slug, description, created_at, published_at, publish_error FROM events WHERE id = ?',
    [id],
  )
  if (!event) notFound()
  return event as { id: number; name: string; slug: string; description: string | null; created_at: string; published_at: string | null; publish_error: string | null }
}
