# GRWM PR Kit Tracker

PR order tracking for **GRWM Cosmetics (Chromaesthetics Inc.)**. The PR team manages each campaign's KOL / affiliate list on an on-prem dashboard. KOLs check where their package is on a public page hosted on Vercel.

```
 on-prem PC (LAN)                                   Vercel (internet)
┌───────────────────────────────┐   HTTPS PUT     ┌──────────────────────────────┐
│ dashboard/  Next.js :3001     │ ──────────────▶ │ web/  Next.js                │
│ MySQL/MariaDB  grwm_pr        │  /api/sync      │ public tracking search page  │
│ full data: addresses, phones  │  (Bearer secret)│ MySQL-compatible cloud DB    │
└───────────────────────────────┘                 │ name (masked), status,       │
                                                  │ tracking no., items ONLY     │
                                                  └──────────────────────────────┘
```

Addresses and phone numbers never leave the on-prem database. The cloud copy holds only what the search page shows.

## Stack

| Layer | Choice | Version |
|---|---|---|
| Language | TypeScript | 5.9 |
| Framework (both apps) | Next.js (App Router, Server Actions) | 16.5.1 |
| UI library | React | 19.3.1 |
| On-prem database | MySQL 8.4 or MariaDB 10.4+ | tested on MariaDB 10.4.32 |
| Cloud database | Any MySQL-compatible host with TLS (recommended: TiDB Cloud Starter, free tier) | — |
| DB driver | mysql2 | 3.26.2 |
| Email (dashboard) | nodemailer → Gmail SMTP | 10.6.5 |
| Runtime | Node.js | ≥ 20.9 (developed on 26.12) |
| Package manager | npm | 11 |

No CSS framework, no ORM, no auth library: plain CSS, SQL, and Node's `crypto`.

**Browser policy:** current Chrome, Edge, Safari and Firefox. The parallax uses CSS scroll-driven animations (Baseline Oct 2026) as progressive enhancement: older browsers show the same page without motion. Dialogs use `command`/`commandfor` (Baseline Dec 2025).

## Prerequisites

```bash
node --version     # need >= 20.9
npm --version
mysql --version    # MySQL 8+ or MariaDB 10.4+ on the on-prem PC (Laragon/XAMPP is fine)
```

For going live you also need a free **Vercel** account and a free **TiDB Cloud** account (or another MySQL-compatible host that Vercel can reach over TLS).

## Installation

### 1. Dashboard (on-prem PC)

1. Clone and install:
   ```bash
   git clone https://github.com/nhoelnhico/chroma-pr-kit.git
   cd chroma-pr-kit/dashboard
   npm install
   ```
2. Create the database and a dedicated MySQL user (run in the MySQL console as root):
   ```sql
   CREATE DATABASE grwm_pr CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'grwm_app'@'localhost' IDENTIFIED BY 'pick-a-strong-password';
   GRANT ALL PRIVILEGES ON grwm_pr.* TO 'grwm_app'@'localhost';
   ```
3. Copy the env template and fill it in (see Configuration):
   ```bash
   cp .env.example .env.local
   ```
4. Create the tables:
   ```bash
   npm run migrate
   ```
   Expected: `applied 001_init.sql` then `1 migration(s) applied`.
5. Create the first login (password 10+ characters):
   ```bash
   npm run create-user -- admin "Your-Strong-Password"
   ```
   Expected: `User "admin" saved.`
6. Build and start:
   ```bash
   npm run build
   npm start
   ```
   Open http://localhost:3001 (or `http://<this-pc-ip>:3001` from another PC on the LAN). You should see the GRWM login page.

### 2. Public tracker (Vercel)

1. **Cloud database.** Create a free TiDB Cloud Starter cluster. Create a database `grwm_tracker`, then copy its connection string (`mysql://user:pass@host:4000/grwm_tracker`).
2. **Create the tables** from your PC (one time):
   ```bash
   cd chroma-pr-kit/web
   npm install
   cp .env.example .env.local      # paste the TiDB URL, DATABASE_SSL=true
   npm run migrate
   ```
   Expected: `applied 001_init.sql`.
