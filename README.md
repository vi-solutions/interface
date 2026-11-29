# Interface Environmental — Project & Operations Hub

Monorepo for Interface Environmental's internal project management platform.

## Structure

```
├── packages/
│   └── shared/          # Shared TypeScript contracts & interfaces
├── apps/
│   ├── web/             # Next.js 15 frontend (Tailwind CSS 4)
│   └── api/             # NestJS backend (raw pg, no ORM)
```

## Prerequisites

- **Node.js** ≥ 20
- **PostgreSQL** ≥ 15 running locally

## Getting Started

1. **Install dependencies**

   ```sh
   npm install
   ```

2. **Configure environment** — copy `.env.example` to `.env` and adjust as needed:

   ```sh
   cp .env.example .env
   ```

3. **Create the database**

   ```sh
   createdb interface_env
   ```

4. **Run migrations**

   ```sh
   npm run db:migrate
   ```

5. **Seed demo data** (optional)

   ```sh
   npm run db:seed
   ```

For richer dashboard visuals, run `npm run db:seed:dashboard` after migrations and initial account setup. This local-only seed adds fictional clients, staff, projects with either hours or dollar budgets, time entries, expenses, milestones, and tasks assigned to existing admins. It preserves other records and passwords; rerunning refreshes the demo records and dates without duplicating them. Demo clients are labelled `(Demo)` and project codes start with `DEMO-`.

6. **Start development servers**

   ```sh
   npm run dev
   ```

   - Web: http://localhost:3003
   - API: http://localhost:3002

## Scripts

| Command              | Description                          |
| -------------------- | ------------------------------------ |
| `npm run dev`        | Start both web and API in watch mode |
| `npm run dev:web`    | Start only the Next.js dev server    |
| `npm run dev:api`    | Start only the NestJS dev server     |
| `npm run build`      | Build shared → API → web             |
| `npm run db:migrate` | Run database migrations              |
| `npm run db:seed`    | Seed demo data                       |
| `npm run db:seed:dashboard` | Seed realistic local dashboard examples |

## Tech Stack

- **Frontend:** Next.js 15, React 19, Tailwind CSS 4
- **Backend:** NestJS 11, raw PostgreSQL via `pg`
- **Shared:** TypeScript interfaces for API contracts
- **Database:** PostgreSQL (no ORM — plain SQL queries with parameterized inputs)

## Core Features (in progress)

- Project dashboards
- Time tracking
- Document management
- Client management
- QuickBooks integration
- Deliverable tracking

## Daily time-entry reminders

The API checks every minute starting at 4 p.m. Vancouver time on weekdays. Active
employees and contractors with no time entry for the current local date receive
one reminder linking to the time-entry page. Any time entry, billable or otherwise,
counts as having entered time. Admin-only accounts and inactive users are excluded.

Set `RESEND_API_KEY`, `TIME_REMINDER_FROM_EMAIL` (a verified Resend sender), and
`WEB_URL` to enable delivery. `TIME_REMINDER_TIME_ZONE` defaults to
`America/Vancouver`. Production Compose supplies the Dashboard URL and sender;
the API must be running and database migrations applied. Keep runtime timezone
data current so reminders follow Vancouver's local clock.

Delivery claims are stored per user and date to prevent duplicate reminders across
API instances and restarts. Failed deliveries are retried with the same email
idempotency key. If the API starts after 4 p.m., it catches up for that weekday only.

## Invoice activity history

Each invoice page includes **QuickBooks activity** for admins, with timestamps,
source, result, and a short summary. Only QuickBooks webhook, manual sync, and
automatic sync events are shown; Dashboard-originated events are excluded.
Successful checks with no changes are omitted, including previously recorded
no-change checks. Automatic invoice updates list the fields that changed,
including line-item details, without copying their values into the history.
Use **Refresh history** to check for new entries and **Load older activity**
to page through the QuickBooks history.

Migration `040_invoice_activity.sql` creates the history table. Recording begins
when that migration and code are deployed; previous events are not backfilled.
Only verified notifications for the connected company are attributed to invoices.
Unverified requests cannot safely be associated with an invoice. Payment lookup
failures are associated through previously or subsequently recorded links to that
payment when available. Stored summaries exclude raw payloads and credentials.

## QuickBooks webhook status updates

`POST /webhooks/quickbooks` accepts Intuit's legacy notifications and CloudEvents
(single events or batches). Set `QBO_WEBHOOK_VERIFIER_TOKEN` for the corresponding
Intuit environment. The handler verifies the HMAC signature against the exact raw
request body, then filters events to the connected QBO company's realm ID.

Invoice Create, Update, Emailed, and Void events refresh status from QBO. Payment
Create, Update, and Void events fetch each linked invoice's current balance; a
partial payment does not mark the invoice paid. Zero balances become paid, voided
invoices become void, and open balances become sent or draft according to QBO's
email status. Reopened balances can clear a paid status; locally voided invoices
stay void. Repeated status updates do not change the record again.

