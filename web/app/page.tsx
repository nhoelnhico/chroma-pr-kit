import type { Metadata } from 'next'
import { search, type Match } from '@/lib/search'

export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<{ q?: string }> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return (await searchParams).q ? { robots: { index: false } } : {}
}

const STEPS = ['PENDING', 'SHIPPED', 'DELIVERED'] as const
const COPY: Record<Match['status'], { label: string; note: string }> = {
  PENDING: { label: 'Preparing your package', note: 'Our PR team is packing your glam. We will ship it soon.' },
  SHIPPED: { label: 'On the way', note: 'Your package has left our office. Use the tracking number with the courier for live updates.' },
  DELIVERED: { label: 'Delivered', note: 'Your package has arrived. Enjoy, and tag us when you get ready with GRWM!' },
  LACK_INFO: { label: 'We need your details', note: 'Your address or contact details are incomplete. Please message the GRWM PR team so we can ship your package.' },
  RETURNED: { label: 'Returned to us', note: 'The courier could not deliver your package. Please message the GRWM PR team to arrange a re-delivery.' },
}
// Decorative concealer-shade swatches (approximate tones, not product colours).
const SWATCHES = ['#f6dccb', '#efc9ad', '#e3b48f', '#d49c76', '#bf835e', '#a26a48', '#835238', '#623b27']

export default async function Home({ searchParams }: Props) {
  const q = ((await searchParams).q ?? '').slice(0, 100)
  const result = q.trim() ? await search(q) : null

  return (
    <>
      <section className="hero" aria-labelledby="title">
        <div className="layer blush" aria-hidden="true" />
        <p className="layer word" aria-hidden="true">Get Ready<br />With Me</p>
        <picture className="layer photo">
          <source type="image/avif" srcSet="/img/hero-640.avif 640w, /img/hero-960.avif 960w, /img/hero-1440.avif 1440w" sizes="(min-width: 900px) 62vw, 100vw" />
          <source type="image/webp" srcSet="/img/hero-640.webp 640w, /img/hero-960.webp 960w, /img/hero-1440.webp 1440w" sizes="(min-width: 900px) 62vw, 100vw" />
          <img src="/img/hero-1440.webp" alt="Four smiling GRWM models in neutral outfits" width={1440} height={1080} fetchPriority="high" />
        </picture>
        <ul className="layer swatches" aria-hidden="true">
          {SWATCHES.map((c) => <li key={c} style={{ '--c': c } as React.CSSProperties} />)}
        </ul>

        <div className="hero-copy">
          <img className="logo" src="/img/logo-480.webp" srcSet="/img/logo-480.webp 1x, /img/logo-960.webp 2x" alt="GRWM Cosmetics" width={240} height={68} />
          <p className="eyebrow">PR &amp; Affiliates package tracker</p>
          <h1 id="title">Where’s my <em>glam?</em></h1>
          <p className="lede">Type your full name or your tracking number to see where your GRWM package is.</p>
          <form action="/#results" className="search" role="search">
            <label htmlFor="q" className="sr-only">Full name or tracking number</label>
            <input id="q" name="q" type="search" defaultValue={q} required minLength={3} maxLength={100}
              placeholder="Full name or tracking no." autoComplete="name" enterKeyHint="search" />
            <button>Track</button>
          </form>
        </div>
      </section>

      <section id="results" className="results" aria-live="polite" hidden={!result}>
        {result && 'error' in result && <p className="notice">{result.error}</p>}
        {result && 'matches' in result && result.matches.length === 0 && (
          <div className="notice">
            <h2>No package found for “{q}”</h2>
            <p>Use your full name exactly as you gave it to the PR team, or your tracking number. Still nothing? Message the GRWM PR team.</p>
          </div>
        )}
        {result && 'matches' in result && result.matches.length > 0 && (
          <>
            <h2 className="results-title">{result.matches.length === 1 ? 'Your package' : `${result.matches.length} packages found`}</h2>
            <ul className="cards">
              {result.matches.map((m, i) => <ResultCard key={i} m={m} />)}
            </ul>
          </>
        )}
      </section>

      <section className="guide" aria-labelledby="guide-title">
        <div className="shade-band" aria-hidden="true">
          {[...SWATCHES, ...SWATCHES].map((c, i) => <span key={i} style={{ '--c': c } as React.CSSProperties} />)}
        </div>
        <h2 id="guide-title">What your status means</h2>
        <ol className="steps-guide">
          {STEPS.map((s) => (
            <li key={s}><b>{COPY[s].label}</b><span>{COPY[s].note}</span></li>
          ))}
        </ol>
      </section>

      <footer className="foot">
        <img src="/img/logo-480.webp" alt="GRWM Cosmetics" width={120} height={34} loading="lazy" />
        <p>© {new Date().getFullYear()} Chromaesthetics Inc. · GRWM Cosmetics</p>
      </footer>
    </>
  )
}

function ResultCard({ m }: { m: Match }) {
  const copy = COPY[m.status]
  const step = STEPS.indexOf(m.status as (typeof STEPS)[number])
  const items = Object.entries(m.items ?? {})
  return (
    <li className={`card st-${m.status.toLowerCase()}`}>
      <p className="eyebrow">{m.event_name}</p>
      <h3>{m.display_name}</h3>
      <p className="status-line"><span className="badge">{copy.label}</span></p>
      {step >= 0 ? (
        <ol className="stepper" aria-label="Delivery progress">
          {STEPS.map((s, i) => (
            <li key={s} data-done={i <= step || undefined} aria-current={i === step ? 'step' : undefined}>{COPY[s].label}</li>
          ))}
        </ol>
      ) : null}
      <p className="note">{copy.note}</p>
      {m.tracking_no && (
        <p className="tracking">Tracking / order no. <code>{m.tracking_no}</code></p>
      )}
      {items.length > 0 && (
        <details>
          <summary>What’s in your package</summary>
          <dl>
            {items.map(([k, v]) => (
              <div key={k}><dt>{k.toLowerCase()}</dt><dd>{v}</dd></div>
            ))}
          </dl>
        </details>
      )}
    </li>
  )
}
