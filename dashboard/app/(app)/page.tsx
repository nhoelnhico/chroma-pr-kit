import Link from 'next/link'
import type { RowDataPacket } from 'mysql2'
import { db } from '@/lib/db'
import type { Status } from '@/lib/importer'
import { cloudUsage, trackerConfigured } from '@/lib/tracker'
import { deliveryProgress, fmtDate } from '@/lib/ui'
import { NewEventDialog } from './forms'

export default async function EventsPage() {
  const [events] = await db.query<RowDataPacket[]>(
    'SELECT id, name, description, created_at, published_at, publish_error FROM events ORDER BY id DESC',
  )
  const [counts] = await db.query<RowDataPacket[]>('SELECT event_id, status, COUNT(*) n FROM recipients GROUP BY event_id, status')
  const byEvent = new Map<number, Partial<Record<Status, number>>>()
  for (const c of counts) byEvent.set(c.event_id, { ...byEvent.get(c.event_id), [c.status]: Number(c.n) })

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Events &amp; campaigns</h1>
          <p className="muted">Each event holds its own KOL / affiliate list. Publish an event to make it searchable on the public tracker.</p>
        </div>
        <button className="btn primary" command="show-modal" commandfor="new-event">+ New event</button>
      </div>

      <CloudUsageCard />

      {events.length === 0 ? (
        <p className="empty card">No events yet. Create one (e.g. “POT Concealer PR — Dec 2026”), then import the tracker CSV.</p>
      ) : (
        <ul className="event-grid">
          {events.map((e) => {
            const p = deliveryProgress(byEvent.get(e.id) ?? {})
            return (
              <li key={e.id} className="card event-card">
                <Link href={`/events/${e.id}`} className="stretched">
                  <h2>{e.name}</h2>
                </Link>
                {e.description && <p className="muted small clamp">{e.description}</p>}
                <label className="meter">
                  <span>
                    Delivered <b>{p.delivered}</b> of {p.total} <span className="muted">({p.pct}%)</span>
                  </span>
                  <progress value={p.delivered} max={p.total || 1} />
                </label>
                <p className="small">
                  {e.published_at ? (
                    <span className="pill live">On tracker · {fmtDate(e.published_at)}</span>
                  ) : (
                    <span className="pill off">Not on tracker</span>
                  )}
                  {e.publish_error && <span className="pill s-lack_info" title={e.publish_error}>Sync error</span>}
                </p>
              </li>
            )
          })}
        </ul>
      )}
      <NewEventDialog />
    </>
  )
}

async function CloudUsageCard() {
  if (!trackerConfigured())
    return <p className="card warn">Public tracker not connected. Set TRACKER_URL and TRACKER_SYNC_SECRET in .env.local.</p>
  try {
    const u = await cloudUsage()
    const pct = Math.round((u.rows / u.maxRows) * 100)
    return (
      <section className={`card usage${pct >= 80 ? ' near-full' : ''}`} aria-labelledby="usage-title">
        <label className="meter">
          <span id="usage-title">
            Public tracker storage: <b>{u.rows.toLocaleString()}</b> of {u.maxRows.toLocaleString()} recipient slots ({pct}%)
          </span>
          <progress value={u.rows} max={u.maxRows} />
        </label>
        {pct >= 80 && (
          <p className="small">
            Almost full. Download a backup of finished events, then use <b>Remove from tracker</b> on them. Their data stays on this dashboard.
          </p>
        )}
        {u.events.length > 0 && (
          <p className="small muted">
            Live: {u.events.map((e) => `${e.name} (${e.rows})`).join(' · ')}
          </p>
        )}
      </section>
    )
  } catch (e) {
    return <p className="card warn">Could not reach the public tracker: {(e as Error).message}</p>
  }
}
