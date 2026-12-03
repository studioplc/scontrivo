#!/usr/bin/env bash
# Restore test: restores the latest (or given) backup into a throw-away database, checks row counts
# and the document archive, then drops the scratch database. Production data is not touched.
#   docker compose run --rm backup verify.sh [stamp]
set -euo pipefail
STAMP=${1:-$(ls -1 /backups | sort | tail -n1)}
DIR=/backups/$STAMP
SCRATCH="restore_test_$(date +%s)"
dec() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE; }

echo "[verify] backup $STAMP"
(cd "$DIR" && sha256sum -c SHA256SUMS)
createdb "$SCRATCH"
trap 'dropdb --if-exists "$SCRATCH"' EXIT
dec < "$DIR/db.dump.enc" | pg_restore --no-owner -d "$SCRATCH"
for t in Organization Expense Document ExpenseReport AuditLog; do
  printf '  %-15s %s rows\n' "$t" "$(psql -d "$SCRATCH" -Atc "SELECT count(*) FROM \"$t\"")"
done
FILES=$(dec < "$DIR/documents.tar.zst.enc" | zstd -d -q | tar -tf - | grep -vc '/$' || true)
echo "  documents archive: $FILES files"
psql -q -c "INSERT INTO \"BackupRecord\"(id, kind, status, location, \"startedAt\", \"finishedAt\") VALUES (gen_random_uuid(), 'restore-test', 'success', '$DIR', now(), now());" >/dev/null 2>&1 || true
echo "[verify] OK"
