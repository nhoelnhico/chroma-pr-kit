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
      <section className="card stack template-card" aria-labelledby="tpl-title">
        <h2 id="tpl-title">Starting a new list? Use the template</h2>
        <ul className="small">
          <li>One <b>section title</b> row (e.g. “PR &amp; AFFILIATES KOLS - DELIVER TO RECIPIENT”), then the <b>header row</b>, then one row per person.</li>
          <li><b>NO.</b> must be a number, or the row is skipped (the “e.g.” sample rows are skipped on purpose).</li>
          <li><b>STATUS</b>: PENDING, SHIPPED, DELIVERED, LACK INFO, RETURNED or REMOVED (blank = Pending).</li>
          <li>Product columns sit between <b>TIKTOK LINK</b> and <b>House/Building #</b>: rename, add or remove them for each campaign.</li>
          <li><b>EMAIL</b> is optional; it is used for delivery-update emails (Settings).</li>
        </ul>
        <div><a className="btn" href="/import-template" download>Download CSV template</a></div>
      </section>
      <ImportForm eventId={event.id} />
    </>
  )
}
