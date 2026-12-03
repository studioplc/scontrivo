#!/usr/bin/env bash
# Encrypted backup of the database and the document store.
#   /backups/<stamp>/db.dump.enc         pg_dump custom format, AES-256 (PBKDF2) with BACKUP_PASSPHRASE
#   /backups/<stamp>/documents.tar.zst.enc   originals + derived files
#   /backups/<stamp>/SHA256SUMS
# Optionally copies the folder to an off-site rclone remote (RCLONE_REMOTE, e.g. "ovh-s3:smart-backups").
set -euo pipefail
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required}"
STAMP=$(date +%Y-%m-%dT%H%M)
DIR=/backups/$STAMP
mkdir -p "$DIR"
enc() { openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE; }

q() { if [ -n "$1" ]; then printf "'%s'" "${1//\'/}"; else printf NULL; fi; }
record() { # kind status size sha error — shown on Settings → System health
  psql -q -c "INSERT INTO \"BackupRecord\"(id, kind, status, location, \"sizeBytes\", sha256, \"startedAt\", \"finishedAt\", error) VALUES (gen_random_uuid(), '$1', '$2', '$DIR', ${3:-NULL}, $(q "$4"), now(), now(), $(q "$5"));" >/dev/null 2>&1 || true
}

fail() { echo "[backup] FAILED: $1"; record full failed "" "" "$1"; exit 1; }
trap 'fail "line $LINENO"' ERR

echo "[backup] $STAMP database…"
pg_dump --format=custom --no-owner --compress=6 | enc > "$DIR/db.dump.enc"

echo "[backup] $STAMP documents…"
tar -C /data/storage -cf - . | zstd -q -T0 -10 | enc > "$DIR/documents.tar.zst.enc"

(cd "$DIR" && sha256sum db.dump.enc documents.tar.zst.enc > SHA256SUMS)
SIZE=$(du -sb "$DIR" | cut -f1)
SUM=$(sha256sum "$DIR/SHA256SUMS" | cut -d' ' -f1)

if [ -n "${RCLONE_REMOTE:-}" ]; then
  echo "[backup] off-site copy → $RCLONE_REMOTE/$STAMP"
  rclone copy "$DIR" "$RCLONE_REMOTE/$STAMP" --checksum
fi

# Retention: prune local backup folders older than N days (never touches the off-site copy).
find /backups -mindepth 1 -maxdepth 1 -type d -mtime "+${BACKUP_RETENTION_DAYS:-30}" -exec rm -r -- {} +

record full success "$SIZE" "$SUM" ""
echo "[backup] done: $DIR ($SIZE bytes)"
