#!/usr/bin/env bash
# Runs backup.sh on BACKUP_CRON (default 03:15 HKT daily). Any other command is executed directly,
# e.g. `docker compose run --rm backup restore.sh 2026-12-03T0315`.
set -euo pipefail
if [ "$#" -gt 0 ]; then exec "$@"; fi
echo "${BACKUP_CRON:-15 3 * * *} /usr/local/bin/backup.sh >> /proc/1/fd/1 2>&1" > /etc/crontabs/root
echo "[backup] scheduled: ${BACKUP_CRON:-15 3 * * *} (TZ=$TZ)"
exec crond -f -l 6
