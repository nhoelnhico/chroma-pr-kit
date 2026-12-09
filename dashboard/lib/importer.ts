// Turns the PR team's Google-Sheets tracker export into recipient rows.
// Pure functions only (no DB), so `npm test` can exercise them directly.

export const STATUSES = ['PENDING', 'SHIPPED', 'DELIVERED', 'LACK_INFO', 'RETURNED', 'REMOVED'] as const
export type Status = (typeof STATUSES)[number]

export type ImportedRow = {
  list_group: string
  seq_no: number | null
  status: Status
  tracking_no: string | null
  name: string
  email: string | null
  notes: string | null
  ig_link: string | null
  tiktok_link: string | null
  items: Record<string, string>
  house: string | null
  street: string | null
  barangay: string | null
  city: string | null
  province: string | null
  zip: string | null
  landmark: string | null
  contact: string | null
  emergency_contact: string | null
}

export type ImportedSection = { group: string; columns: string[]; warnings: string[]; rows: ImportedRow[] }

/** RFC 4180 CSV: quoted fields, "" escapes, newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  text = text.replace(/^﻿/, '')
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') row.push(field), (field = '')
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field), rows.push(row), (row = []), (field = '')
    } else field += c
  }
  if (field || row.length) row.push(field), rows.push(row)
  return rows
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? '' : String(v)
    // Spreadsheet formula injection: a cell starting with = + - @ runs as a formula in Excel/Sheets.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

// Header label (normalized) -> recipient field. Anything else non-empty is a product/item column.
const FIELD_BY_HEADER: [RegExp, keyof ImportedRow | 'no' | 'ignore'][] = [
  [/^no\.?$/, 'no'],
  [/^status$/, 'status'],
  [/^(oid|tracker|oid\/tracker|tracking( no\.?| number)?)$/, 'tracking_no'],
  [/^name$/, 'name'],
  [/^e-?mail( address)?$/, 'email'],
  [/^ig( link)?$/, 'ig_link'],
  [/^tiktok( link)?$/, 'tiktok_link'],
  [/^house/, 'house'],
  [/^street$/, 'street'],
  [/^barangay$/, 'barangay'],
  [/^city/, 'city'],
  [/^province$/, 'province'],
  [/^zip/, 'zip'],
  [/pin address|landmark/, 'landmark'],
  [/^emergency/, 'emergency_contact'],
  [/^contact/, 'contact'],
  [/^column \d+$/, 'ignore'],
]
const ADDRESS_FIELDS = ['house', 'street', 'barangay', 'city', 'province', 'zip', 'landmark', 'contact', 'emergency_contact']

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
const fieldOf = (label: string) => FIELD_BY_HEADER.find(([re]) => re.test(norm(label)))?.[1]
const clean = (s: string | undefined) => {
  const v = (s ?? '').trim().replace(/\s+/g, ' ')
  return v === '' || /^(-+|n\/?a|#error!?)$/i.test(v) ? null : v
}

export function toStatus(raw: string | undefined): Status {
  const s = (raw ?? '').trim().toUpperCase().replace(/\s+/g, '_')
  return (STATUSES as readonly string[]).includes(s) ? (s as Status) : 'PENDING'
}

const isHeaderRow = (r: string[]) => r.filter((c) => fieldOf(c) && fieldOf(c) !== 'ignore').length >= 3
const isDataRow = (r: string[]) => /^\d+$/.test((r[0] ?? '').trim())
const isTitleRow = (r: string[]) => !!r[0]?.trim() && r.slice(1).every((c) => !c.trim()) && !isDataRow(r)

/**
 * The sheet has several stacked sections (title row, header row, numbered data rows).
 * Some headers are incomplete; repairs are reported as warnings so the preview shows them.
 */
export function importTracker(text: string): ImportedSection[] {
  const sections: ImportedSection[] = []
  let group = ''
  let header: string[] | null = null
  let prevHeader: string[] | null = null
  let current: ImportedSection | null = null
  let headerWarnings: string[] = []

  for (const r of parseCsv(text)) {
    if (isTitleRow(r)) {
      group = r[0].trim().replace(/\s+/g, ' ')
      current = null
      continue
    }
    if (isHeaderRow(r)) {
      const warnings: string[] = []
      let h = r.map((c) => c.trim())
      while (h.length && !h[h.length - 1]) h.pop()
      const has = (f: string) => h.some((c) => fieldOf(c) === f)
      if (!has('name') && prevHeader) {
        // Header only lists the address block: reuse the previous section's leading columns.
        const lead = prevHeader.slice(0, prevHeader.findIndex((c) => ADDRESS_FIELDS.includes(fieldOf(c) as string)))
        h = [...lead, ...h.slice(h.findIndex((c) => ADDRESS_FIELDS.includes(fieldOf(c) as string)))]
        warnings.push(`Header had no NAME column; reused columns from the previous section: ${lead.join(', ')}`)
      } else if (has('no') && !has('status') && !has('tracking_no')) {
        // The sheet leaves these two header cells blank (or omits them): fill or insert after NO.
        const i = h.findIndex((c) => fieldOf(c) === 'no')
        const blanks = !h[i + 1] && !h[i + 2]
        h.splice(i + 1, blanks ? 2 : 0, 'STATUS', 'OID/TRACKER')
        warnings.push('Header had no STATUS / OID columns; assumed they follow NO. like the other sections')
      }
      header = prevHeader = h
      headerWarnings = warnings
      current = null
      continue
    }
    if (!isDataRow(r) || !header) continue
    if (!current) {
      current = { group, columns: header, warnings: [...headerWarnings], rows: [] }
      sections.push(current)
    }
    const row = toRow(header, r, group)
    if (row) current.rows.push(row)
    else current.warnings.push(`Row ${r[0]} skipped: no name`)
  }
  return sections
}

function toRow(header: string[], r: string[], group: string): ImportedRow | null {
  const row: ImportedRow = {
    list_group: group, seq_no: Number(r[0]) || null, status: 'PENDING', tracking_no: null, name: '', email: null, notes: null,
    ig_link: null, tiktok_link: null, items: {}, house: null, street: null, barangay: null, city: null,
    province: null, zip: null, landmark: null, contact: null, emergency_contact: null,
  }
  header.forEach((label, i) => {
    const value = clean(r[i])
    const f = fieldOf(label)
    if (!label || f === 'ignore' || f === 'no' || value == null) return
    if (f === 'status') row.status = toStatus(value)
    else if (f === 'name') {
      // "Ara Jamae (Olive & Acne Skin)" -> name "Ara Jamae", notes "Olive & Acne Skin"
      const notes = [...value.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim()).filter(Boolean)
      row.name = value.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim()
      row.notes = notes.join('; ') || null
    } else if (f === 'email') row.email = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value) ? value.toLowerCase().slice(0, 190) : null
    else if (f === 'tracking_no') row.tracking_no = /^removed$/i.test(value) ? null : value.toUpperCase()
    else if (f) (row as Record<string, unknown>)[f] = value.slice(0, f === 'zip' ? 10 : 255)
    else {
      let key = label.trim().replace(/\s+/g, ' ')
      for (let n = 2; key in row.items; n++) key = `${label.trim()} (${n})` // duplicate headers e.g. CORRECTOR twice
      row.items[key] = value
    }
  })
  if (/^removed$/i.test(clean(r[header.findIndex((c) => fieldOf(c) === 'tracking_no')]) ?? '')) row.status = 'REMOVED'
  return row.name ? row : null
}
