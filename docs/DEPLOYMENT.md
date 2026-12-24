# Deployment

This guide is for the owner of the Cloudflare account. It takes a fresh copy of the project to a live site. Run every command in PowerShell from the project folder (the folder that contains `wrangler.jsonc`).

Before you start you need:

- A Cloudflare account. The `account_id` in `wrangler.jsonc` must be the ID of this account. If it is a different account, change it, or delete the line.
- Node.js and npm installed.
- Dependencies installed once with `npm install`.

## 1. Sign in to Cloudflare

Sign in as the owner of the Cloudflare account set in `wrangler.jsonc`. A browser window opens for approval.

```powershell
npx wrangler login
```

## 2. Create the D1 database

Skip this step if `wrangler.jsonc` already has a real `database_id` (not all zeros).

```powershell
npx wrangler d1 create fizas-dashboard
```

The command prints a `database_id`. Copy it into `wrangler.jsonc`, replacing the all-zero placeholder in the `d1_databases` entry:

```jsonc
{ "binding": "DB", "database_name": "fizas-dashboard", "database_id": "PASTE-THE-ID-HERE", "migrations_dir": "migrations" }
```

## 3. Apply the database migrations

This creates the tables, the `revenue_events` view and the integrity triggers in the remote database.

```powershell
npm run db:remote
```

## 4. Enable R2 and create the file bucket (optional)

Uploaded files (payment proofs, receipts, invoices) are stored in R2. This step is optional. Without R2 the dashboard works fully, and the upload areas say that uploads are switched off until R2 storage is enabled. You can skip this step now and add uploads later.

To turn on uploads, the account owner does this:

1. Open the Cloudflare dashboard and choose R2 Object Storage.
2. Accept the R2 plan and add a payment card. R2 includes a free allowance. The card is required to turn it on, and usage above the allowance is billed.
3. Return to the terminal and create the bucket:

```powershell
npx wrangler r2 bucket create fizas-dashboard-files
```

4. Make sure `wrangler.jsonc` has the `r2_buckets` entry, not commented out. It should read:

```jsonc
"r2_buckets": [{ "binding": "FILES", "bucket_name": "fizas-dashboard-files" }]
```

5. Deploy the change with `npm run deploy` (see step 6).

Keep the bucket private. Never turn on public access for it. Files are only served through the signed-in dashboard.

## 5. Set the setup code

The setup code is the secret that lets the first person create the owner account. Choose a long, random code and keep it somewhere safe. Wrangler asks for the value after you run the command.

```powershell
npx wrangler secret put SETUP_CODE
```

## 6. Deploy

This builds the app and uploads the Worker. The output ends with the `workers.dev` address of the site.

```powershell
npm run deploy
```

## 7. Create the owner account

1. Open the address printed by `npm run deploy`.
2. The sign-in page shows "Let's set up your dashboard". Enter the setup code from step 5, your name, your email and a password of at least 10 characters (twice).
3. Submit the form. You are signed in as the owner.

Setup can only be done once. After it succeeds, the page asks you to sign in. If you lose the password, see [BACKUP.md](BACKUP.md#forgotten-password).

## 8. Add a custom domain (optional)

1. In the Cloudflare dashboard, go to Workers & Pages, then `fizas-dashboard`.
2. Open the Settings tab, then Domains & Routes.
3. Add the domain or subdomain you want to use and follow the prompts. The domain must be managed by Cloudflare DNS, or Cloudflare will show you the DNS records to add at your registrar.

## Configuration

| Name | Where it is set | Value | Purpose |
| --- | --- | --- | --- |
| `name` | `wrangler.jsonc` | `fizas-dashboard` | Worker name, and the address `fizas-dashboard.<subdomain>.workers.dev` |
| `account_id` | `wrangler.jsonc` | Your Cloudflare account ID | Which account the Worker is deployed to |
| `main` | `wrangler.jsonc` | `worker/index.ts` | Worker entry point |
| `assets.run_worker_first` | `wrangler.jsonc` | `/api/*` | API requests go to the Worker, everything else to the static app |
| `d1_databases` → `DB` | `wrangler.jsonc` | Database `fizas-dashboard`, with your `database_id` | Records (binding name `DB`) |
| `r2_buckets` → `FILES` | `wrangler.jsonc` | Bucket `fizas-dashboard-files` | Uploaded files (binding name `FILES`). Optional: without it, uploads are disabled and everything else works |
| `SETUP_CODE` | Secret, `npx wrangler secret put SETUP_CODE` | Your chosen code | Required once, to create the owner account |
| `SETUP_CODE` (local) | `.dev.vars`, local only | `any-code` for testing | Same name, used by `npm run dev`. Never committed |

No other secrets are needed.

## After deployment

- Redeploy with `npm run deploy` after every change to the code.
- After a change to a file in `migrations/`, run `npm run db:remote` before deploying.
- Keep backups. See [BACKUP.md](BACKUP.md).
