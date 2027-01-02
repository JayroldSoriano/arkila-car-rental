# Garahe — project guide for Claude Code

Garahe (garahe.co, working name was "Arkila") gives each Philippine car-rental business its **own booking portal**.
The owner shares one link on Facebook, Instagram and TikTok. Renters see only that business's cars, rates and
open dates and request a booking. Bookings from every channel (portal, Messenger, walk-in, phone, maintenance
blocks, Google Calendar) share **one availability calendar per car**, so a car can never be double-booked.

It is a **per-tenant portal, not a marketplace**: a business's link never shows another business's fleet.

Owner: Jayrold Soriano (Tala Labs). Status: working MVP, deployed, demo data only, no paying tenants yet.

## Commands

```bash
npm install
npm run dev          # http://localhost:3000 (predev downloads + compresses the 3D sample model once)
npm run typecheck    # tsc --noEmit — run after every change
npm run build        # production build (also fetches the 3D model)
npm run mock:google  # local Google OAuth + Calendar stand-in on :4500
npm run test:google  # end-to-end Google sync test; see the header of dev/google-sync-e2e.sh for setup
```

Demo portals (seeded automatically on first read): `/sakay-rentals` (14 cars, Parañaque; one per real 3D model file) and
`/bayani-rentals` (5 cars, Cebu). Admin at `/<slug>/admin`, demo PIN **1234**. "Reset demo" in the admin
re-seeds with dates relative to today.

With no env vars set, data lives in `/tmp/arkila-tenants/<slug>.json`. Delete that folder for a clean slate.

## Stack

- Next.js 15.5 App Router, React 19, TypeScript 5.9 (strict). Node 22.
- No database yet: **Vercel Blob**, one private JSON document per tenant (`tenants/<slug>.json`).
- `@google/model-viewer` for the 360° / AR car viewer; sample model "CarConcept" (CC BY 4.0, Khronos).
- Plain CSS in `app/globals.css` (no Tailwind). Font: Plus Jakarta Sans.
- Deployed on Vercel, functions in `sin1` (Singapore). Daily cron in `vercel.json`.

## Layout

