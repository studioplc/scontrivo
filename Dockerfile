# syntax=docker/dockerfile:1.7
# Impekko — one build, two runtime targets:
#   web    → Next.js standalone server
#   worker → background jobs, also used for migrations / seed / maintenance (has prisma CLI + tsx)
ARG NODE_VERSION=24-bookworm-slim

FROM node:${NODE_VERSION} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl libheif-examples && apt-get clean && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
# Placeholder values only satisfy build-time env validation; real secrets are injected at runtime.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
    BETTER_AUTH_SECRET=build-time-placeholder-not-a-secret-000000 \
    ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= \
    NODE_OPTIONS=--max-old-space-size=3072 SKIP_NEXT_TYPECHECK=1 \
    sh -c "pnpm prisma generate && pnpm typecheck && pnpm build"

# ---- web: Next.js standalone server ----
FROM node:${NODE_VERSION} AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
# libheif-examples: heif-convert decodes iPhone HEIC (HEVC) photos, which sharp's bundled libvips cannot.
RUN apt-get update && apt-get install -y --no-install-recommends libheif-examples && apt-get clean && rm -rf /var/lib/apt/lists/*
RUN groupadd -g 1001 app && useradd -u 1001 -g app -m app && mkdir -p /data/storage && chown -R app:app /data
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
COPY --from=build --chown=app:app /app/messages ./messages
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]

# ---- worker / tools: full source + node_modules ----
FROM base AS worker
ENV NODE_ENV=production
RUN groupadd -g 1001 app && useradd -u 1001 -g app -m app && mkdir -p /data/storage && chown -R app:app /data
COPY --from=build --chown=app:app /app /app
USER app
# Direct binary, not "pnpm worker": corepack would try to download pnpm at startup.
CMD ["node_modules/.bin/tsx", "--conditions=react-server", "src/worker/index.ts"]
