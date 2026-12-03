#!/usr/bin/env bash
# Restore a backup folder created by backup.sh.
#   docker compose stop web worker
#   docker compose run --rm -v smart-expenses_documents:/restore backup restore.sh <stamp> [--documents]
#   docker compose up -d
# The database is restored with --clean (existing objects are replaced). Documents are only restored
# with --documents, into the volume mounted at /restore; existing files are never overwritten.
set -euo pipefail
STAMP=${1:?usage: restore.sh <stamp> [--documents]}
DIR=/backups/$STAMP
[ -d "$DIR" ] || { echo "No backup at $DIR"; ls /backups; exit 1; }
dec() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE; }

echo "[restore] verifying checksums…"
(cd "$DIR" && sha256sum -c SHA256SUMS)

echo "[restore] database ← $DIR/db.dump.enc"
dec < "$DIR/db.dump.enc" | pg_restore --clean --if-exists --no-owner -d "$PGDATABASE"

if [ "${2:-}" = "--documents" ]; then
  [ -d /restore ] || { echo "Mount the documents volume at /restore (see header)"; exit 1; }
  echo "[restore] documents ← $DIR/documents.tar.zst.enc"
  dec < "$DIR/documents.tar.zst.enc" | zstd -d -q | tar -C /restore --skip-old-files -xf -
fi
echo "[restore] done."
