# Document storage

All documents go through `src/server/storage` (`StorageDriver`: `put`, `get`, `delete`, `exists`, `usage`).

- Keys are tenant-prefixed (`<orgId>/originals/<yyyy>/<mm>/<uuid>.<ext>`); originals, optimised images and thumbnails are stored under separate keys. **An original is never modified or overwritten** — both drivers refuse to write over an existing key.
- No document has a public URL. Files are streamed by `GET /api/documents/:id/file` after an organisation and permission check, with `Content-Security-Policy: default-src 'none'` and `nosniff`.
- Integrity: each document's SHA-256 is stored in the database at ingest.

## Local volume (default)

`STORAGE_DRIVER=local`, `STORAGE_LOCAL_DIR=/data/storage` (Docker volume `documents`). Backed up by the `backup` service.

## S3-compatible (OVHcloud Object Storage, MinIO…)

```env
STORAGE_DRIVER=s3
S3_ENDPOINT=https://s3.gra.io.cloud.ovh.net
S3_REGION=gra
S3_BUCKET=smart-expenses-documents
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_FORCE_PATH_STYLE=false        # true for MinIO
```

Create a **private** bucket and an S3 user restricted to it. Writes use `If-None-Match: *` so existing objects are never replaced. Enable bucket versioning / object lock if you want server-side protection against deletion.

With the S3 driver, the `backup` service still backs up the database, but the documents archive covers only the local volume: protect documents with bucket versioning and/or replication to another region, e.g. `rclone sync` from the bucket to a bucket in another region.

### Migrating local → S3

```bash
rclone copy /var/lib/docker/volumes/smart-expenses_documents/_data ovh-s3:smart-expenses-documents --checksum
# then set STORAGE_DRIVER=s3 and `docker compose up -d`
```

Keys are identical in both drivers, so no database change is needed.
