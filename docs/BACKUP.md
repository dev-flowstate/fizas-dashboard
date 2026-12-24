# Backups and recovery

The dashboard keeps two kinds of data:

- **Records** in the D1 database `fizas-dashboard` (orders, payments, expenses, customers, receipts, audit log).
- **Files** in the R2 bucket `fizas-dashboard-files` (payment proofs, receipts, invoices).

Back up both. Run the commands in PowerShell from the project folder.

## Database: Time Travel

D1 keeps a history of the database and can restore it to a point in time. Retention is 7 days on the free plan and 30 days on a paid plan.

Show the available restore window:

```powershell
npx wrangler d1 time-travel info fizas-dashboard
```

Restore the database to a time shortly before a problem. Use a UTC timestamp in ISO-8601 form, for example `2026-12-20T09:00:00Z`:

```powershell
npx wrangler d1 time-travel restore fizas-dashboard --timestamp=2026-12-20T09:00:00Z
```

Time Travel restores the database in place. Use it for mistakes made in the last few days. For anything older, use a weekly export.

## Database: weekly export

Once a week, save a full copy of the database to a file:

```powershell
npx wrangler d1 export fizas-dashboard --remote --output=backup.sql
```

Keep the `.sql` files somewhere other than this computer, for example an external drive or a second cloud account. Name them with the date so that you keep several weeks. The file contains customer names, phone numbers and amounts, so store it privately.

### Restoring an export into a new database

Use this when the live database is lost or damaged and you need a copy to restore into.

1. Create an empty database with a new name:

   ```powershell
   npx wrangler d1 create fizas-dashboard-restored
   ```

   Copy the `database_id` it prints.

2. Load the export into it:

   ```powershell
   npx wrangler d1 execute fizas-dashboard-restored --remote --file=backup.sql
   ```

3. In `wrangler.jsonc`, change the `d1_databases` entry to the new name and ID:

   ```jsonc
   { "binding": "DB", "database_name": "fizas-dashboard-restored", "database_id": "THE-NEW-ID", "migrations_dir": "migrations" }
   ```

4. Deploy the Worker so it uses the new database:

   ```powershell
   npm run deploy
   ```

Keep the old database until you have checked the restored one.

## Files: copy R2 with rclone

If R2 has not been enabled (see [DEPLOYMENT.md](DEPLOYMENT.md#4-enable-r2-and-create-the-file-bucket-optional)), there are no files to copy and this section does not apply.

R2 has no built-in export, so copy the bucket with rclone, which talks to R2 through its S3 API.

1. Install rclone from https://rclone.org/downloads/.
2. In the Cloudflare dashboard, open R2 Object Storage, then Manage R2 API Tokens, and create an API token with Object Read permission for the bucket `fizas-dashboard-files`. Note the Access Key ID, the Secret Access Key, and the endpoint `https://<account_id>.r2.cloudflarestorage.com`.
3. Configure an rclone remote named `r2`:

   ```powershell
   rclone config
   ```

   Choose `n` (new remote), name it `r2`, choose the type `s3`, provider `Cloudflare`, and enter the keys and endpoint from step 2.

4. Copy the bucket to a folder on your computer:

   ```powershell
   rclone sync r2:fizas-dashboard-files "C:\Backups\fizas-files"
   ```

`sync` makes the folder match the bucket, so it deletes local files that are no longer in R2. The app never deletes files (it hides them), so this is normally safe. If you want to keep older copies, use `rclone copy` with the same arguments instead.

## What to check after a restore

- Sign in and open the Overview page. Compare the totals with your own records for the same period.
- Open Orders and Expenses and check that the latest entries are present.
- Open the audit history of one recent order. Check that the events are there.
- Open a receipt and a file attachment. The file must open, which confirms the R2 copy is intact.
- Do not test writes on a restored database that holds real records. Record and void a test entry only on a copy that you will throw away.

## Forgotten password

Use this if the owner cannot remember the password. The records are kept. Only the sign-in details are reset.

1. Reset the password and sign out every session:

   ```powershell
   npx wrangler d1 execute fizas-dashboard --remote --command "UPDATE users SET password_hash = ''; DELETE FROM sessions;"
   ```

2. Open the site. The sign-in page now asks you to set up the dashboard again.
3. Enter the setup code (the value of the `SETUP_CODE` secret), your name, your email and a new password. The existing owner record is reused, so the old orders, payments and audit history stay attributed to you.

If you also forgot the setup code, set a new one with `npx wrangler secret put SETUP_CODE` and use the new value in step 3. Then deploy with `npm run deploy` if you changed anything else.
