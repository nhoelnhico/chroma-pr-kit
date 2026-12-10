'use client'
import { useActionState, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { STATUSES } from '@/lib/importer'
import { STATUS_LABEL } from '@/lib/ui'
import { bulkUpdate, createEvent, deleteEvent, importCsv, publish, unpublish, updateEvent, type FormState } from '../actions'

export function NewEventDialog() {
  const [state, action, pending] = useActionState(createEvent, undefined)
  return (
    <dialog id="new-event" aria-labelledby="new-event-title" closedby="any">
      <form action={action} className="stack">
        <h1 id="new-event-title">New event</h1>
        <label>
          Event / campaign name
          <input name="name" required maxLength={150} placeholder="POT Concealer PR — Dec 2026" autoFocus />
        </label>
        <label>
          Notes <span className="muted">(optional)</span>
          <textarea name="description" maxLength={500} rows={3} />
        </label>
        <p role="status" className="error">{state?.error}</p>
        <div className="actions">
          <button type="button" className="btn ghost" command="close" commandfor="new-event">Cancel</button>
          <button className="btn primary" disabled={pending}>Create event</button>
        </div>
      </form>
    </dialog>
  )
}

export function EditEventDialog({ id, name, description }: { id: number; name: string; description: string | null }) {
  const [state, action, pending] = useActionState(updateEvent.bind(null, id), undefined)
  return (
    <dialog id="edit-event" aria-labelledby="edit-event-title" closedby="any">
      <form action={action} className="stack">
        <h1 id="edit-event-title">Edit event</h1>
        <label>
          Event / campaign name
          <input name="name" required maxLength={150} defaultValue={name} />
        </label>
        <label>
          Notes
          <textarea name="description" maxLength={500} rows={3} defaultValue={description ?? ''} />
        </label>
        <Msg state={state} />
        <div className="actions">
          <button type="button" className="btn ghost" command="close" commandfor="edit-event">Close</button>
          <button className="btn primary" disabled={pending}>Save</button>
        </div>
      </form>
    </dialog>
  )
}

export function DeleteEventDialog({ id, name, live }: { id: number; name: string; live: boolean }) {
  const [state, action, pending] = useActionState(deleteEvent.bind(null, id), undefined)
  return (
    <dialog id="delete-event" aria-labelledby="delete-event-title">
      <form action={action} className="stack">
        <h1 id="delete-event-title">Delete “{name}”?</h1>
        <p>
          This permanently deletes the event and every recipient in it from this dashboard
          {live && ' and removes it from the public tracker'}. <b>Download a backup first</b>; it cannot be undone.
        </p>
        <a className="btn" href={`/events/${id}/backup`} download>Download backup (CSV)</a>
        <label>
          Type DELETE to confirm
          <input name="confirm" required pattern="DELETE" autoComplete="off" />
        </label>
        <Msg state={state} />
        <div className="actions">
          <button type="button" className="btn ghost" command="close" commandfor="delete-event" autoFocus>Keep event</button>
          <button className="btn danger" disabled={pending}>Delete permanently</button>
        </div>
      </form>
    </dialog>
  )
}

export function TrackerButtons({ id, live }: { id: number; live: boolean }) {
  const [pubState, pubAction, pubPending] = useActionState(publish.bind(null, id), undefined)
  const [unState, unAction, unPending] = useActionState(unpublish.bind(null, id), undefined)
  return (
    <div className="tracker-buttons">
      <form action={pubAction}>
        <button className="btn primary" disabled={pubPending}>
          {pubPending ? 'Publishing…' : live ? 'Re-sync tracker now' : 'Publish to tracker'}
        </button>
      </form>
      {live && (
        <form action={unAction}>
          <button className="btn ghost" disabled={unPending}>{unPending ? 'Removing…' : 'Remove from tracker'}</button>
        </form>
      )}
      <Msg state={pubState ?? unState} />
    </div>
  )
}

export function ImportForm({ eventId }: { eventId: number }) {
  const [state, action, pending] = useActionState(importCsv.bind(null, eventId), undefined)
  return (
    <form action={action} className="card stack">
      <label>
        Tracker CSV <span className="muted">(Google Sheets → File → Download → Comma-separated values)</span>
        <input type="file" name="file" accept=".csv,text/csv" required={!state?.csv} />
      </label>
      {state?.csv && (
        <>
          <input type="hidden" name="csv" value={state.csv} />
          <input type="hidden" name="file_name" value={state.fileName} />
          <p className="small muted">Previewing <b>{state.fileName}</b>. Pick another file and press Preview to change it.</p>
        </>
      )}
      <label className="check">
        <input type="checkbox" name="replace" defaultChecked={state?.replace} /> Replace everyone already in this event (otherwise rows are added)
      </label>
      <p role="status" className="error">{state?.error}</p>

      {state?.preview && (
        <section aria-labelledby="preview-title" className="stack">
          <h2 id="preview-title">Preview: {state.total} recipients found</h2>
          {state.preview.map((s, i) => (
            <div key={i} className="preview-section">
              <h3>
                {s.group || 'Untitled section'} <span className="muted">· {s.count} rows</span>
              </h3>
              {s.warnings.map((w) => (
                <p key={w} className="small warn-text">⚠ {w}</p>
              ))}
              <ul className="small">
                {s.sample.map((r, j) => (
                  <li key={j}>
                    <b>{r.name}</b> · {r.status} · {r.tracking_no ?? 'no tracking'} · {[r.city, r.province].filter(Boolean).join(', ') || 'no address'}
                    {Object.keys(r.items).length > 0 && <span className="muted"> · {Object.keys(r.items).length} items</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="small muted">Check the sample rows above. If names, statuses and cities look right, import.</p>
        </section>
      )}

      <div className="actions">
        <button name="mode" value="preview" className="btn" disabled={pending}>Preview</button>
        {state?.preview && (
          <button name="mode" value="commit" className="btn primary" disabled={pending}>
            Import {state.total} recipients
          </button>
        )}
      </div>
    </form>
  )
}

function Msg({ state }: { state: FormState }) {
  return <p role="status" className={state?.error ? 'error' : 'ok'}>{state?.error ?? state?.ok}</p>
}

/**
 * Sticky bar for the row checkboxes. Visibility is pure CSS (:has() in globals.css);
 * JS wires "select all" and the count (CSS counters can't cross the table's container-query boundary).
 */
export function BulkBar({ eventId }: { eventId: number }) {
  const [state, action, pending] = useActionState(bulkUpdate.bind(null, eventId), undefined)
  const [count, setCount] = useState(0)
  const params = useSearchParams()
  useEffect(() => {
    const boxes = () => [...document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="bulk"]')]
    const sync = () => setCount(boxes().filter((b) => b.checked).length)
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement
      if (t.id === 'select-all') for (const b of boxes()) b.checked = t.checked
      if (t.id === 'select-all' || t.name === 'ids') sync()
    }
    const onReset = () => setTimeout(sync) // form reset (Clear, or after an action) fires before the boxes change
    document.addEventListener('change', onChange)
    document.addEventListener('reset', onReset, true)
    sync()
    return () => {
      document.removeEventListener('change', onChange)
      document.removeEventListener('reset', onReset, true)
    }
  }, [state, params])
  const closeDialog = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.closest('dialog')?.close()

  return (
    <>
      <p role="status" className={`bulk-msg ${state?.error ? 'error' : 'ok'}`}>{state?.error ?? state?.ok}</p>
      <div className="bulk-bar" role="region" aria-label="Actions for selected recipients">
        <span className="bulk-count">{count} selected</span>
        <form id="bulk" action={action} className="bulk-form">
          <select name="bulk_status" aria-label="New status for selected" defaultValue="">
            <option value="" disabled>Set status to…</option>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          <button name="op" value="status" className="btn primary small" disabled={pending}>Apply</button>
          <button type="button" className="btn danger small" command="show-modal" commandfor="bulk-delete" disabled={pending}>Delete selected</button>
          <button type="reset" className="btn ghost small">Clear</button>
        </form>
      </div>
      <dialog id="bulk-delete" aria-labelledby="bulk-delete-title" closedby="any">
        <div className="stack">
          <h1 id="bulk-delete-title">Delete {count} selected recipient{count === 1 ? '' : 's'}?</h1>
          <p>They are removed from this dashboard and the public tracker. This cannot be undone. To keep the record, use <b>Set status to → Removed</b> instead.</p>
          <div className="actions">
            <button type="button" className="btn ghost" command="close" commandfor="bulk-delete" autoFocus>Keep them</button>
            <button form="bulk" name="op" value="delete" className="btn danger" onClick={closeDialog}>Delete</button>
          </div>
        </div>
      </dialog>
    </>
  )
}
