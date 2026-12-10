// Run: npm test   (Node's built-in runner; strips TS types natively)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { importTracker, parseCsv, toCsv } from './importer.ts'

test('csv round-trip keeps quotes, commas and newlines', () => {
  const rows = [['a', 'b, c', 'say "hi"', 'line1\nline2']]
  assert.deepEqual(parseCsv(toCsv(rows).slice(1)), rows)
  assert.deepEqual(parseCsv('a,"b, c","say ""hi""","line1\nline2"\r\n'), rows)
  assert.equal(toCsv([['=SUM(A1)']]), '﻿' + "'=SUM(A1)" + '\r\n')
})


// The real sheet holds personal data, so it is gitignored: this test runs only where the file exists locally.
const SHEET = new URL('../../reference/FINAL COPY POT CONCEALER TRAACKER (KEN) - Top100Priority.csv', import.meta.url)

test('imports every section of the POT Concealer tracker', { skip: !existsSync(SHEET) && 'reference CSV not present' }, () => {
  const csv = readFileSync(SHEET, 'utf8')
  const sections = importTracker(csv)
  assert.equal(sections.length, 5)
  const total = sections.reduce((n, s) => n + s.rows.length, 0)
  assert.equal(total, 137) // every numbered row in the sheet

  const first = sections[0].rows[0]
  assert.equal(first.name, 'Merlo dela Peña Quiambao')
  assert.equal(first.status, 'DELIVERED')
  assert.equal(first.tracking_no, 'MP1511871045')
  assert.equal(first.city, 'MAKATI')
  assert.equal(first.items['CORRECTOR (2)'], 'Shortbread')

  const removed = sections[0].rows[3]
  assert.equal(removed.status, 'REMOVED')
  assert.equal(removed.tracking_no, null)

  const ara = sections[0].rows.find((r) => r.name.startsWith('Ara Jamae'))!
  assert.equal(ara.notes, 'Olive & Acne Skin')
  assert.equal(ara.emergency_contact, null) // "#ERROR!" in the sheet

  // Section 4 header is missing STATUS/OID; data still lands in the right fields.
  const s4 = sections[3].rows[0]
  assert.equal(s4.name, 'Ericson Pascual')
  assert.equal(s4.tracking_no, '820172091600')
  assert.equal(s4.province, 'Bulacan')
  assert.ok(sections[3].warnings.length)

  // Section 5 header only has the address block.
  const s5 = sections[4].rows[0]
  assert.equal(s5.name, 'Angel Justine Garife')
  assert.equal(s5.zip, '4107')
  assert.equal(s5.contact, '9915983100')
})

test('template sample rows are skipped, numbered rows import', () => {
  const csv = toCsv([
    ['PR & AFFILIATES KOLS - DELIVER TO RECIPIENT'],
    ['NO.', 'STATUS', 'OID/TRACKER', 'NAME', 'EMAIL', 'IG LINK', 'TIKTOK LINK', 'POT CONCEALER SKINTONES', 'House/Building #', 'Street', 'Barangay', 'City/Municipality', 'Province', 'Zip Code', 'Pin Address/Nearby', 'Contact Number', 'Emergency Contact Number'],
    ['e.g.', 'PENDING', '', 'Sample Person', 'sample@example.com'],
    ['1', 'LACK INFO', '', 'Real Person', 'Real@Example.com', '', '', 'Sand', '', '', '', 'Pasig City'],
  ])
  const [s] = importTracker(csv.slice(1))
  assert.equal(s.rows.length, 1)
  assert.equal(s.rows[0].name, 'Real Person')
  assert.equal(s.rows[0].email, 'real@example.com')
  assert.equal(s.rows[0].status, 'LACK_INFO')
  assert.equal(s.rows[0].items['POT CONCEALER SKINTONES'], 'Sand')
  assert.equal(s.rows[0].city, 'Pasig City')
})
