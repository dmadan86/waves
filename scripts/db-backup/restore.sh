#!/usr/bin/env bash
# Restore a Waves backup into a database you choose. See docs/ops/db-backups.md.
#
#   scripts/db-backup/restore.sh --identity waves-backup.key --target "$TARGET_URL" waves-<ts>.dump.age
#
# The backup file is the .dump.age (pg_restore) or .schema.sql.age (psql) you
# downloaded from R2. The target should be an EMPTY database: a new Supabase
# project or a local Postgres. Refuses the production project unless --i-know.
# Needs: age, psql, pg_restore (same major version as the dump).
set -euo pipefail
PROD_REF="ywojpnfyxxltvihqmcni"
identity=""; target=""; i_know=0; file=""
while [ $# -gt 0 ]; do
  case "$1" in
    --identity) identity="$2"; shift 2 ;;
    --target) target="$2"; shift 2 ;;
    --i-know) i_know=1; shift ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) file="$1"; shift ;;
  esac
done
[ -n "$identity" ] && [ -n "$target" ] && [ -f "$file" ] || { echo "usage: $0 --identity KEY --target URL [--i-know] BACKUP.age" >&2; exit 2; }
if [[ "$target" == *"$PROD_REF"* && $i_know -ne 1 ]]; then
  echo "refusing: target looks like the production database ($PROD_REF). Pass --i-know if you really mean it." >&2
  exit 1
fi

plain="$(mktemp)"; trap 'rm -f "$plain"' EXIT
age -d -i "$identity" -o "$plain" "$file"

# Supabase objects mention these roles in policies; create them so the restore does not error on them.
psql "$target" -v ON_ERROR_STOP=1 -q <<'SQL'
do $$ declare r text; begin
  foreach r in array array['anon','authenticated','service_role','authenticator','supabase_auth_admin','supabase_storage_admin','supabase_admin','dashboard_user'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if;
  end loop;
end $$;
create schema if not exists extensions;
SQL

if [[ "$file" == *.schema.sql.age ]]; then
  psql "$target" -q -f "$plain"
else
  # Some errors are expected (Supabase-managed extensions/objects). Count them; check data with verify-counts.sh.
  errors=0
  pg_restore --no-owner --no-privileges --dbname "$target" "$plain" 2> "$plain.err" || errors=$?
  echo "pg_restore finished (exit $errors); $(grep -c 'error:' "$plain.err" || true) error line(s), first few:"
  grep 'error:' "$plain.err" | head -5 || true
  rm -f "$plain.err"
fi
echo "done. Next: scripts/db-backup/verify-counts.sh --target URL manifest.json"