QBO or database failures return HTTP 503 so Intuit can retry. Processing currently
runs within the request, without a durable background queue. These webhooks update
status only; opening an invoice pulls its content changes. No events import QBO-only
invoices or reassign projects or clients.

## Automatic invoice checks

Opening an invoice checks its current QuickBooks `SyncToken` against the version
stored with the Dashboard copy. A changed version (or payment status) refreshes
its invoice number, line items, notes, due date, and status in a transaction.
A notice confirms whether it was refreshed or was already up to date. Existing
invoices without a stored version refresh on their first open. Unlinked drafts
remain local. There is no manual sync button or bulk sync endpoint.

The check never writes to QuickBooks. Totals remain the sum of line amounts before
tax. Project associations and billing periods stay fixed; locally voided invoices
stay void. Customer mismatches, unsupported lines, or QBO failures leave the saved
copy available with a notice and disable editing until a successful check. Concurrent
local changes trigger a fresh check once before reporting a conflict.

Apply `041_invoice_sync_version.sql` after the activity-history migration before
running this code. It stores the QBO version and allows automatic-check history.

## Editing linked invoices

Saving a linked invoice checks the version the user opened against both the stored
copy and current QuickBooks version. The same token is sent with the QBO update,
so QuickBooks can reject a change made between the check and the write. A conflict
keeps the user's edits in the form and asks them to reopen the invoice to load the
latest version. There is no separate manual review step. Successful creation and
saves retain QBO's returned version for the next check.

Saving updates the same QBO invoice and Dashboard record; IDs stay fixed. The
destination project's client must match the QBO customer. Reassigning an invoice
does not move its time and expenses. Saving replaces line items, notes, and due
date. Voided invoices and unsupported line types cannot be overwritten. Edited
quantities stay exact; half-hour rounding applies only when creating invoices.

A failed QBO update rolls back the local save. QBO and PostgreSQL do not share a
transaction: if QBO succeeds but the local save fails, reopening pulls the latest
QBO copy. Unlinked drafts can still be edited locally.

## Error reporting with Sentry

Reporting is disabled in development and test, even when a DSN is configured.
It is enabled only with `NODE_ENV=production` and a DSN, unless the Sentry
environment is explicitly `development`. Local errors remain visible normally.

Configure `SENTRY_DSN` for the API and web server, and `NEXT_PUBLIC_SENTRY_DSN` for
browser errors (these may share a project). Applications are tagged as `api`,
`web-browser`, `web-server`, or `web-edge`. Browser configuration belongs in
`apps/web/.env.local` for local development; the API reads the root `.env`.
Restart dev servers after changing configuration. Production Compose forwards the
server DSN and builds the public browser DSN into the web image; set `SENTRY_DSN`
on the deployment host before building and deploying.

The API captures unexpected request errors and explicitly reports QBO failures,
including handled validation errors. QBO reports contain method, endpoint, status,
error codes, Intuit request reference, and a Sentry event reference. Raw QBO bodies,
authorization headers, request bodies, user details, query parameters, and breadcrumbs
are excluded from error reports. The Dashboard shows QBO's validation reason and
an event reference so support can find the report. Browser API network and server
failures, rendering failures, and web server errors are also captured.

For readable uploaded web source maps, provide `SENTRY_ORG`, `SENTRY_PROJECT`, and
`SENTRY_AUTH_TOKEN` in a trusted build environment. Uploads remain disabled without
the token. Never put this token in a `NEXT_PUBLIC_*` variable or Docker build argument.

## Billed expense income in QuickBooks

Invoice lines marked **Expense** use the active QBO **Billable Expenses**
product/service, assigned to the active **Billable Expense Income** income account.
If the product/service does not exist, the first expense invoice sync creates it.
The account itself must already exist. A missing account or an existing product
mapped to a different account blocks the sync with an actionable error rather than
silently posting to Service income. The expense product mapping is checked on each sync.

Labour and fee/credit lines continue using **Service**. Both invoice creation and
edits to linked invoices use these mappings. Existing QBO invoices are not
bulk-reclassified.
Imported expense lines are classified automatically; use the line-type selector
when adding or correcting an expense manually.

## Assigned tasks

**Assigned Tasks** in the sidebar and mobile navigation opens a standalone to-do list;
these tasks are separate from project tasks used for time and budget tracking.
Admins can create tasks with a title, description, active team member, and optional
due date, then edit, reassign, complete/reopen, or delete them. Team members see
only their own assignments and can complete or reopen them. Assignee visibility
and edit permissions are enforced by the API, including when a task is reassigned.
Search, completion filters, and an admin assignee filter are available.

Run migrations before using this feature (`037_todos.sql`). Deleting a user leaves
their tasks unassigned for an admin to reassign. No assignment emails are sent.
The API dev command builds the shared package before starting so runtime helpers
are available. Web Sentry instrumentation imports its helper through the explicit
`@interface/shared/error-reporting` entry point.
