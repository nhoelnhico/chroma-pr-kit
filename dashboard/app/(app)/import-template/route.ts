import { currentUser } from '@/lib/auth'
import { toCsv } from '@/lib/importer'

// Blank tracker sheet in the exact layout the importer reads. Open in Google Sheets / Excel, fill, download as CSV, import.
export async function GET() {
  if (!(await currentUser())) return new Response('Sign in first', { status: 401 })
  const head = [
    'NO.', 'STATUS', 'OID/TRACKER', 'NAME', 'EMAIL', 'IG LINK', 'TIKTOK LINK',
    // product columns: rename, add or remove freely, but keep them between TIKTOK LINK and House/Building #
    'POT CONCEALER SKINTONES', 'BRIGHTENER', 'CORRECTOR', 'ULTRA BLUR', 'BRUSH PRO SERIES',
    'House/Building #', 'Street', 'Barangay', 'City/Municipality', 'Province', 'Zip Code', 'Pin Address/Nearby', 'Contact Number', 'Emergency Contact Number',
  ]
  const csv = toCsv([
    ['PR & AFFILIATES KOLS - DELIVER TO RECIPIENT'], // section title: becomes the "List" on the dashboard
    head,
    // NO. must be a number for a row to import; "e.g." rows are skipped, so these examples never get imported
    ['e.g.', 'PENDING', '', 'Juana Dela Cruz (oily skin)', 'juana@example.com', 'https://instagram.com/example', 'https://tiktok.com/@example',
      'Rose Beige, Creme', 'Cashmere', 'Sage', 'Shortbread, Cherry Blossom', 'BPS01, BPS02', '12', 'Mabini St.', 'San Antonio', 'Makati City', 'Metro Manila', '1203', 'Near the chapel', '09171234567', '09181234567'],
    ['e.g.', 'SHIPPED', 'MP1234567890', 'Juan Santos', '', '', '', 'Sand', '', '', '', '', '', '', '', 'Pasig City', 'Metro Manila', '1600', '', '09170000000', ''],
    ['1'],
    ['2'],
    ['3'],
    [],
    ['PR EVENT ATTENDEES - DELIVER TO CHROMA OFFICE'], // optional: another list; repeat the header row under it
    head,
    ['1'],
  ])
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="grwm-pr-import-template.csv"',
      'cache-control': 'no-store',
    },
  })
}