```
app/
  page.tsx, signup/, dashboard/          Garahe's own pages (landing, create portal, owner finder)
  [slug]/page.tsx                        tenant storefront (renter view)
  [slug]/cars/[carId]/page.tsx           old car address: redirects to /fleet/<carId>, dates kept
  [slug]/admin/page.tsx                  owner dashboard (components/Dashboard.tsx)
  api/tenants                            check slug / create a tenant
  api/t/[slug]/public                    public fleet + busy ranges (no names/phones)
  api/t/[slug]/bookings                  renter booking request (creates a pending hold)
  api/t/[slug]/cars/[carId]/ical         per-car iCal feed (busy times only)
  [slug]/admin/turnaround/[carId]        owner walks around a car, phone takes 96 photos (components/TurnCapture.tsx)
  api/t/[slug]/owner/cars/[id]/turn      owner-only: upload, publish, remove a photo turnaround (refused for demo tenants)
  api/t/[slug]/turn/[carId]/[id]/[part]  public turnaround photos, only while the car shows that turnaround
  api/t/[slug]/owner/*                   owner-only: login/logout, state, bookings, cars, settings, reset, google/*,
                                         files (renter documents), renters/[id] (password reset)
  api/t/[slug]/renter/*                  renter accounts: signup, login, logout, me, docs
  [slug]/fleet, [slug]/fleet/[carId]     3D carousel + shop-style car page with live price and booking
  [slug]/account, [slug]/contract/[ref]  renter's account (documents, bookings); signed agreement (owner or signer only)
  api/google/callback, api/google/webhook   Google OAuth return + push notifications (shared by all tenants)
  api/cron/google-sync                   daily safety-net sync (needs Bearer CRON_SECRET)
components/                              Storefront, CarPage, Viewer360, MonthCalendar, Dashboard, SignupForm…
lib/
  types.ts        data model (Tenant, Car, Booking, GoogleLink, SyncIssue, TenantDb)
  store.ts        per-tenant document store: readTenant / mutateTenant (CAS) / createTenantDoc / listTenantSlugs
  availability.ts findConflict (THE overlap rule), busyRanges, dayStatus
  bookings.ts     createBooking: every channel creates bookings here
  auth.ts, pin.ts owner sessions (per-tenant cookie) and scrypt PIN hashes
  tenant.ts       slug rules, reserved slugs, toPublic (strips secrets)
  google.ts       minimal Google OAuth + Calendar v3 client (fetch, no SDK)
  gsync.ts        two-way sync engine (push, pull, watch channels)
  crypto.ts       AES-256-GCM for refresh tokens; HMAC-signed expiring tokens
  seed.ts         demo tenants, fleets and bookings
  requirements.ts renter requirements + rental agreement (shared by browser and server; default PH template)
  renter.ts       renter sessions (cookie rn_<slug>, signed, invalidated by password change)
  files.ts        private files (renter-files/<slug>/…; locally /tmp/arkila-tenants/files)
  turn.ts         photo turnarounds: the guided walk, shot count, pack format (shared by browser and server)
  turnClean.ts    lining up, even light, plate following; turnDraw.ts is its canvas side, all on the owner's phone
  turnStore.ts    unfinished walks and demo results, in the phone's own IndexedDB
  turnFiles.ts    where published photos live (turnarounds/<slug>/<carId>/<id>/<part>.bin)
  time.ts         Asia/Manila date helpers (all business dates are Manila time)
middleware.ts                            host → tenant routing for subdomains / custom domains
dev/                                     mock Google server + e2e sync test (not deployed logic)
scripts/fetch-car-finder.mjs             puts MediaPipe's car finder in public/car-finder at build time
scripts/fetch-model.mjs                  downloads + compresses the 3D model at build time
```

## Rules that must not break

1. **One overlap rule.** Every booking from every channel goes through `createBooking` → `findConflict`:
   conflict when `newStart < existingEnd + buffer && existingStart < newEnd + buffer` against **pending and
   confirmed** bookings of the same car. Pending web requests hold their dates. Don't add a second check path.
2. **Writes are compare-and-swap.** Always change tenant data through `mutateTenant(slug, fn)`. It reads the
   blob ETag via `head()` (not `get()`), runs `fn`, and writes with `ifMatch`; on a race it retries (up to 14,
   full jitter) and **re-runs `fn` on fresh data**, so `fn` must be pure/idempotent and do no network I/O.
   Do Google calls before or after a mutation, never inside it.
3. **Tenant isolation.** Each tenant is a separate document. Public APIs return `toPublic(tenant)`, which strips
   `pinSalt`, `pinHash` and `google`. Public busy ranges never include names or phones.
4. **Per-tenant owner sessions.** Cookie `ak_<slug>` = HMAC(SESSION_SECRET, `id:slug:pinHash`). A session for one
   business never opens another's admin; changing the PIN logs out every device. Check with `requireOwner`.
5. **Secrets stay server-side.** Refresh tokens are stored encrypted (`v1.iv.tag.enc`). Never log or return them.
6. **Internal ids still say "arkila" on purpose**: the `arkila-demo-secret` fallback, cookie prefix `ak_`, iCal
   UID suffix `@arkila`, Google event tag `extendedProperties.private.arkila`, event id prefix `ark`, and
   `/tmp/arkila-tenants`. Renaming them logs owners out or duplicates calendar events. User-facing text says Garahe.
7. Times are ISO strings with offset; business days are Asia/Manila. Use `lib/time.ts` helpers.
8. **Renter requirements.** When a tenant has requirements or an enabled agreement (`needsAccount`), web bookings
   need a signed-in renter with every required document and a signature on the exact agreement text the
   server renders (`renderContract` + `contractVars`). The signed copy is a private file written before the
   booking mutation and deleted if it fails. Renter files never go under `tenants/` (listTenantSlugs reads
   that prefix as businesses). Owner bookings (walk-in, phone, Messenger) are not affected.

