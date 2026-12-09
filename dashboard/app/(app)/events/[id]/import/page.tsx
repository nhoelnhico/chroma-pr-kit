import Link from 'next/link'
import { ImportForm } from '../../../forms'
import { getEvent } from '../data'

export default async function ImportPage({ params }: { params: Promise<{ id: string }> }) {
  const event = await getEvent((await params).id)
  return (
    <>
      <nav className="crumbs small"><Link href={`/events/${event.id}`}>← {event.name}</Link></nav>
      <h1>Import tracker CSV</h1>
      <p className="muted">
        Upload the Google Sheet tracker as CSV. Every numbered row under a section title (e.g. “PR &amp; AFFILIATES KOLS - DELIVER TO RECIPIENT”)
        becomes a recipient. Product columns (concealer shades, brushes…) are kept per person. Nothing is saved until you press Import.
      </p>
      <ImportForm eventId={event.id} />
    </>
  )
}
