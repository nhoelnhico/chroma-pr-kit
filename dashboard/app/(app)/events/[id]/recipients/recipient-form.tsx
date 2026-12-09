'use client'
import { useActionState } from 'react'
import { STATUSES } from '@/lib/importer'
import { STATUS_LABEL } from '@/lib/ui'
import { deleteRecipient, saveRecipient } from '../../../../actions'

type R = Record<string, string | null> & { items?: string | null }

export function RecipientForm({ eventId, recipient }: { eventId: number; recipient: (R & { id: number }) | null }) {
  const [state, action, pending] = useActionState(saveRecipient.bind(null, eventId, recipient?.id ?? null), undefined)
  const v = (k: string) => recipient?.[k] ?? ''
  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label>
      {label}
      <input name={name} defaultValue={v(name)} {...props} />
    </label>
  )
  return (
    <>
      <form action={action} className="card stack recipient-form">
        <fieldset>
          <legend>Recipient</legend>
          {field('name', 'Full name', { required: true, maxLength: 150, autoComplete: 'off' })}
          {field('email', 'Email (for delivery updates)', { type: 'email', maxLength: 190, autoComplete: 'off' })}
          {field('notes', 'Notes (skin type, “with LIVE”…)', { maxLength: 255 })}
          {field('list_group', 'List / section', { maxLength: 150 })}
          {field('ig_link', 'Instagram link', { type: 'url', placeholder: 'https://instagram.com/…' })}
          {field('tiktok_link', 'TikTok link', { type: 'url', placeholder: 'https://tiktok.com/@…' })}
        </fieldset>
        <fieldset>
          <legend>Delivery</legend>
          <label>
            Status
            <select name="status" defaultValue={v('status') || 'PENDING'}>
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </label>
          {field('tracking_no', 'Tracking no. / OID', { maxLength: 60, className: 'mono' })}
          <label className="wide">
            Package items <span className="muted">(one per line: Product: shades)</span>
            <textarea name="items" rows={6} defaultValue={recipient?.items ?? ''} placeholder={'POT CONCEALER SKINTONES: Rose Beige, Creme\nBRUSH PRO SERIES: BPS01, BPS02'} />
          </label>
        </fieldset>
        <fieldset>
          <legend>Address &amp; contact <span className="muted">(stays on this dashboard, never published)</span></legend>
          {field('house', 'House / building #', { maxLength: 150 })}
          {field('street', 'Street', { maxLength: 150 })}
          {field('barangay', 'Barangay', { maxLength: 150 })}
          {field('city', 'City / municipality', { maxLength: 150 })}
          {field('province', 'Province', { maxLength: 150 })}
          {field('zip', 'ZIP code', { maxLength: 10, inputMode: 'numeric' })}
          {field('landmark', 'Pin address / landmark', { maxLength: 255 })}
          {field('contact', 'Contact number', { maxLength: 40, type: 'tel' })}
          {field('emergency_contact', 'Emergency contact', { maxLength: 80 })}
        </fieldset>
        <p role="status" className="error">{state?.error}</p>
        <div className="actions">
          {recipient && (
            <button type="button" className="btn ghost danger-text" command="show-modal" commandfor="delete-recipient">Delete…</button>
          )}
          <a className="btn ghost" href={`/events/${eventId}`}>Cancel</a>
          <button className="btn primary" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
      {recipient && (
        <dialog id="delete-recipient" aria-labelledby="del-r-title" closedby="any">
          <form action={deleteRecipient.bind(null, eventId, recipient.id)} className="stack">
            <h1 id="del-r-title">Delete {recipient.name}?</h1>
            <p>They will also disappear from the public tracker. Consider setting the status to <b>Removed</b> instead, which keeps the record.</p>
            <div className="actions">
              <button type="button" className="btn ghost" command="close" commandfor="delete-recipient" autoFocus>Keep</button>
              <button className="btn danger">Delete</button>
            </div>
          </form>
        </dialog>
      )}
    </>
  )
}
