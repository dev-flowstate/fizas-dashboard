# Fiza,s Dashboard

Fiza,s Dashboard is a private back office for a small shop. It records orders, payments, refunds, expenses and customers, issues numbered receipts (PDF), keeps files such as payment proofs next to the records they belong to, and keeps an audit log of every change. It has one owner account, protected by a setup code.

## Stack

- **Frontend:** React 19, Vite 8, Tailwind CSS 4, Recharts (charts), TanStack Query, React Router, lucide-react icons, jsPDF (receipts)
- **API:** Hono running on a Cloudflare Worker, validated with zod (schemas in `shared/`)
- **Storage:** Cloudflare D1 (SQLite) for records, Cloudflare R2 for uploaded files (optional: without R2 the app works, and uploads are switched off with a message; see [DEPLOYMENT.md](docs/DEPLOYMENT.md#4-enable-r2-and-create-the-file-bucket-optional))
- **Tooling:** TypeScript, Wrangler (Cloudflare CLI)

## Folder map

| Path | Contents |
| --- | --- |
| `src/` | React app. `pages/` (one file per screen), `components/` (shared UI, receipt layout), `lib/` (API client, PDF and receipt helpers, date ranges), `styles/` |
| `worker/` | Hono API. `index.ts` (app entry, mounts everything under `/api`), `auth.ts` (sign in, sessions, owner setup), `db.ts`, `env.ts`, `http.ts`, `routes/` (one file per resource), `services/` (`demo.ts`, `payments.ts`) |
| `shared/` | Types, zod schemas, money and time helpers used by both the app and the Worker |
| `migrations/` | D1 SQL. `0001_schema.sql` (tables and the `revenue_events` view), `0002_integrity_triggers.sql` (database rules) |
| `tests/` | Tests run with the Node test runner: `unit.test.mjs` (money and time helpers) and `api.test.mjs` (starts a local Worker and tests the API). `wrangler.test.jsonc` is the test Worker config (see Tests below) |
| `scripts/` | `make_fonts.py`, converts the WOFF fonts to TTF for jsPDF |
| `public/` | Static files served as they are, including `public/fonts/` |
| `docs/` | Deployment, backup and database notes |

Configuration lives in `wrangler.jsonc` (Worker name, D1 and R2 bindings) and `vite.config.ts` (Vite dev server port 5184, which forwards `/api` to the Worker on 5183).

## Local development

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Create a file named `.dev.vars` in the project folder with this one line. It is read only by the local dev server and is listed in `.gitignore`:

   ```text
   SETUP_CODE=any-code
   ```

3. Create the local database and apply the migrations:

   ```powershell
   npm run db:local
   ```

4. Start the app. This builds it and serves the app and the API together with `wrangler dev`:

   ```powershell
   npm run dev
   ```

5. Open http://localhost:5183 in a browser. The page asks you to create the owner account, using the setup code from step 2.

For faster UI work, run `npm run dev:ui` in a second terminal while `npm run dev` keeps running. It starts Vite with hot reload on http://localhost:5184 and sends API calls to the Worker on port 5183.

The dev server does not open a browser window by itself.

## Tests

```powershell
npm test
```

This runs `node --test "tests/*.test.mjs"`. `api.test.mjs` starts its own local Worker with `tests/wrangler.test.jsonc`, using a throwaway local database and R2 store.

Type checking and a production build are `npm run typecheck` and `npm run build`.

## How money is counted

- Every amount is an **integer number of minor units** (paisa). `1,250.00` is stored as `125000`. Column names end in `_minor`. Money is never stored as a decimal.
- Timestamps are UTC ISO-8601 text.
- Money that has been recorded is never edited or deleted. A mistake is voided and recorded again.
- **Revenue has one definition**, the `revenue_events` view in `migrations/0001_schema.sql`. Every total and chart uses it:
  - money received minus refunds, for orders in status `processing`, `completed` or `refunded`;
  - plus manual adjustments (transactions with no order).
- **Pending orders:** payments on a pending order are deposits. They are held and do not count as revenue until the order moves past pending.
- **Cancelled orders:** nothing on a cancelled order counts.
- **Expenses** are recorded separately and are not part of the revenue view.

## Documentation

- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): first deployment to Cloudflare, step by step, and the configuration table
- [docs/BACKUP.md](docs/BACKUP.md): backups, restores, and resetting a forgotten password
- [docs/DATABASE.md](docs/DATABASE.md): the tables, the view, and the integrity triggers
