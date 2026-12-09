import Link from 'next/link'
import type { RowDataPacket } from 'mysql2'
import { db } from '@/lib/db'
import { getMailSettings } from '@/lib/mail'
import { fmtDate } from '@/lib/ui'
import { MailSettingsForm, TestMailForm } from './forms'

export default async function SettingsPage() {
  const settings = await getMailSettings()
  const [log] = await db.query<RowDataPacket[]>(
    "SELECT created_at, action, detail FROM activity_log WHERE action LIKE 'email.%' ORDER BY id DESC LIMIT 15",
  )
  return (
    <>
      <nav className="crumbs small"><Link href="/">← All events</Link></nav>
      <h1>Settings</h1>
      <p className="muted">Email KOLs automatically when their package status changes.</p>

      <div className="settings-grid">
        <MailSettingsForm settings={settings} />
        <aside className="stack">
          <section className="card stack" aria-labelledby="howto-title">
            <h2 id="howto-title">Get a Gmail app password</h2>
            <ol className="small howto">
              <li>Sign in to the Gmail account that will send the emails (a shared PR inbox is best).</li>
              <li>Turn on <b>2-Step Verification</b> in Google Account → Security.</li>
              <li>Open <b>App passwords</b> (search for it in Google Account), create one named “GRWM dashboard”.</li>
              <li>Copy the 16-letter code into <b>App password</b> here. It is stored encrypted and never shown again.</li>
            </ol>
            <p className="small muted">Gmail sends about 500 emails a day from a normal account. Imports never send emails; only status changes made on this dashboard do.</p>
          </section>
          <TestMailForm />
        </aside>
      </div>

      <section className="card stack" aria-labelledby="log-title" style={{ marginTop: '1rem' }}>
        <h2 id="log-title">Recent emails</h2>
        {log.length === 0 ? (
          <p className="muted small">No emails sent yet.</p>
        ) : (
          <ul className="small email-log">
            {log.map((l, i) => (
              <li key={i} className={l.action === 'email.failed' ? 'error' : ''}>
                <span className="muted">{fmtDate(l.created_at)}</span> · {l.action.replace('email.', '')} · {l.detail}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
