# Database backups

Every night at 21:30 UTC (03:00 IST) `.github/workflows/db-backup.yml` dumps the production
Postgres (Supabase project `ywojpnfyxxltvihqmcni`), encrypts it with `age`, and uploads it to a
private Cloudflare R2 bucket. A weekly drill (`db-backup-restore-drill.yml`) restores the
newest backup into a throwaway Postgres and checks the data. Failures open a GitHub issue
("DB backup failed YYYY-MM-DD"). Code lives in `scripts/db-backup/`.

This is in addition to Supabase's own backups. It exists so a lost or locked Supabase project,
or a bad migration noticed late, is not the end of the data.

## What is backed up

| Included                                                                                                                                            | Not included                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public` (all app data), `business` (Waves Business, once migrated), `auth` (users, identities), `storage` (file _metadata_), `supabase_migrations` | Files in the R2 media/receipt buckets and the OTA bucket (images and updates). Separate: turn on R2 bucket versioning or replication yourself if you want them protected.                                                                                                          |
| Extension declarations                                                                                                                              | Supabase-managed schemas: `graphql`, `graphql_public`, `pgsodium`, `pgsodium_masks`, `realtime`, `supabase_functions`, `vault`, `_realtime`, `pgbouncer`, `net`, `cron`. They need superuser or are recreated by Supabase, and they are what breaks restores into a fresh project. |
|                                                                                                                                                     | Roles, passwords and grants (`--no-owner --no-privileges`). `restore.sh` recreates the standard Supabase roles; RLS policies are in the dump.                                                                                                                                      |
|                                                                                                                                                     | Edge function code and secrets (code is in git; secrets are in Supabase).                                                                                                                                                                                                          |
|                                                                                                                                                     | Supabase Auth config (site URL, providers). Kept in the dashboard.                                                                                                                                                                                                                 |

Per run we store, under `db/daily/YYYY-MM-DD/`:

- `waves-<timestamp>.dump.age`: `pg_dump --format=custom`, encrypted.
- `waves-<timestamp>.schema.sql.age`: schema-only plain SQL, encrypted.
- `manifest.json`: timestamps, Postgres version, size and sha256 of each file, and exact row counts for every `public` and `business` table plus `auth.users` and `storage.objects`. The manifest holds counts only, no data, so it is not encrypted.

Two runs on the same day (for example a manual one) share the folder; `manifest.json` describes the later one.

## Retention

Sundays (UTC) are also copied to `db/weekly/`, the 1st of each month to `db/monthly/`.
After each upload the job prunes to the newest **14 daily, 8 weekly, 12 monthly** dates
(`scripts/db-backup/prune.mjs`, unit tested). The date just written is never pruned. If listing the
bucket fails, nothing is deleted.

## Encryption

Backups are encrypted with [age](https://age-encryption.org) to a public key. GitHub only ever
holds the public key (`BACKUP_AGE_RECIPIENT`), so a leaked GitHub secret or R2 token cannot read a
backup. Plaintext dumps exist only in the runner's temp folder and are deleted before upload.
**Lose the private key and the backups are unreadable.** Keep two copies offline.

The Postgres client version is auto-detected from the server (`show server_version`) and installed
from the PostgreSQL apt repo, so `pg_dump` always matches.

## One-time owner setup

1. **Bucket.** Cloudflare dashboard, R2, Create bucket `waves-backups`. Leave it private: do not
   enable the public `r2.dev` URL and do not attach a custom domain.
2. **R2 token.** R2, Manage API tokens, Create API token: permission **Object Read & Write**,
   "Apply to specific buckets only" = `waves-backups`. Note the Account ID, Access Key ID and
   Secret Access Key.
3. **age keypair.** On your own machine (`brew install age`):
   ```
   age-keygen -o waves-backup.key
   ```
   It prints `Public key: age1...`. Save `waves-backup.key` in the password manager and print a
   copy for a drawer; then delete it from the laptop. Never commit it.
4. **Connection string.** Supabase, Project Settings, Database, Connection string, **Session
   pooler** (port 5432; it works from GitHub's IPv4 runners). Replace `[YOUR-PASSWORD]`. Using a
   dedicated read-only role is better than `postgres` if you have one that can read `auth` and
   `storage`; otherwise `postgres` works.
5. **GitHub environment.** Repo, Settings, Environments, New environment `db-backup`. Add secrets:
   - `BACKUP_DATABASE_URL`: the connection string from step 4
   - `BACKUP_R2_ACCOUNT_ID`, `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY`: from step 2
   - `BACKUP_R2_BUCKET`: `waves-backups` (optional, that is the default)
   - `BACKUP_AGE_RECIPIENT`: the `age1...` public key from step 3
   - _Optional, for restore drills:_ `BACKUP_AGE_IDENTITY`: the whole contents of `waves-backup.key`.
     Without it the drill skips with a notice. Trade-off: anyone who can edit this repo's workflows
     can then read the key, so only add it if you accept that; the alternative is to run a drill by
     hand with `restore.sh` every few months.
6. **First run.** Actions, "DB backup", Run workflow. Check `db/daily/<today>/` appears in the
   bucket. Then run "DB backup restore drill" once if you added the identity.

## Restore

Pick the backup in the R2 dashboard (or with the AWS CLI), download the `.dump.age` and
`manifest.json`, then:

```
export AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... AWS_DEFAULT_REGION=auto
aws --endpoint-url https://<ACCOUNT_ID>.r2.cloudflarestorage.com s3 ls s3://waves-backups/db/daily/
aws --endpoint-url https://<ACCOUNT_ID>.r2.cloudflarestorage.com s3 cp s3://waves-backups/db/daily/2026-12-07/ . --recursive

scripts/db-backup/restore.sh --identity waves-backup.key \
  --target "postgresql://postgres:<pw>@<host>:5432/postgres" waves-<timestamp>.dump.age
scripts/db-backup/verify-counts.sh --target "<same url>" manifest.json
```

The target must be an empty database: a new Supabase project or a local Postgres of the same
major version (the `pg_restore` you run must be that version too). `restore.sh` refuses any target
containing the production project ref unless you add `--i-know`, because restoring over production
overwrites live data. A few `pg_restore` errors about Supabase-managed objects are normal; trust
`verify-counts.sh`. After restoring into a new Supabase project you still need to: re-set Auth
settings and providers, redeploy edge functions, set their secrets, and point the apps at the new URL.
`*.schema.sql.age` files restore with the same script (schema only, no data).

## Testing the tooling

- `node --test scripts/db-backup/prune.test.mjs`: retention selection.
- `scripts/db-backup/test-local.sh`: end to end against a local Postgres (needs `age`, `jq`;
  defaults to the test cluster on port 54330). Fakes R2 with a directory. Covers dump, encryption,
  manifest checksum, daily/weekly/monthly copies, pruning, wrong-key failure, production refusal,
  restore and count verification.

## Cost

R2 storage is $0.015 per GB-month, egress is free, and the first 10 GB-month, 1M writes and 10M
reads are free each month. At most 34 backups are kept (14 + 8 + 12). A compressed dump of a
database under 500 MB is under 17 GB worst case, and in practice a few GB: **about $0 to $0.25 per
month** for now, still under $1 at a 2 GB dump. Daily runs need about 5 minutes of GitHub Actions
time, about 150 minutes a month, inside the free allowance for a public repo or a normal private one.
