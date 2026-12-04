# Deploying on an OVHcloud VPS

Target: one VPS (e.g. VPS-2: 4 vCPU / 8 GB / 160 GB NVMe, Ubuntu 24.04) running the whole stack with Docker Compose. Caddy terminates TLS with automatically renewed certificates.

```
Internet ─► Caddy :443 ─► web (Next.js) ─┬─► Postgres (volume pgdata)
                                         ├─► Redis (AOF, volume redisdata)
                        worker (BullMQ) ─┘   documents volume (originals + derived)
                        backup (cron) ─► /opt/smart-expenses/backups ─► optional off-site (rclone → Object Storage)
```

## 1. Prepare the server

```bash
ssh ubuntu@<vps-ip>
sudo apt update && sudo apt -y upgrade
sudo apt -y install ca-certificates curl git ufw unattended-upgrades
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw allow 443/udp && sudo ufw enable
```

Harden SSH (keys only): set `PasswordAuthentication no` in `/etc/ssh/sshd_config`, then `sudo systemctl reload ssh`.

In your DNS zone (OVH Manager → Domains → DNS zone) create `A` (and `AAAA`) records for your domain pointing at the VPS.

## 2. Install

```bash
sudo mkdir -p /opt/smart-expenses && sudo chown $USER /opt/smart-expenses
git clone <your-repo-url> /opt/smart-expenses && cd /opt/smart-expenses
cp .env.example .env && chmod 600 .env
```

Edit `.env`: set `DOMAIN`, `ACME_EMAIL`, `APP_URL` and `BETTER_AUTH_URL` (`https://<domain>`), and generate each secret with `openssl rand -base64 32`: `BETTER_AUTH_SECRET`, `ENCRYPTION_KEY`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `BACKUP_PASSPHRASE`. **Copy `ENCRYPTION_KEY` and `BACKUP_PASSPHRASE` to a password manager** — backups cannot be decrypted without the passphrase.

```bash
docker compose up -d --build
docker compose ps                      # all services healthy; "migrate" exited 0
docker compose logs -f web worker
```

Open `https://<domain>/signup`, create the owner account and organisation, then set `ALLOW_SIGNUP=false` in `.env` and `docker compose up -d` (others join via invitations from Settings → Users).

Never run `pnpm db:seed:demo` on a production server (the script refuses `NODE_ENV=production`).

### Optional

- **Antivirus:** `CLAMAV_HOST=clamav` in `.env`, then `docker compose --profile antivirus up -d` (needs ~1.5 GB RAM).
- **Object Storage for documents:** see [STORAGE.md](STORAGE.md).
- **Off-site backups:** copy `docker/backup/rclone/rclone.conf.example` to `rclone.conf`, fill in an OVH Object Storage S3 user (bucket in another region), set `RCLONE_REMOTE=ovh-s3:<bucket>`.

### VPS déjà en production (cohabitation avec une autre application)

When the VPS already serves another site, keep its reverse proxy in charge of ports 80/443 and run DolceBazar beside it, fully isolated: its own containers, its own Postgres and Redis (the existing app's database is never touched), its own Docker networks and volumes, prefixed `smart-expenses_`.

Before installing, check the headroom (the stack needs about 1.5 GB RAM and a few GB of disk, plus document storage):

```bash
free -h && df -h / && docker ps --format '{{.Names}}\t{{.Ports}}' && sudo ss -ltnp | grep -E ':(80|443|3100) '
```

Install as in step 2, then start with the shared-host variant (no Caddy, web bound to `127.0.0.1:3100`; change `WEB_PORT` in `.env` if 3100 is taken):

```bash
docker compose -f docker-compose.yml -f docker-compose.shared.yml up -d --build
```

DNS: an `A` record `depenses` → the VPS IP. Then add a virtual host to the existing proxy. Nginx example (`/etc/nginx/sites-available/depenses.studioplc.fr`):

```nginx
server {
    server_name depenses.studioplc.fr;
    client_max_body_size 35m;
    location / {
        proxy_pass http://127.0.0.1:3100;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
    listen 80;
}
```

```bash
sudo ln -s /etc/nginx/sites-available/depenses.studioplc.fr /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx          # nginx -t first: a typo must not take the other site down
sudo certbot --nginx -d depenses.studioplc.fr          # HTTPS + automatic renewal
```

For updates, use the same two `-f` files in every `docker compose` command.

## 3. Update

```bash
cd /opt/smart-expenses
docker compose run --rm backup backup.sh     # safety backup first
git pull
docker compose up -d --build                 # migrations run automatically before web/worker start
docker image prune -f
```

Migrations are forward-only (`prisma migrate deploy`). If a migration fails, `web` and `worker` do not start; read `docker compose logs migrate`.

### Rollback

```bash
git checkout <previous-tag>
docker compose up -d --build
```

If the failed release had already applied a migration that the old version cannot handle, restore the safety backup (below).

## 4. Backups

The `backup` service runs `backup.sh` daily at 03:15 HKT (`BACKUP_CRON`):

- `db.dump.enc` — `pg_dump` (custom format) encrypted with AES-256 / PBKDF2 using `BACKUP_PASSPHRASE`
- `documents.tar.zst.enc` — the full document store (originals and derived files)
- `SHA256SUMS` — integrity checksums
- local retention `BACKUP_RETENTION_DAYS` (default 30); off-site copies are never pruned by the app

Each run is recorded and shown in **Settings → System health**. Manual run: `docker compose run --rm backup backup.sh`.

### Restore test (do this monthly)

```bash
docker compose run --rm backup verify.sh            # latest backup, or: verify.sh 2026-12-03T0315
```

Restores into a scratch database, prints row counts and the number of archived files, then drops it. Production data is not touched.

## 5. Restore

```bash
docker compose stop web worker
docker compose run --rm -v smart-expenses_documents:/restore backup restore.sh <stamp> --documents
docker compose up -d
```

`restore.sh` checks the checksums, restores the database (`pg_restore --clean`) and, with `--documents`, extracts documents without overwriting existing files. For a full disaster recovery on a new VPS: install (step 2) with the **same** `ENCRYPTION_KEY` and `BACKUP_PASSPHRASE`, copy the backup folder into `./backups` (or `rclone copy` it back), then restore.

## 6. Operations

| Task | Command |
|---|---|
| Status / health | `docker compose ps` · `curl -s https://<domain>/api/health` |
| Logs | `docker compose logs -f --tail=200 web worker` |
| Restart | `docker compose restart web worker` |
| DB shell | `docker compose exec postgres psql -U smart smart_expenses` |
| Disk usage | `docker system df` · Settings → Storage |

Certificates renew automatically (Caddy). Keep `unattended-upgrades` on for OS security patches, and update base images with `docker compose pull && docker compose up -d --build` monthly.

## Dev / prod environments

- **Development:** `docker-compose.dev.yml` (Postgres on 5433, Redis on 6380) + `pnpm dev` / `pnpm worker:dev`.
- **Staging (recommended):** a second VPS or a second compose project (`docker compose -p smart-staging --env-file .env.staging up -d`) on a `staging.` subdomain, with its own database and secrets. Demo data may be seeded there.
- **Production:** this guide.
