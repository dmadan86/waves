#!/usr/bin/env bash
# Local end-to-end check of backup.sh + restore.sh + verify-counts.sh.
# Needs a local Postgres (default: the test cluster on :54330, postgres/postgres), age, jq.
# Fakes R2 with a directory (a stub `aws` on PATH), so nothing leaves the machine.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
admin="${TEST_ADMIN_URL:-postgresql://postgres:postgres@localhost:54330/postgres}"
src="${admin%/*}/bkp_src"; dst="${admin%/*}/bkp_dst"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

psql "$admin" -q -c "drop database if exists bkp_src" -c "create database bkp_src" -c "drop database if exists bkp_dst" -c "create database bkp_dst"
psql "$src" -q -c "create table public.expenses(id serial primary key, amt int); insert into expenses(amt) select generate_series(1,50);
  create schema auth; create table auth.users(id int); insert into auth.users select generate_series(1,3);
  create policy p on public.expenses for all to public using (true);"

# Stub aws: `aws --endpoint-url X s3 <cp|ls|rm> ...` mapped onto $FAKE_R2/<bucket>/<key>.
mkdir "$tmp/bin" "$tmp/r2"
cat > "$tmp/bin/aws" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
shift 3; cmd="$1"; shift
args=(); for a in "$@"; do case "$a" in --only-show-errors|--recursive) ;; *) args+=("$a") ;; esac; done
p() { echo "$FAKE_R2/${1#s3://}"; }
case "$cmd" in
  cp) if [[ "${args[0]}" == s3://* && "${args[0]}" == */ ]]; then mkdir -p "$(p "${args[1]}")"; cp -R "$(p "${args[0]}")." "$(p "${args[1]}")";
      else mkdir -p "$(dirname "$(p "${args[1]}")")"; cp "${args[0]}" "$(p "${args[1]}")"; fi ;;
  ls) (cd "$FAKE_R2/$(echo "${args[0]#s3://}" | cut -d/ -f1)" && find db -type f | sed 's/^/2026-01-01 00:00:00 1 /') ;;
  rm) rm -f "$(p "${args[0]}")"; rmdir "$(dirname "$(p "${args[0]}")")" 2>/dev/null || true ;;
esac
EOF
chmod +x "$tmp/bin/aws"
export FAKE_R2="$tmp/r2" PATH="$tmp/bin:$PATH"

age-keygen -o "$tmp/key" 2>/dev/null
export BACKUP_AGE_RECIPIENT="$(age-keygen -y "$tmp/key")"
export BACKUP_DATABASE_URL="$src" BACKUP_R2_ACCOUNT_ID=x BACKUP_R2_ACCESS_KEY_ID=x BACKUP_R2_SECRET_ACCESS_KEY=x BACKUP_R2_BUCKET=b

# 20 daily runs (Sundays and the 1st trigger weekly/monthly copies), then check pruning.
for i in $(seq 1 20); do
  # Waves Business arrives later: every run before it must pass too.
  [ "$i" = 20 ] && psql "$src" -q -c "create schema business; create table business.groups(id int); insert into business.groups select generate_series(1,30);"
  BACKUP_NOW="$(date -u -j -v+"$i"d -f %Y-%m-%d 2026-10-25 +%Y-%m-%dT21:30:00Z 2>/dev/null || date -u -d "2026-10-25 +$i day" +%Y-%m-%dT21:30:00Z)" "$here/backup.sh" >/dev/null
done
r2="$FAKE_R2/b/db"
[ "$(ls "$r2/daily" | wc -l | tr -d " ")" = 14 ] || { echo "FAIL: expected 14 daily dates, got: $(ls "$r2/daily" | tr "\n" " ")"; exit 1; }
[ -d "$r2/weekly" ] && [ -d "$r2/monthly" ] || { echo "FAIL: weekly/monthly copies missing"; exit 1; }
if find "$FAKE_R2" -type f | grep -vE '\.age$|manifest\.json$'; then echo "FAIL: plaintext in bucket"; exit 1; fi

latest="$(ls "$r2/daily" | tail -1)"
manifest="$r2/daily/$latest/manifest.json"
jq -e '.row_counts["public.expenses"] == 50 and .row_counts["auth.users"] == 3 and .row_counts["business.groups"] == 30' "$manifest" >/dev/null
previous="$(ls "$r2/daily" | tail -2 | head -1)"
jq -e '.row_counts["public.expenses"] == 50 and (.row_counts | has("business.groups") | not)' "$r2/daily/$previous/manifest.json" >/dev/null
dump="$r2/daily/$latest/$(jq -r .files.dump.name "$manifest")"
[ "$(shasum -a 256 "$dump" | cut -d' ' -f1)" = "$(jq -r .files.dump.sha256 "$manifest")" ]

# Wrong key must fail; production URL must be refused.
age-keygen -o "$tmp/other" 2>/dev/null
! "$here/restore.sh" --identity "$tmp/other" --target "$dst" "$dump" >/dev/null 2>&1
out="$("$here/restore.sh" --identity "$tmp/key" --target "postgresql://x@db.ywojpnfyxxltvihqmcni.supabase.co/postgres" "$dump" 2>&1 || true)"
grep -q refusing <<<"$out"
"$here/restore.sh" --identity "$tmp/key" --target "$dst" "$dump"
"$here/verify-counts.sh" --target "$dst" "$manifest"
echo "ALL OK"
