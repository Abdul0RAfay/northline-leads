# Northline Leads

Enquiry intake and follow-up for Northline Interiors, a six-person studio in Karachi. A website enquiry is saved first, then a sheet row, a team notification, a visitor confirmation, and a first-contact follow-up.

The lead in MongoDB is the source of truth. If a later step fails, the visitor still sees the confirmation and the lead stays in the pipeline. Each step records `pending`, `done`, `failed`, or `skipped`, and a retry does not create a second sheet row, email, or first-contact follow-up.

## Run

```bash
npm install
cp .env.example .env
# set MONGODB_URI to the Atlas cluster. The app uses database name `northline`.
npm run seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The public enquiry form is at `/enquiry`. Staff sign in at `/login`.

`npm run build` and `npm test` do not need a database or any secret. `npm run seed` and the signed-in pages do need `MONGODB_URI`.

## Sign in

Password for all three accounts: `Northline#2026`

| Email | Name | Role |
| --- | --- | --- |
| admin@northline.demo | Hina Merchant | Admin |
| sara@northline.demo | Sara Khan | Sales |
| viewer@northline.demo | Omar Farooq | Viewer |

Admin and sales can change leads. Viewers can read. The server rejects a viewer write even if the control is missing. Admin can restore the starting 18 leads from Settings with **Reset demo data**. That keeps the three accounts and their ids, so a signed-in session survives the reset.

## Routes

| Path | Who |
| --- | --- |
| `/` | Studio page |
| `/enquiry` | Public enquiry form |
| `/enquiry/thanks` | Confirmation with the lead reference |
| `/login` | Staff sign in |
| `/app` | Dashboard |
| `/app/pipeline` | New, Contacted, Qualified, Won. Lost is behind the Lost control |
| `/app/leads` | Searchable list |
| `/app/leads/new` | Manual lead (admin, sales) |
| `/app/leads/[id]` | Detail, activity, automation checklist |
| `/app/follow-ups` | Overdue, today, upcoming, done |
| `/app/activity` | Team feed |
| `/app/sheet` | Sheet snapshot, CSV, copy for Sheets |
| `/app/outbox` | Notification and confirmation messages |
| `/app/automation` | Step counts, failures, run log |
| `/app/settings` | Admin: owner, services, team, reset |
| `GET /api/cron/retry` | Retries stale pending and failed steps. Requires `Authorization: Bearer $CRON_SECRET` |

## What is actually connected

Google Sheets and outbound email are off unless the env vars below are set. The screens say which mode is active.

- No sheet credentials: the row is stored in the app and shown on `/app/sheet`. Status is done, in-app sheet.
- `GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, and `GOOGLE_PRIVATE_KEY`: the app writes the Google sheet with the Sheets API. `GOOGLE_SHEET_TAB` defaults to `Leads`.
- `SHEETS_WEBHOOK_URL` is used only when the Google service account is not set.
- `SIMULATE_SHEET_FAILURE=1` makes the sheet step fail and writes no row. The lead is still saved. Retry after unsetting it.
- No email credentials: both messages are stored in Outbox with status **Logged**. That means they were not sent.
- `RESEND_API_KEY` and `EMAIL_FROM`: send with Resend. Status becomes **Sent**.
- `SMTP_HOST` and `EMAIL_FROM` (and optional `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`): send with SMTP when Resend is not set.

`AUTH_SECRET` should be set before anyone outside the studio signs in. Without it, sign-in still works and the workspace shows a warning. `CRON_SECRET` must be set or the cron route returns 401. Vercel cron is declared in `vercel.json` as once per day at 03:00 UTC.

The Mongo connection uses `dbName` `northline` (override with `MONGODB_DB`), so a shared Atlas URI cannot write another application's database. The pool is small for a serverless host: `maxPoolSize` 5, `minPoolSize` 0, idle connections drop after 20 seconds. If staff start seeing slow saves, check Atlas `connections.current` and driver `ConnectionCheckOutFailed` before raising the pool.

## Flow

1. The public form validates with Zod. A honeypot field or a submit within 2 seconds of the page load is stored as spam: the visitor still sees the thank-you page, and sheet, email, and follow-up are skipped.
2. The same idempotency key (a new one per page load) cannot create two leads. A second genuine enquiry from the same email within 24 hours is a new lead linked to the earlier one.
3. The form returns as soon as the lead is saved. Sheet, email, and follow-up run afterwards. A failure there does not change the visitor's confirmation.
4. The first follow-up is due at 17:00 Pakistan time on the next business day. Saturday and Sunday are skipped. It is assigned to the lead owner, or to the default owner in Settings (Sara, after seeding).
5. Leaving **New**, or logging a call, email, meeting, or note with “Complete the open follow-up”, completes that first contact. Won and Lost complete open follow-ups.
6. Cron retries failed steps up to 5 attempts, and pending steps older than 30 seconds. Retry on the lead ignores that cap and still will not duplicate a finished step.

## Decisions

- Repeat email within 24 hours creates a linked lead. It is not rejected.
- Spam skips the sheet as well as notification, confirmation, and follow-up.
- The in-app sheet is a stored snapshot. A failed sync is absent until retry, then the same lead updates its row.
- Sheet writes go through the Sheets REST API with a short timeout, not a long-lived client library.
- Pakistan time is UTC+5, with no daylight saving. `datetime-local` values are read as Pakistan time.
- The public form is rate limited to 8 submissions per IP per hour. Staff-entered leads are not.

## Checks

```bash
npm test
npm run lint
npm run build
```
