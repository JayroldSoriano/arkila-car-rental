# Garahe local update: fleet page with real car models, plus the UI redesign

This folder holds every file your local `garahe` copy needs on top of the Dec 10 production version.
Paths match the site's own layout, so each file goes to the same path in your project.

## Files

| Path | Status | What it is |
|---|---|---|
| `app/[slug]/fleet/page.tsx` | new | The fleet showcase route, `/<slug>/fleet` (read-only) |
| `components/FleetShowcase.tsx` | new | Fleet page UI with 3D viewer. Cars with real models show first |
| `components/fleet.module.css` | new | Fleet page styles |
| `lib/fleetModels.ts` | new | Picks each car's 3D model and its licence credit |
| `scripts/build-body-models.mjs` | new | Builds the 7 body-type stand-in models at build time into `public/models/body/v1/` |
| `scripts/fetch-fleet-models.mjs` | new | Downloads the 10 real car models at build time into `public/models/fleet/v3/`, pinned to one commit of the public garahe-models repo and checked by SHA-1 |
| `package.json` | replaced | Only the `build` and `predev` scripts changed (see below), so `npm run dev` also makes the car models. No dependency changes |
| `app/globals.css` | replaced | Redesigned look (landing, admin, booking), with the mobile spacing fix |
| `app/layout.tsx` | replaced | Loads the Archivo font, new page title |
| `components/Storefront.tsx` | replaced | Redesigned tenant landing page `/<slug>` |

`package.json` build script, before and after:

```
"build": "node scripts/fetch-model.mjs && next build"
"build": "node scripts/fetch-model.mjs && node scripts/build-body-models.mjs && node scripts/fetch-fleet-models.mjs && next build"
```

`predev` gets the same two extra steps, so the fleet page has its models in `npm run dev` too.

Left out on purpose: `scripts/prepare-fleet-models.mjs`, a one-off helper the build doesn't use.

## Dependencies and settings

- New dependencies: none. `@gltf-transform/cli` (already a devDependency) is what `build-body-models.mjs` uses.
- New env vars: none. The existing ones (Blob token and the rest) come from your own `.env.local`, for example via `vercel env pull .env.local`.
- The build needs internet: it downloads models from raw.githubusercontent.com and the font from Google Fonts.
- The build makes `public/models/fleet/` and `public/models/body/`. Both are already ignored by the existing `public/models/` line in `.gitignore`.

## Commands

```
npm install
npm run build
npm run dev        # then open http://localhost:3000/<slug> and http://localhost:3000/<slug>/fleet
```

`npm start` serves the production build after `npm run build`.

## Rules to keep

- Keep the hidden "arkila" internal IDs (backup login secret, calendar event IDs, Google event tag). Renaming them logs owners out or duplicates calendar events.
- One double-booking check, tenant data kept separate (see CLAUDE.md).
- Local dev reads the same Blob store as the live site, so don't save test bookings or car edits for real tenants.
- Nothing here is deployed to production.

## Car model credits

The 10 real models are CC BY 4.0 (Corolla CC BY-SA 4.0); the fleet page shows each author's credit.
The full list is in the README of github.com/JayroldSoriano/garahe-models.
