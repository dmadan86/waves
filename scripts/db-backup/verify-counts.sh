#!/usr/bin/env bash
# Compares a restored database's row counts with a backup manifest.json.
# Usage: verify-counts.sh --target URL manifest.json
# Tolerance: counts are taken just before the dump while the app keeps writing,
# so a table passes when it differs by at most max(10, 2%).
set -euo pipefail
[ "${1:-}" = --target ] && target="$2" && manifest="$3" || { echo "usage: $0 --target URL manifest.json" >&2; exit 2; }
bad=0
while IFS=$'\t' read -r table want; do
  schema="${table%%.*}"; name="${table#*.}"
  got="$(psql "$target" -tAc "select count(*) from \"$schema\".\"$name\"" 2>/dev/null || echo missing)"
  if [ "$got" = missing ]; then echo "FAIL $table: missing after restore"; bad=1; continue; fi
  tol=$(( want / 50 )); [ "$tol" -lt 10 ] && tol=10
  diff=$(( got > want ? got - want : want - got ))
  if [ "$diff" -gt "$tol" ]; then echo "FAIL $table: manifest $want, restored $got"; bad=1; else echo "ok   $table: manifest $want, restored $got"; fi
done < <(jq -r '.row_counts | to_entries[] | [.key, .value] | @tsv' "$manifest")
exit $bad
