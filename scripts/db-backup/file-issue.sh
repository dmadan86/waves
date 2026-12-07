#!/usr/bin/env bash
# Opens an issue titled $1 with body $2, or comments on the open one with that title.
# Needs GH_TOKEN and `issues: write`.
set -euo pipefail
title="$1"; body="$2"
gh label create ops --description "Operations and backups" --color 5319E7 2>/dev/null || true
existing="$(gh issue list --state open --search "\"$title\" in:title" --json number,title --jq ".[] | select(.title == \"$title\") | .number" | head -n1)"
if [ -n "$existing" ]; then gh issue comment "$existing" --body "$body"; else gh issue create --title "$title" --label ops --body "$body"; fi
