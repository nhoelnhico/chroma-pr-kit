# Calculations

Every number the system shows that nobody typed in.

## Delivery progress (dashboard: event card and event page)

`dashboard/lib/ui.tsx → deliveryProgress()`

- **Total** = recipients in the event whose status is anything except `REMOVED`
- **Delivered** = recipients with status `DELIVERED`
- **Percent** = `round(Delivered / Total × 100)`; `0` when Total is 0
- The bar is a native `<progress value=Delivered max=Total>`.

Worked example, POT Concealer sheet: 137 rows, 1 Removed → Total 136; 84 Delivered → 84 / 136 = 61.76 % → **62 %**.

Edge cases: an event with only removed people shows `0 of 0 (0%)`. `LACK_INFO`, `RETURNED`, `SHIPPED` and `PENDING` all count toward Total and not toward Delivered.

## Status counts (dashboard: event page chips)

`SELECT status, COUNT(*) … WHERE event_id = ? GROUP BY status`. Statuses with no rows show 0. Removed people are counted in their own chip.

## Public tracker storage (dashboard: events page bar)

Returned by `GET /api/sync` (`web/app/api/sync/route.ts → usage()`).

- **Used** = number of rows in `tracker_rows` (one per published recipient, all events)
- **Limit** = `CLOUD_MAX_ROWS` env var on Vercel (default 20,000)
- **Percent** = `round(Used / Limit × 100)`. At **≥ 80 %** the card turns amber and suggests backup + remove.

Publishing an event *replaces* its rows. The limit check is therefore `(Used − this event's current rows) + incoming rows ≤ Limit`. Removed recipients are never published, so they do not count.

Worked example: 136 published of 20,000 → 0.68 % → **1 %** (rounded).

Why rows and not megabytes: a row is about 0.5–1 KB (masked name, status, tracking number, items JSON), so 20,000 rows ≈ 10–20 MB. That is far inside typical free database tiers; check your host's current limit and set `CLOUD_MAX_ROWS` to match. Counting rows is exact and the same on every host; megabytes depend on the host's storage engine.

## Masked name (public page)

`dashboard/lib/tracker.ts → maskName()`: first word + first letter of the last word + ".". "Merlo dela Peña Quiambao" → "Merlo Q.". A single-word name is shown as-is.