3. **Make the shared secret** and keep it for the next two steps:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
4. **Deploy.** In Vercel, choose New Project → import this GitHub repo → set **Root Directory = `web`** → add the environment variables from the table below → Deploy.
5. **Connect the dashboard.** On the on-prem PC, set `TRACKER_URL` to the Vercel URL and `TRACKER_SYNC_SECRET` to the same secret, then restart the dashboard. The dashboard home page should show *Public tracker storage: 0 of 20,000*.

## Configuration

### dashboard/.env.local

| Variable | Purpose | Required | Example |
|---|---|---|---|
| `DATABASE_URL` | On-prem MySQL connection | yes | `mysql://grwm_app:change-me@127.0.0.1:3306/grwm_pr` |
| `DATABASE_SSL` | `true` only if the DB needs TLS | no | `false` |
| `SESSION_SECRET` | Signs login cookies, 32+ random chars | yes | `replace-with-32-plus-random-characters` |
| `COOKIE_SECURE` | `true` when served over https | no | `false` |
| `TRACKER_URL` | Public tracker base URL | yes, to publish | `https://your-tracker.vercel.app` |
| `TRACKER_SYNC_SECRET` | Shared secret, same as on Vercel | yes, to publish | `replace-with-32-plus-random-characters` |

### web/ (Vercel → Settings → Environment Variables, or web/.env.local)

| Variable | Purpose | Required | Example |
|---|---|---|---|
| `DATABASE_URL` | Cloud MySQL-compatible DB | yes | `mysql://user:change-me@gateway01.example.tidbcloud.com:4000/grwm_tracker` |
| `DATABASE_SSL` | TiDB and most cloud hosts need `true` | yes | `true` |
| `TRACKER_SYNC_SECRET` | Must match the dashboard's value, 32+ chars | yes | `replace-with-32-plus-random-characters` |
| `CLOUD_MAX_ROWS` | Max recipients the tracker holds across all events (the storage bar) | no, default 20000 | `20000` |

Templates are committed as `.env.example` in each app. `.env.local` is gitignored and must stay that way.

## Running the system

| | Dashboard | Public tracker |
|---|---|---|
| Dev (hot reload) | `cd dashboard && npm run dev` → http://localhost:3001 | `cd web && npm run dev` → http://localhost:3000 |
| Production | `npm run build && npm start` (port 3001) | Vercel builds `web/` on every push to `main` |
| Tests | `cd dashboard && npm test` | — |

To test the whole flow locally, point `web/.env.local` at a local database (e.g. `grwm_tracker_local`) and set the dashboard's `TRACKER_URL=http://localhost:3000`.

**Keep the dashboard running on the main PC:** install it as a service (for example with `pm2 start npm --name grwm-dashboard -- start` and `pm2 save`), so it survives reboots.

## How the PR team uses it

1. **New event:** Dashboard → *+ New event* (for example "POT Concealer PR — Dec 2026").
2. **Import the sheet:** open the event → *Import CSV* → choose the Google Sheet export → *Preview*. Starting a new list? Press *Download CSV template* on the import page, fill it in Google Sheets or Excel, and download it as CSV. Rows with a number in NO. import; the "e.g." sample rows are skipped. Check the sample rows and any ⚠ warnings, then press *Import N recipients*.
3. **Update deliveries:** on the event page, change a person's status or tracking number in the table → *Save*. Use the name link for the full edit form (address, items, socials).
   **Many at once:** tick the boxes on the left (the top box ticks everyone on the page), then use the bar at the bottom: *Set status to… → Apply*, or *Delete selected* (asks to confirm). *Clear* unticks all. Bulk status changes also send the notification emails.
4. **Publish:** *Publish to tracker*. After that, every save re-syncs automatically. If a sync fails, the event page shows the error and *Re-sync tracker now* retries.
5. **Free up space:** when the storage bar reaches 80%, open finished events → *Backup CSV* → *Remove from tracker*. The data stays on the dashboard. *Delete* removes an event from the dashboard too, permanently.

