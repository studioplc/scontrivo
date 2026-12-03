# Security & data processing

## What is sent to the AI provider (Anthropic or Mistral AI)

Each organisation chooses its provider in Settings → AI: Claude (Anthropic) or Mistral (Mistral AI). When analysis runs for a document, the worker sends to the chosen provider's API:

- the document itself (image or PDF). With Mistral, images go to a Mistral vision model and PDFs are first transcribed by Mistral OCR;
- the organisation's category names and base currency (in the system prompt).

API keys only authenticate the request; they are never sent as model content. Mistral's default endpoint (`api.mistral.ai`) makes no data-location commitment; an EU regional endpoint exists and can be set by the operator (`MISTRAL_BASE_URL`). Do not describe the service as keeping data in the EU unless you configure it.

Not sent: API keys or other secrets, user passwords, other documents, database identifiers, full card numbers (the model is told to return only the last 4 digits, and only last-4 is stored).

Controls (Settings → AI): disable AI entirely, disable automatic analysis (analyse on demand only), monthly budget cap (processing stops when reached), provider and model choice, own API key per provider (or the server's). An organisation using its own key must accept the data-processing notice before the first analysis, and again after switching provider (with a server-wide key — `ANTHROPIC_API_KEY` / `MISTRAL_API_KEY` — the operator is responsible for informing users; the notice is still shown in Settings → AI). Results are cached by file SHA-256, so the same file is never sent twice. Every call is logged with tokens and estimated cost (`AIUsageLog`).

Prompt-injection: document content is treated as data. The system prompt forbids following instructions found in documents, output is forced into a strict JSON schema, and amounts are re-checked by deterministic rules (`src/server/ai/checks.ts`). AI output never triggers actions by itself.

## Secrets

- AI keys are encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`) and are never returned to the browser (only the last 4 characters are shown).
- `.env` is `chmod 600`, never committed. Rotate `BETTER_AUTH_SECRET` to invalidate all sessions.
- Audit logs redact any field whose name contains key / token / secret / password.

## Authentication & authorisation

- Better Auth: password ≥ 10 characters, TOTP 2FA with backup codes, sign-in rate limiting (10/min), 7-day sessions, secure cookies in production. `ALLOW_SIGNUP=false` makes the server invitation-only.
- Roles: Owner, Administrator, Finance Manager, Accountant, Approver, Employee, Read Only (`src/server/permissions.ts`). Every page, server action and route handler resolves the organisation from the session and checks permissions **on the server** (`requireContext` / `requirePageContext`); every query is scoped by `organizationId`. Employees only see their own expenses.

## Web protections

- HTTPS only (Caddy, HSTS). Strict CSP (no third-party scripts), `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (camera/geolocation self only).
- CSRF: server actions are origin-checked by Next.js; auth endpoints are protected by Better Auth; route handlers require the session cookie (`SameSite=Lax`).
- SQL injection: Prisma parameterised queries; the few raw SQL queries use tagged templates (parameterised).
- XSS: React escaping; no `dangerouslySetInnerHTML` with user content; the assistant's markdown renderer emits a fixed element set.
- SSRF: the server only calls fixed hosts (the chosen AI provider — Anthropic or Mistral AI — and the ECB rate provider); no user-supplied URL is fetched.
- Uploads: size limit, magic-byte sniffing (extension and declared type are not trusted), optional ClamAV scan, rate limit (120/min/user). Documents are only served through an authenticated route with `default-src 'none'`.
- Spreadsheet exports neutralise formula injection (`=`, `+`, `-`, `@` prefixes).

## Data integrity & retention

Originals are stored unmodified with their SHA-256; enhanced images are separate derived files. Deleting an expense is a soft delete; validated expenses must be reopened before editing. Backups are encrypted and restore-tested (see DEPLOY_OVH.md). This is operational record-keeping, not a certified legal archive — check your own retention obligations (Hong Kong IRD generally requires 7 years).

## Reporting a vulnerability

Contact the operator of your installation. Do not open public issues for security problems.
