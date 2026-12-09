import Link from 'next/link'
import type { RowDataPacket } from 'mysql2'
import { db } from '@/lib/db'
import { STATUSES, type Status } from '@/lib/importer'
import { STATUS_LABEL, StatusPill, deliveryProgress, fmtDate } from '@/lib/ui'
import { quickUpdate } from '../../../actions'
import { BulkBar, DeleteEventDialog, EditEventDialog, TrackerButtons } from '../../forms'
import { getEvent } from './data'

const PAGE_SIZE = 100

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const event = await getEvent((await params).id)
  const sp = await searchParams
  const q = (sp.q ?? '').trim().slice(0, 100)
  const status = (STATUSES as readonly string[]).includes(sp.status ?? '') ? (sp.status as Status) : ''
  const group = (sp.group ?? '').slice(0, 150)
  const after = Math.max(0, Number(sp.after) || 0)

  const [counts] = await db.query<RowDataPacket[]>('SELECT status, COUNT(*) n FROM recipients WHERE event_id = ? GROUP BY status', [event.id])
  const byStatus = Object.fromEntries(counts.map((c) => [c.status, Number(c.n)])) as Partial<Record<Status, number>>
  const progress = deliveryProgress(byStatus)
  const [groups] = await db.query<RowDataPacket[]>('SELECT DISTINCT list_group FROM recipients WHERE event_id = ? ORDER BY list_group', [event.id])

  // Filters run in SQL; keyset pagination on id (index: event_id, status, id).
  const where = ['event_id = ?', 'id > ?']
  const args: (string | number)[] = [event.id, after]
  if (status) where.push('status = ?'), args.push(status)
  if (group) where.push('list_group = ?'), args.push(group)
  if (q) where.push('(name LIKE ? OR tracking_no LIKE ? OR city LIKE ? OR email LIKE ?)'), args.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`)
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, list_group, seq_no, status, tracking_no, name, email, notes, ig_link, tiktok_link, city, province, contact
     FROM recipients WHERE ${where.join(' AND ')} ORDER BY id LIMIT ${PAGE_SIZE + 1}`,
    args,
  )
  const hasMore = rows.length > PAGE_SIZE
  const page = rows.slice(0, PAGE_SIZE)
  const qs = (extra: Record<string, string | number>) =>
    '?' + new URLSearchParams(Object.entries({ q, status, group, ...extra }).filter(([, v]) => v !== '').map(([k, v]) => [k, String(v)]))

  return (
    <>
      <nav className="crumbs small"><Link href="/">← All events</Link></nav>
      <div className="page-head">
        <div>
          <h1>{event.name}</h1>
          {event.description && <p className="muted">{event.description}</p>}
          <p className="small">
            {event.published_at ? <span className="pill live">On tracker · last sync {fmtDate(event.published_at)}</span> : <span className="pill off">Not on tracker</span>}
          </p>
          {event.publish_error && (
            <p className="error small">Last tracker sync failed: {event.publish_error}. Press “Re-sync tracker now” to retry.</p>
          )}
        </div>
        <div className="head-actions">
          <TrackerButtons id={event.id} live={!!event.published_at} />
          <div className="row-actions">
            <Link className="btn" href={`/events/${event.id}/import`}>Import CSV</Link>
            <Link className="btn" href={`/events/${event.id}/recipients/new`}>+ Recipient</Link>
            <a className="btn" href={`/events/${event.id}/backup`} download>Backup CSV</a>
            <button className="btn ghost" command="show-modal" commandfor="edit-event">Edit</button>
            <button className="btn ghost danger-text" command="show-modal" commandfor="delete-event">Delete</button>
          </div>
        </div>
      </div>

      <section className="card stats" aria-label="Delivery progress">
        <label className="meter">
          <span>Delivered <b>{progress.delivered}</b> of {progress.total} ({progress.pct}%)</span>
          <progress value={progress.delivered} max={progress.total || 1} />
        </label>
        <ul className="status-counts">
          {STATUSES.map((s) => (
            <li key={s}>
              <Link href={qs({ status: status === s ? '' : s })} aria-current={status === s ? 'true' : undefined}>
                <StatusPill status={s} /> <b>{byStatus[s] ?? 0}</b>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <form className="filters" role="search">
        <input type="search" name="q" defaultValue={q} placeholder="Search name, tracking no., city" aria-label="Search recipients" />
        <select name="status" defaultValue={status} aria-label="Status">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <select name="group" defaultValue={group} aria-label="List">
          <option value="">All lists</option>
          {groups.map((g) => <option key={g.list_group} value={g.list_group}>{g.list_group || '(no list name)'}</option>)}
        </select>
        <button className="btn">Filter</button>
        {(q || status || group) && <Link href={`/events/${event.id}`} className="btn ghost">Clear</Link>}
      </form>

      {page.length === 0 ? (
        <p className="empty card">
          {q || status || group ? 'No recipients match these filters.' : <>No recipients yet. <Link href={`/events/${event.id}/import`}>Import the tracker CSV</Link> or add one by hand.</>}
        </p>
      ) : (
        <>
        <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="recipients-caption">
          <table className="recipients">
            <caption id="recipients-caption" className="sr-only">Recipients of {event.name}</caption>
            <colgroup>
              <col className="c-check" /><col className="c-name" /><col className="c-status" /><col className="c-track" /><col className="c-where" /><col className="c-save" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col"><input type="checkbox" id="select-all" form="bulk" key={`${after}-${q}-${status}-${group}`} aria-label="Select all on this page" /></th>
                <th scope="col">Name</th>
                <th scope="col">Status</th>
                <th scope="col">Tracking / OID</th>
                <th scope="col">Location &amp; contact</th>
                <th scope="col"><span className="sr-only">Save row</span></th>
              </tr>
            </thead>
            <tbody>
              {page.map((r) => (
                <tr key={r.id}>
                  <td className="pick">
                    <input type="checkbox" name="ids" value={r.id} form="bulk" aria-label={`Select ${r.name}`} />
                  </td>
                  <th scope="row">
                    <Link href={`/events/${event.id}/recipients/${r.id}`}>{r.name}</Link>
                    {r.email && <span className="mail-mark" title={`Gets email updates: ${r.email}`}> ✉</span>}
                    <span className="muted small block" title={r.list_group}>
                      {r.seq_no ? `#${r.seq_no} · ` : ''}{shortGroup(r.list_group)}{r.notes ? ` · ${r.notes}` : ''}
                    </span>
                    {(r.ig_link || r.tiktok_link) && (
                      <span className="socials small">
                        {r.ig_link && <a href={r.ig_link} target="_blank" rel="noreferrer">IG</a>}
                        {r.tiktok_link && <a href={r.tiktok_link} target="_blank" rel="noreferrer">TikTok</a>}
                      </span>
                    )}
                  </th>
                  <td>
                    <select name="status" form={`r-${r.id}`} defaultValue={r.status} aria-label={`Status of ${r.name}`} className={`s-${r.status.toLowerCase()}`}>
                      {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                    </select>
                  </td>
                  <td>
                    <input name="tracking_no" form={`r-${r.id}`} defaultValue={r.tracking_no ?? ''} maxLength={60} aria-label={`Tracking number of ${r.name}`} className="mono" />
                  </td>
                  <td className="small">
                    {[r.city, r.province].filter(Boolean).join(', ') || <span className="muted">No address</span>}
                    {r.contact && <span className="block mono muted">{r.contact}</span>}
                  </td>
                  <td>
                    <form id={`r-${r.id}`} action={quickUpdate.bind(null, r.id)}>
                      <button className="btn small">Save</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <BulkBar eventId={event.id} />
        </>
      )}
      <nav className="pager small" aria-label="Pages">
        {after > 0 && <Link href={qs({})}>« First page</Link>}
        {hasMore && <Link href={qs({ after: page[page.length - 1].id })}>Next {PAGE_SIZE} »</Link>}
      </nav>

      <EditEventDialog id={event.id} name={event.name} description={event.description} />
      <DeleteEventDialog id={event.id} name={event.name} live={!!event.published_at} />
    </>
  )
}

const shortGroup = (g: string) => g.replace(/\s*-\s*DELIVER TO.*$/i, '').slice(0, 40) || '—'