6. **Email KOLs (optional):** Dashboard → *Settings* → enter the Gmail address and a Gmail **app password** → tick *Email KOLs when their status changes* and pick which statuses → *Save settings* → *Send test*. From then on, changing a KOL's status on the dashboard emails them (if they have an email address) with their tracking number and a *Track my package* button. Imports never send emails. Every send or failure is listed under *Recent emails* on the Settings page.

**The public tracking page** is the home page of the Vercel site (locally http://localhost:3000). KOLs type their name or tracking number and press *Track*; the result appears below the hero. A direct link to one package is `https://<your-tracker>/?q=<TRACKING_NO>#results`, which the notification email uses.

KOLs search on the public page by **full name** (first and last, every word must match) or **tracking / order number** (exact). They see first name + last initial, status, tracking number, and package items. Never address or phone.

## Database & migrations

The tool is a small script, `scripts/migrate.mjs`, in each app. It applies `db/migrations/*.sql` in filename order and records each file in `schema_migrations`.

1. **From empty:** create the database (Installation step 2), then `npm run migrate`.
2. **Apply pending:** `npm run migrate` (safe to rerun; applied files are skipped).
3. **New migration:** add `db/migrations/NNN_short_name.sql` with the next number (e.g. `002_add_courier.sql`), run `npm run migrate`, then add a row to the Migration log below.
4. **Rollback:** not supported. MySQL DDL auto-commits, so write a new forward migration that undoes the change. Back up first: `mysqldump -u root grwm_pr > grwm_pr-backup.sql`.

Dashboard tables: `users`, `events`, `recipients` (items are JSON because product columns differ per campaign), `activity_log`. Tracker tables: `tracker_events`, `tracker_rows`.

## How to modify common things

**Add a status (e.g. `PACKED`)**
1. Migration: `ALTER TABLE recipients MODIFY status ENUM(...,'PACKED') ...` in `dashboard/db/migrations/00N_*.sql`.
2. Add it to `STATUSES` in `dashboard/lib/importer.ts` and a label in `dashboard/lib/ui.tsx`.
3. Add it to `STATUSES` and `COPY` in `web/lib/db.ts` / `web/app/page.tsx` (and `STEPS` if it belongs in the progress line). Deploy web **before** publishing rows with the new status. Otherwise the sync API rejects them.

**Support a new sheet column** (e.g. "Courier")
1. If it is a product, nothing to do: any unknown column becomes a package item.
2. If it is a recipient field: add a migration column, a `FIELD_BY_HEADER` entry in `dashboard/lib/importer.ts`, the field in `saveRecipient` (`dashboard/app/actions.ts`) and in `recipient-form.tsx`, then add a test case in `importer.test.ts`.

**Change what the public page shows:** the payload is built in `publishEvent` (`dashboard/lib/tracker.ts`), accepted by `web/app/api/sync/route.ts`, and rendered in `web/app/page.tsx`. Never add address or phone fields to it.

**Change the hero photo:** replace `web/public/img/hero-{640,960,1440}.{webp,avif}` (same names, 4:3). Export from the original at **2880 px wide or more** and add a `hero-2880` entry to the `srcSet` so it stays sharp on retina screens.

**Change the notification email text:** edit `COPY` and `render()` in `dashboard/lib/mail.ts`.

**Add another dashboard user:** `npm run create-user -- <name> <password>` (same command resets a password).

## Project structure

```
chroma-pr-kit/
├── dashboard/                 on-prem Next.js app (port 3001)
│   ├── app/                   pages, server actions (actions.ts), backup route
│   ├── db/migrations/         SQL migrations
│   ├── lib/                   db, auth, CSV importer (+ test), tracker sync client, mail (Gmail)
│   └── scripts/               migrate.mjs, create-user.mjs
├── web/                       public tracker on Vercel
│   ├── app/                   page.tsx (search + parallax), api/sync (dashboard → cloud)
│   ├── db/migrations/         SQL migrations for the cloud DB
│   ├── lib/                   db, search
│   └── public/img/            optimized hero photo + logo
├── docs/CALCULATIONS.md       how every displayed number is computed
└── reference/                 source assets (CSV is gitignored: personal data)
```

## Troubleshooting

| You see | Cause | Fix |
|---|---|---|
| `DATABASE_URL is not set (copy .env.example to .env.local)` | No `.env.local` in that app folder | `cp .env.example .env.local` and fill it in |
| `SESSION_SECRET must be set to at least 32 characters` | Missing or short secret | Generate one with the `node -e "…randomBytes…"` command above |
| Dashboard: *Public tracker not connected* | `TRACKER_URL` / `TRACKER_SYNC_SECRET` empty | Set both, restart the dashboard |
| Dashboard: *Could not reach the public tracker: Wrong sync secret* | Secrets differ between PC and Vercel | Make them identical; redeploy Vercel after changing env vars |
| *Tracker is full: … Back up and remove finished events first.* | Over `CLOUD_MAX_ROWS` | Backup + *Remove from tracker* on old events, or raise `CLOUD_MAX_ROWS` if the DB plan allows |
| Import preview shows ⚠ *Header had no STATUS / OID columns* | That sheet section has blank header cells | Check the sample rows; if right, import. Better: fix the header in the sheet |
| Settings: *Gmail refused the login* | Wrong address, normal password used, or 2-Step Verification off | Turn on 2-Step Verification, create an **app password**, paste it in Settings |
| *Saved app password can no longer be read (SESSION_SECRET changed)* | The password is encrypted with a key from `SESSION_SECRET` | Enter the app password again in Settings |
| KOL got no email | No email on the recipient, notifications off, or that status not ticked | Check the recipient form (✉ marks who has one) and Settings; see *Recent emails* |
| `EADDRINUSE … port: 3000` | An old server is still running | Stop the other `next start`/`next dev` process |
| Vercel: `ER_SECURE_TRANSPORT_REQUIRED` / TLS errors | Cloud DB needs TLS | `DATABASE_SSL=true` |

## Changelog

### 2026-12-09 (c)
- Row checkboxes on the event page with bulk *Set status* and bulk *Delete* (with confirmation); both re-sync the tracker and are logged.
- Recipients table fits the screen at every width (no sideways scrolling): list/notes/socials moved under the name, city + contact merged into one column; card layout on narrow screens.
- *Download CSV template* on the import page (`/import-template`), plus importer test for it.
- No migration, no new env vars.

### 2026-12-09 (b)
- Settings page with Gmail SMTP (app password stored AES-256-GCM encrypted) and status-change emails to KOLs, test email, recent-email log. **Requires migration** `002_email_settings.sql` on the dashboard.
- Recipients have an `email` field (form, CSV `EMAIL` column, backup). ✉ marks recipients who get emails.
- New dependency `nodemailer` in dashboard: **run `npm install`**.

### 2026-12-09
- Initial system: on-prem dashboard (events, CSV import with preview, inline status/tracking edits, full recipient form, backup CSV, delete with confirmation, activity log, login) and public Vercel tracker (name/tracking search, masked names, parallax hero). **Requires migration** `001_init.sql` in both apps.
- New env vars in both apps (see Configuration). **Requires `.env.local` / Vercel env setup.**

## Migration log

| # | Date | App | File | What it changed | Applied on dev | Applied on main PC / cloud |
|---|---|---|---|---|---|---|
| 001 | 2026-12-09 | dashboard | `001_init.sql` | users, events, recipients, activity_log | ✅ | ⬜ |
| 002 | 2026-12-09 | dashboard | `002_email_settings.sql` | `recipients.email`, `settings` table | ✅ | ⬜ |
| 001 | 2026-12-09 | web | `001_init.sql` | tracker_events, tracker_rows | ✅ (local test DB) | ⬜ |
