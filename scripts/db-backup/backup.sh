#!/usr/bin/env bash
# Encrypted production backup: pg_dump -> age -> Cloudflare R2. See docs/ops/db-backups.md.
# Env: BACKUP_DATABASE_URL, BACKUP_AGE_RECIPIENT, BACKUP_R2_ACCOUNT_ID,
#      BACKUP_R2_ACCESS_KEY_ID, BACKUP_R2_SECRET_ACCESS_KEY, BACKUP_R2_BUCKET (default waves-backups).
# Test hooks: BACKUP_S3_ENDPOINT (override R2 endpoint), BACKUP_NOW (e.g. 2026-12-07T21:30:00Z).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
: "${BACKUP_DATABASE_URL:?}" "${BACKUP_AGE_RECIPIENT:?}" "${BACKUP_R2_ACCOUNT_ID:?}" "${BACKUP_R2_ACCESS_KEY_ID:?}" "${BACKUP_R2_SECRET_ACCESS_KEY:?}"
bucket="${BACKUP_R2_BUCKET:-waves-backups}"
[[ "$BACKUP_AGE_RECIPIENT" == age1* ]] || { echo "BACKUP_AGE_RECIPIENT must be an age public key (age1...)" >&2; exit 1; }

export AWS_ACCESS_KEY_ID="$BACKUP_R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$BACKUP_R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto
# R2 rejects the newer default AWS CLI checksums.
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
endpoint="${BACKUP_S3_ENDPOINT:-https://${BACKUP_R2_ACCOUNT_ID}.r2.cloudflarestorage.com}"
s3() { aws --endpoint-url "$endpoint" s3 "$@"; }

now="${BACKUP_NOW:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"
day="${now%%T*}"; stamp="$(echo "$now" | tr -d ':-')"
dom="${day##*-}"
dow="$(date -u -d "$day" +%u 2>/dev/null || date -u -j -f %Y-%m-%d "$day" +%u)"

server_ver="$(psql "$BACKUP_DATABASE_URL" -tAc 'show server_version')"
server_major="${server_ver%%.*}"
client_major="$(pg_dump --version | sed -E 's/[^0-9]*([0-9]+).*/\1/')"
[ "$server_major" = "$client_major" ] || { echo "pg_dump $client_major does not match server $server_major" >&2; exit 1; }

# Schemas that are Supabase-managed, need superuser, or break a restore elsewhere.
# auth, storage, public and supabase_migrations ARE kept.
excludes=()
for s in graphql graphql_public pgsodium pgsodium_masks realtime supabase_functions vault _realtime pgbouncer net cron; do excludes+=(--exclude-schema="$s"); done

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
base="waves-$stamp"

pg_dump "$BACKUP_DATABASE_URL" --format=custom --no-owner --no-privileges "${excludes[@]}" --file "$work/$base.dump"
pg_dump "$BACKUP_DATABASE_URL" --schema-only --no-owner --no-privileges "${excludes[@]}" --file "$work/$base.schema.sql"

# Exact row counts: all public and business tables (none until the business schema is migrated) plus the two big Supabase ones. A table we cannot read is skipped.
counts="$(psql "$BACKUP_DATABASE_URL" -tA -v ON_ERROR_STOP=1 <<'SQL'
select coalesce(json_object_agg(t, c order by t), '{}'::json) from (
  select format('%I.%I', schemaname, tablename) as t,
         (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, tablename), false, true, '')))[1]::text::bigint as c
  from pg_tables
  where schemaname in ('public', 'business') or (schemaname, tablename) in (('auth','users'), ('storage','objects'))
) x;
SQL
)"

for f in "$base.dump" "$base.schema.sql"; do
  age -r "$BACKUP_AGE_RECIPIENT" -o "$work/$f.age" "$work/$f"
  rm -f "$work/$f" # never leave plaintext around, and never upload it
done

sha() { if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
size() { wc -c < "$1" | tr -d ' '; }
jq -n --arg created "$now" --arg ver "$server_ver" --argjson major "$server_major" \
  --arg dump "$base.dump.age" --arg dsha "$(sha "$work/$base.dump.age")" --argjson dsize "$(size "$work/$base.dump.age")" \
  --arg schema "$base.schema.sql.age" --arg ssha "$(sha "$work/$base.schema.sql.age")" --argjson ssize "$(size "$work/$base.schema.sql.age")" \
  --argjson counts "$counts" \
  '{created_at:$created, pg_version:$ver, pg_major:$major,
    files:{dump:{name:$dump,sha256:$dsha,bytes:$dsize}, schema:{name:$schema,sha256:$ssha,bytes:$ssize}},
    row_counts:$counts}' > "$work/manifest.json"

daily="db/daily/$day"
s3 cp "$work/$base.dump.age" "s3://$bucket/$daily/$base.dump.age" --only-show-errors
s3 cp "$work/$base.schema.sql.age" "s3://$bucket/$daily/$base.schema.sql.age" --only-show-errors
s3 cp "$work/manifest.json" "s3://$bucket/$daily/manifest.json" --only-show-errors
echo "uploaded $daily ($(size "$work/$base.dump.age") bytes dump)"

# Sunday (UTC) -> weekly, 1st of the month -> monthly: copied inside the bucket, not re-uploaded.
if [ "$dow" = 7 ]; then s3 cp "s3://$bucket/$daily/" "s3://$bucket/db/weekly/$day/" --recursive --only-show-errors; fi
if [ "$dom" = 01 ]; then s3 cp "s3://$bucket/$daily/" "s3://$bucket/db/monthly/$day/" --recursive --only-show-errors; fi

# Prune last: a failed listing aborts here (set -e) and deletes nothing.
s3 ls "s3://$bucket/db/" --recursive > "$work/listing.txt"
awk '{print $4}' "$work/listing.txt" | node "$here/prune.mjs" > "$work/doomed.txt"
while IFS= read -r key; do [ -n "$key" ] && s3 rm "s3://$bucket/$key" --only-show-errors; done < "$work/doomed.txt"
echo "pruned $(wc -l < "$work/doomed.txt" | tr -d ' ') old object(s)"