## Routing

- Path: `<host>/<slug>` (what works today).
- Subdomain: `<slug>.<ROOT_DOMAIN>` (set `ROOT_DOMAIN`, add a wildcard domain in Vercel).
- Custom domain: map host → slug in `TENANT_DOMAINS` (JSON env, manual for now).
- On a tenant host the middleware rewrites to `/<slug>/…` and sets `x-portal-base: ""` so links drop the slug
  (`lib/portal.ts → portalBase`). Garahe's own pages are not reachable on a tenant host.

## Google Calendar two-way sync (built, switched off in prod)

- Off until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; the admin card then says "Coming soon".
- Scope `calendar.app.created`: the app creates one "Garahe · <business>" calendar in the owner's account and
  can't see anything else.
- Push: a booking change sets `gcalDirty`; `pushBookings` runs right after the response via `after()`.
  Deterministic event ids (`eventIdFor`) make retries safe. Pending = yellow "On hold · …", confirmed green,
  maintenance grey.
- Pull: incremental `syncToken`; HTTP 410 → full resync. Owner-created events titled with a car name
  ("Vios – Juan") become `source: 'google'` bookings. Clashes aren't blocked: the event is renamed
  "⚠ Not blocked · …", an issue is listed, and it's retried every sync until the dates free up. Garahe-made
  events moved/deleted in Google are put back (info note, auto-expires after 3 days).
- Triggers: after each change (push), `events.watch` webhooks (HTTPS only, 7-day channels), "Sync now",
  daily cron at 19:17 UTC (03:17 Manila).
- Google Cloud setup steps are in the plan doc (see Links).

## Environment

See `.env.example`. Production values live in Vercel; `vercel env pull .env.local` fetches them.
Set in prod: `BLOB_READ_WRITE_TOKEN`, `SESSION_SECRET`, `TOKEN_ENC_KEY`, `CRON_SECRET`, `APP_URL`.
`OWNER_PIN` is a leftover from v1 and unused; safe to delete in Vercel.

⚠ Pulling `BLOB_READ_WRITE_TOKEN` into `.env.local` points local dev at the **production** blob store.
Leave it out unless you mean that.

## Deployment

- Vercel project `arkila-car-rental` (id `prj_OJwtRKKvNEg8ay1sgw62jyLek2lB`), team `team_s9ttarg5n4ua7vdyS8eUMjWj`.
- Live: https://arkila-car-rental.vercel.app. Domain to connect: garahe.co (not bought/connected yet).
- So far every deploy was pushed by file upload (no Git link). Next step: push this repo to GitHub and connect
  it to the Vercel project so `main` deploys automatically.
- Blob store `store_nwMvwJ0IyxOindDi`.

## Testing

No unit-test framework yet. Before shipping: `npm run typecheck`, `npm run build`, click through the two
demo portals, and run `npm run test:google` when touching `lib/gsync.ts`, `lib/google.ts` or booking routes.

## Roadmap (agreed direction)

1. Connect garahe.co: wildcard subdomains + self-serve custom domains via the Vercel Domains API
   (`POST /v10/projects/{id}/domains`, verify endpoint, DNS instructions in the admin). Admin and Google
   connect stay on the main domain (cookies are per host; Google redirect URI is fixed).
2. Monetization: tiered subscription by fleet size (Free 2 cars / Starter ₱799 / Pro ₱1,799 / Fleet ₱3,999+)
   plus a small renter-paid fee on online deposits through PayMongo/HitPay. No commission on rentals.
3. Move storage to Supabase Postgres (exclusion constraint for overlaps) + Supabase Auth (phone OTP).
4. Messenger bot that books through the same `createBooking` path.

## Links

- Plan doc (Claude Docs): https://claude.ai/artifact/TqvUZah9BNJcPaUfqyLkti
- Handoff and local setup: `HANDOFF.md`
