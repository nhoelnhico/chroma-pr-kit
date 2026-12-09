import type { Status } from './importer'

export const STATUS_LABEL: Record<Status, string> = {
  PENDING: 'Pending',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  LACK_INFO: 'Lack info',
  RETURNED: 'Returned',
  REMOVED: 'Removed',
}

export function StatusPill({ status }: { status: Status }) {
  return <span className={`pill s-${status.toLowerCase()}`}>{STATUS_LABEL[status]}</span>
}

export const fmtDate = (s: string | null) =>
  s ? new Date(s.replace(' ', 'T')).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : '—'

/** Delivered out of everyone still on the list (REMOVED excluded). Documented in docs/CALCULATIONS.md. */
export function deliveryProgress(counts: Partial<Record<Status, number>>) {
  const total = Object.entries(counts).reduce((n, [s, c]) => (s === 'REMOVED' ? n : n + (c ?? 0)), 0)
  const delivered = counts.DELIVERED ?? 0
  return { total, delivered, pct: total ? Math.round((delivered / total) * 100) : 0 }
}
