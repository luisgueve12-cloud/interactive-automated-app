# Vault Money (interactive-automated-app)

Personal finance workspace: transactions, budgets, bills calendar, savings goals, debt payoff, statement import, PDF/CSV export. English and Spanish. Vanilla JS + Vite, no framework, no TypeScript (except `db/schema.ts`).

## Run
- `npm install`, then `npm run dev` (Vite; picks the next free port if 5173/5174 are taken, so read the "Local:" line)
- `npm run build` -> `dist/`
- `npm test` runs Vitest (money, validation, tile filters). No lint or typecheck yet.
- Node >= 24 (`engines`).
- `npm run dev:full` builds and runs the real Worker locally (AI chat + import work; put `GEMINI_API_KEY=...` in `.dev.vars`, which is gitignored). Must be signed in.
- Money: stored as dollars with 2 decimals; all sums go through `sumMoney` (whole cents) in `src/model.js`. Never `+` money floats directly.
- Plain `npm run dev` runs only the frontend in demo mode. `/api/*` routes do not exist under `vite dev`, so AI chat and statement import fail locally.

## Files
- `src/app.js`: global `state`, hash navigation, event handlers, auth/session flow, save/load, AI chat call, CSV/PDF export
- `src/views.js`: page templates (string HTML). `src/dialogs.js`: modal forms. `src/ui.js`: `esc`, icons, formatters, shared widgets
- `src/model.js`: workspace shape, `validateWorkspace`, categorization, money math. Shared with the server
- `src/importer.js`: sends each statement to `/api/import` as base64, maps results to transactions, flags duplicates
- `src/cloudSync.js`: Supabase auth + `workspaces` table read/write (imports supabase-js from esm.sh at runtime)
- `src/styles.css`: all styling; breakpoints at 1530, 1120, 900, 690, 380px
- `worker.js`: Cloudflare Worker. `/api/ai`, `/api/import` (Gemini), everything else -> `env.ASSETS`. Config in `wrangler.jsonc`

## Conventions
- Escape every interpolated user string with `esc()` from `src/ui.js`. Views build HTML strings, so a missed `esc` is an XSS bug.
- Positive amount = income, negative = expense. Dates are local `YYYY-MM-DD`. Currency changes formatting only, never converts amounts.
- Validate all workspace data with `validateWorkspace` (client and server).
- Imports must show a review step; never save parsed entries without user confirmation.
- Nothing connects to banks or moves money. Keep it that way.

## Architecture (decided)
- Host: Cloudflare Worker (`worker.js`, `wrangler.jsonc`). Storage and auth: Supabase (`src/cloudSync.js`). The old Netlify/Drizzle code was removed.
- Saves are revision-checked: `saveWorkspace` updates only where `revision = loaded revision`, else throws `WorkspaceConflictError`.
- `/api/ai` and `/api/import` require a Supabase bearer token (`authHeaders()`), same origin, and a body under 12 MB. Demo mode cannot use AI.
- Statements are uploaded to Google Gemini for parsing; the UI says so. Do not claim files stay on the device.
- Imports flag duplicates with `keyFor` (date + name + cents) against existing transactions and earlier rows in the same batch.
- Secrets: `GEMINI_API_KEY` is a Cloudflare env var. The Supabase publishable key is public by design, so RLS on `workspaces` protects data.

## Working rules
- Surgical changes; match the existing plain-JS style. No new framework or build step without asking.
- Before calling work done: `npm run build` passes and the changed page works in the browser at desktop and ~390px width.
