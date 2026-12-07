#!/usr/bin/env bash
# Installs the PostgreSQL client tools whose major version matches the server.
# Usage: install-pg-client.sh [major]   (no arg: read it from $BACKUP_DATABASE_URL)
# Adds the tools to $GITHUB_PATH when run in Actions. Debian/Ubuntu only.
set -euo pipefail
major="${1:-}"
if [ -z "$major" ]; then
  major="$(psql "$BACKUP_DATABASE_URL" -tAc 'show server_version' | cut -d. -f1)"
fi
[[ "$major" =~ ^[0-9]+$ ]] || { echo "could not work out the server major version" >&2; exit 1; }
echo "PostgreSQL server major version: $major"
sudo apt-get update -qq
sudo apt-get install -y -qq postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y >/dev/null
sudo apt-get install -y -qq "postgresql-client-$major"
if [ -n "${GITHUB_PATH:-}" ]; then echo "/usr/lib/postgresql/$major/bin" >> "$GITHUB_PATH"; fi
"/usr/lib/postgresql/$major/bin/pg_dump" --version
