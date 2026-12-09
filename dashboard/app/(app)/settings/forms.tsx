'use client'
import { useActionState, useState } from 'react'
import type { Status } from '@/lib/importer'
import type { MailSettings } from '@/lib/mail'
import { STATUS_LABEL } from '@/lib/ui'
import { saveMailSettings, testMail } from '../../actions'

const NOTIFIABLE: Status[] = ['SHIPPED', 'DELIVERED', 'LACK_INFO', 'RETURNED']

export function MailSettingsForm({ settings }: { settings: MailSettings }) {
  const [state, action, pending] = useActionState(saveMailSettings, undefined)
  const [show, setShow] = useState(false)
  return (
    <form action={action} className="card stack">
      <fieldset className="stack">
        <legend>Gmail (SMTP)</legend>
        <label>
          Gmail address that sends the emails
          <input name="smtp_user" type="email" defaultValue={settings.smtp_user} autoComplete="off" placeholder="grwm.pr@gmail.com" maxLength={190} />
        </label>
        <label>
          <span>App password {settings.has_pass && <span className="pill live">saved</span>}</span>
          <span className="pw">
            <input
              id="smtp_pass" name="smtp_pass" type={show ? 'text' : 'password'} autoComplete="new-password"
              placeholder={settings.has_pass ? 'Leave blank to keep the saved password' : 'abcd efgh ijkl mnop'}
              aria-describedby="pass-help" spellCheck={false}
            />
            <button type="button" className="btn ghost small" aria-pressed={show} aria-label="Show app password" onClick={() => setShow(!show)}>
              {show ? 'Hide' : 'Show'}
            </button>
          </span>
          <span id="pass-help" className="small muted">16 letters from Google. Not your normal Gmail password.</span>
        </label>
        {settings.has_pass && (
          <label className="check"><input type="checkbox" name="clear_pass" /> Remove the saved app password</label>
        )}
        <label>
          Sender name
          <input name="from_name" defaultValue={settings.from_name} maxLength={80} />
        </label>
        <label>
          <span>Reply-to address <span className="muted">(optional, where KOL replies go)</span></span>
          <input name="reply_to" type="email" defaultValue={settings.reply_to} maxLength={190} autoComplete="off" />
        </label>
      </fieldset>

      <fieldset className="stack">
        <legend>Notifications</legend>
        <label className="check">
          <input type="checkbox" name="notify_enabled" defaultChecked={settings.notify_enabled} /> Email KOLs when their status changes
        </label>
        <div className="check-row">
          {NOTIFIABLE.map((s) => (
            <label key={s} className="check">
              <input type="checkbox" name="notify_statuses" value={s} defaultChecked={settings.notify_statuses.includes(s)} /> {STATUS_LABEL[s]}
            </label>
          ))}
        </div>
        <p className="small muted">Only recipients with an email address get one. Add emails on the recipient form, or an EMAIL column in the sheet.</p>
      </fieldset>

      <p role="status" className={state?.error ? 'error' : 'ok'}>{state?.error ?? state?.ok}</p>
      <div className="actions"><button className="btn primary" disabled={pending}>{pending ? 'Saving…' : 'Save settings'}</button></div>
    </form>
  )
}

export function TestMailForm() {
  const [state, action, pending] = useActionState(testMail, undefined)
  return (
    <form action={action} className="card stack">
      <h2>Send a test email</h2>
      <label>
        Send to
        <input name="to" type="email" required autoComplete="email" maxLength={190} />
      </label>
      <p role="status" className={state?.error ? 'error' : 'ok'}>{state?.error ?? state?.ok}</p>
      <div className="actions"><button className="btn" disabled={pending}>{pending ? 'Sending…' : 'Send test'}</button></div>
    </form>
  )
}
