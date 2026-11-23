#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Import an election from the PHP version into the new Docker stack.
#
# The five election tables are identical in both versions, so this is a
# straight copy: no rows are rewritten, officer passwords keep working, and
# every printed voter card stays valid.
#
#   1. On the old machine (XAMPP: run from C:\xampp\mysql\bin):
#        mysqldump -u root --single-transaction --default-character-set=utf8mb4 \
#          online_election admin voters candidates ballots settings > legacy.sql
#      and copy the old  uploads/  folder (candidate photos).
#
#   2. Here, with the stack running (docker compose up -d):
#        ./database/migrations/import-legacy.sh legacy.sql path/to/old/uploads
#
# It refuses to overwrite a database that already has an officer or voters,
# unless you run it with FORCE=1.
#
# Without Docker (e.g. a local MySQL), set NO_DOCKER=1 plus DB_HOST, DB_USER,
# DB_PASS, DB_NAME and UPLOAD_DIR.
# ---------------------------------------------------------------------------
set -euo pipefail

DUMP="${1:-}"
PHOTOS="${2:-}"
if [[ -z "$DUMP" || ! -f "$DUMP" ]]; then
  echo "Usage: $0 legacy.sql [old-uploads-folder]" >&2
  exit 2
fi

if [[ "${NO_DOCKER:-0}" == "1" ]]; then
  sql() { MYSQL_PWD="$DB_PASS" mysql -h "${DB_HOST:-127.0.0.1}" -u "$DB_USER" --default-character-set=utf8mb4 -N -B "$DB_NAME" "$@"; }
else
  sql() { docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysql -u"$MYSQL_USER" --default-character-set=utf8mb4 -N -B "$MYSQL_DATABASE"' "$@"; }
fi

count() { sql -e "SELECT COUNT(*) FROM $1" 2>/dev/null || echo 0; }

echo "── checking the target database"
existing=$(( $(count admin) + $(count voters) ))
if [[ "$existing" -gt 0 && "${FORCE:-0}" != "1" ]]; then
  echo "The target already holds an officer or voters. Re-run with FORCE=1 to replace them." >&2
  exit 1
fi

echo "── importing $DUMP"
sql < "$DUMP"

echo "── checking the import"
voters=$(count voters); cands=$(count candidates); admins=$(count admin)
ballots=$(count ballots); marks=$(sql -e "SELECT IFNULL(SUM(votes),0) FROM candidates")
missing=$(sql -e "SELECT COUNT(*) FROM voters WHERE qr_token IS NULL OR qr_token = ''")
echo "   officers: $admins   voters: $voters   candidates: $cands   ballots: $ballots"
if [[ "$ballots" != "$marks" ]]; then
  echo "WARNING: ballots ($ballots) and candidate totals ($marks) disagree — the old count was already inconsistent." >&2
fi
if [[ "$missing" != "0" ]]; then
  echo "   $missing voter(s) have no access code (very old database): run /setup once to issue them." >&2
fi

if [[ -n "$PHOTOS" ]]; then
  echo "── copying candidate photos from $PHOTOS"
  shopt -s nullglob
  files=("$PHOTOS"/cand_*.jpg "$PHOTOS"/cand_*.png "$PHOTOS"/cand_*.webp)
  if [[ ${#files[@]} -eq 0 ]]; then
    echo "   no cand_* photos found there"
  elif [[ "${NO_DOCKER:-0}" == "1" ]]; then
    cp "${files[@]}" "$UPLOAD_DIR"/
  else
    for f in "${files[@]}"; do docker compose cp "$f" backend:/app/uploads/ >/dev/null; done
    docker compose exec -T -u root backend chown -R node:node /app/uploads
  fi
  echo "   copied ${#files[@]} photo(s)"
  referenced=$(sql -e "SELECT COUNT(*) FROM candidates WHERE photo IS NOT NULL")
  echo "   candidates with a photo on record: $referenced"
fi

if [[ "${NO_DOCKER:-0}" != "1" ]]; then
  docker compose restart backend >/dev/null
fi
echo "── done. Sign in with the officer account from the old system."
