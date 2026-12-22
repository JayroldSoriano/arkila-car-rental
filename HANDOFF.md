# Garahe — handoff to Claude Code

This folder is the complete Garahe source as of 2026-12-10, matching what is live on
https://arkila-car-rental.vercel.app. It is **not a git repo yet** and has **no `node_modules`**.
Project context, architecture and rules are in `CLAUDE.md`; Claude Code reads that automatically.

## Quick start: paste this into Claude Code

Open a terminal in this folder, run `claude`, and paste:

> Read CLAUDE.md and HANDOFF.md, then set this project up locally by following "Setup steps" in HANDOFF.md.
> Stop and ask me before anything that creates something outside this folder (the GitHub repo, the Vercel
> link) or touches production. Finish with a short report of what worked and what still needs me.

## Setup steps (for Claude Code)

### 1. Check tools
- `node -v` must be 22.x (Vercel runs Node 22). If not, tell the user to install it (e.g. `nvm install 22`).
- `git --version`. Optional: `gh --version` (GitHub CLI) and `npx vercel --version`.

### 2. Put the Claude Code project settings in place
The upload couldn't write into `.claude/`, so the shared project settings (safe command allow-list, and
`.env*` files blocked from reading) ship as `dev/claude-settings.json`:
```bash
mkdir -p .claude && mv dev/claude-settings.json .claude/settings.json
```

### 3. Install and verify
```bash
npm install
npm run typecheck
npm run build        # also downloads and compresses the 3D sample model into public/models/
```
All three must pass. Then `npm run dev` and check http://localhost:3000, `/sakay-rentals` and
`/sakay-rentals/admin` (PIN 1234). Without env vars the app stores data in `/tmp/arkila-tenants/`.

### 4. Create the git repo (local only)
```bash
git init -b main
git add -A
git status            # confirm no .env*, node_modules, .next or public/models are staged
git commit -m "Garahe MVP: per-tenant rental portals, shared availability, Google Calendar sync"
```

### 5. Push to GitHub (ask the user first)
Suggested: private repo `JayroldSoriano/garahe`.
```bash
gh repo create JayroldSoriano/garahe --private --source . --remote origin --push
```
If `gh` isn't installed or logged in, give the user the manual steps (create an empty private repo on
github.com, then `git remote add origin … && git push -u origin main`).

### 6. Link Vercel (ask the user first)
The project already exists: **arkila-car-rental** (team `team_s9ttarg5n4ua7vdyS8eUMjWj`).
```bash
npx vercel login
npx vercel link --project arkila-car-rental --yes
npx vercel git connect            # connects the GitHub repo so pushes to main deploy to production
```
Notes:
- Connecting Git means the next push to `main` deploys to production. Make sure `main` builds first.
- The project can be renamed to `garahe` in Vercel settings later; check https://arkila-car-rental.vercel.app
  still resolves afterwards.

### 7. Local env (optional)
```bash
cp .env.example .env.local
```
Fill only what you need. To copy production secrets: `npx vercel env pull .env.local`, then **remove
`BLOB_READ_WRITE_TOKEN`** unless you intend to read and write production data. Never commit `.env*` files.

### 8. Test the Google Calendar sync locally (no Google account needed)
Follow the header of `dev/google-sync-e2e.sh`: start `npm run mock:google`, start the app on :3300 with the
mock env vars, then `npm run test:google`. Expected: steps A–N all print sensible output; "portal refuses
Vios" prints 409, cron without secret prints 401, disconnect shows `connected: False`.

## Where things stand

Done and live:
- Per-tenant portals at `/<slug>`, signup at `/signup`, owner admin at `/<slug>/admin`.
- One overlap rule across web, Messenger, walk-in, phone and maintenance; CAS writes on Vercel Blob.
- 360° car viewer with paint variants and AR; per-car iCal feeds; Messenger quick-reply generator.
- Google Calendar two-way sync: built and tested against the mock; **off in production** until a Google
  OAuth client exists.
- Rebranded from Arkila to Garahe (user-facing text only; see CLAUDE.md rule 6 for kept internal ids).

Waiting on the user:
- Buy **garahe.co** (Vercel quoted $29.99 first year, $24.80 renewal on 2026-12-09).
- Google Cloud OAuth client → add `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in Vercel (steps in the plan doc).

Suggested next tasks, in order:
1. After garahe.co is bought: add it + `*.garahe.co` to the Vercel project, set `ROOT_DOMAIN=garahe.co` and
   `APP_URL=https://garahe.co`, and update the Google redirect URI to `https://garahe.co/api/google/callback`.
2. Self-serve custom domains (owner enters a domain in the Business tab → Vercel Domains API → DNS
   instructions → verify; middleware reads a stored domain→slug map instead of `TENANT_DOMAINS`;
   `/admin` on a custom domain redirects to the main domain).
3. Billing: plans by fleet size + online deposits (PayMongo or HitPay, each owner's own account).
4. Supabase Postgres + Auth migration.

## Reference

- Plan doc: https://claude.ai/artifact/TqvUZah9BNJcPaUfqyLkti
- Live app: https://arkila-car-rental.vercel.app (demo PIN 1234 for both demo portals)
