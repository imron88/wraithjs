# WraithJS — Architecture (v2, Web/Next.js)

## 1. Stack

- **Frontend/App shell**: Next.js (App Router, TypeScript, React Server Components where sensible), Tailwind CSS, shadcn/ui for base components. Single self-hosted deployment — not deployed to Vercel/any multi-tenant host, just run on Ronak's own machine/server.
- **Backend**: Two Node processes sharing one codebase in a monorepo:
  - `apps/web` — the Next.js app itself: dashboard pages + two API surfaces (`/api/v1/*` public REST API for CI/CLI, `/api/internal/*` session-authed endpoints for the dashboard UI).
  - `apps/worker` — a long-running background process that actually executes scans (subdomain enum → crawl → detect → report). Kept separate from the web process because scans can run for minutes and must not block Next.js request handling.
- **Job queue**: a **DB-backed queue table** (`jobs`), not Redis/BullMQ — keeps self-hosting to "one database, two processes," no extra infra to run. `apps/web` inserts a row on scan start; `apps/worker` polls/locks the next pending job. Fine at single-user scale.
- **Database**: Prisma ORM. **SQLite by default** (zero-setup, matches the "free/offline" ethos); Postgres supported via the same Prisma schema if Ronak ever wants it (`DATABASE_URL` env var switch).
- **Real-time progress**: Server-Sent Events. The worker writes progress rows/events to the DB as it works; `apps/web`'s `/api/internal/scans/[id]/events` route tails new rows and streams them to the browser. No WebSocket server needed.
- **Crawling**: `undici` for static fetch; **Playwright** (Chromium) for JS-rendered/deep crawl, gated to Deep Scan mode, and reused for PDF generation (`page.pdf()`) so there's only one headless-browser dependency in the whole system.
- **Secret detection**: same rule-pack + entropy engine as v1 (regex categories in `packages/rules/*.yaml` + Shannon-entropy scanner with variable-name-context heuristic), ported into `apps/worker`.
- **AI provider layer**: `packages/shared/ai/` defines one interface (`generateTriage(findings): Promise<Analysis>`) with adapters for Ollama (local, default), OpenAI, Anthropic, Gemini, Grok, and OpenRouter. Provider + API key chosen per-user in Settings; keys encrypted at rest (`AES-256-GCM`, app-level encryption key from env, never logged).
- **PDF reports**: build the existing HTML report template, render it in headless Chromium via Playwright, `page.pdf()` to a file, serve via a signed short-lived download link.
- **Webhooks**: `apps/worker` (or a small dispatcher in `apps/web`) POSTs a JSON payload to the configured URL on `scan.completed`/`scan.failed`, signs the body with HMAC-SHA256 using a per-webhook secret (shown once at creation), sets `X-WraithJS-Signature`; retries with exponential backoff on non-2xx, logs delivery attempts.
- **Slack alerts**: reuse the webhook dispatcher, pointed at a Slack Incoming Webhook URL, with a Slack-formatted payload builder.
- **REST API auth**: scoped API keys (hash stored, plaintext shown once), simple in-DB token-bucket rate limiter (default 60/min, 1,000/day per key — see rules.md, this is QoS not monetization).
- **Dashboard auth**: single admin account, password hashed with `argon2`, session cookie (e.g. `iron-session` or NextAuth Credentials provider) — see rules.md for why this exists even though there's only one user.

## 2. High-level data flow (one scan)

```
Dashboard "New Scan" form / REST API call
        │
        ▼
apps/web: validate input, create `scans` row (status=queued),
          create `jobs` row referencing it
        │
        ▼
apps/worker: poll loop picks up job, marks scan status=running
        │
        ▼
[1] Subdomain Enumerator → passive sources + CT logs + passive DNS
        │  (writes progress events: "found N candidate subdomains")
        ▼
[2] Live-Host Filter → DNS-resolve + reachability check, drop dead hosts
        │
        ▼
[3] Crawler → static fetch (all modes) + Playwright render (Deep mode)
        │      → extract <script> srcs, follow dynamic imports
        │      (custom ports / IPv6 handled at this layer's fetch targets)
        ▼
[4] Asset Fetcher → download JS + sibling .map files, hash for dedupe
        │
        ▼
[5] Secret Detector → rule-pack + entropy scan
        ├─[5a] Source-Map Resolver → original file/line when available
        ├─[5b] WAF Fingerprinter → identify WAF/CDN, adapt request pacing
        │        for the remaining crawl (informational field on the scan,
        │        not a separate blocking step)
        ▼
[6] Endpoint Extractor → hidden/unlinked path + URL literal extraction
        ▼
[7] Persist findings to DB, mark scan status=completed (or failed),
        write final progress event
        ▼
[8] Post-scan fan-out (parallel, best-effort, non-blocking):
        ├─ Webhook dispatcher → HMAC-signed scan.completed/scan.failed
        ├─ Slack alert (if configured and monitoring finds new items)
        ├─ (on request) AI triage → per-finding impact/remediation
        └─ (on request) PDF report render
```

Attack Surface Monitoring is the same pipeline, invoked on a schedule (`node-cron` inside `apps/worker`) against a saved target, with step 7 additionally diffing against the previous completed scan for that target before deciding what's "new."

## 3. Directory layout

```
wraithjs/
├── apps/
│   ├── web/
│   │   ├── app/
│   │   │   ├── (dashboard)/
│   │   │   │   ├── page.tsx                     # Overview
│   │   │   │   ├── scans/new/page.tsx            # Smart Target Scan form (single/bulk/file/URL-list)
│   │   │   │   ├── scans/[scanId]/page.tsx       # Real-Time Scan Progress + live findings feed
│   │   │   │   ├── history/page.tsx              # Scan History Center
│   │   │   │   ├── findings/page.tsx             # False-Positive Manager
│   │   │   │   ├── monitoring/page.tsx           # Attack Surface Monitoring
│   │   │   │   ├── reports/[scanId]/page.tsx     # Report viewer + PDF export
│   │   │   │   └── settings/
│   │   │   │       ├── api-keys/page.tsx
│   │   │   │       ├── webhooks/page.tsx
│   │   │   │       ├── ai-providers/page.tsx
│   │   │   │       └── integrations/page.tsx     # Slack
│   │   │   ├── api/
│   │   │   │   ├── v1/                           # public REST API (API-key auth, rate-limited)
│   │   │   │   │   ├── scans/route.ts
│   │   │   │   │   ├── scans/[id]/route.ts
│   │   │   │   │   ├── findings/route.ts
│   │   │   │   │   └── dependency-confusion/route.ts
│   │   │   │   ├── internal/                     # session-auth only, used by the dashboard
│   │   │   │   │   ├── scans/route.ts
│   │   │   │   │   ├── scans/[id]/events/route.ts    # SSE
│   │   │   │   │   ├── findings/[id]/route.ts        # ignore/restore
│   │   │   │   │   ├── reports/[scanId]/pdf/route.ts
│   │   │   │   │   └── webhooks/route.ts
│   │   │   │   └── auth/route.ts
│   │   │   └── layout.tsx
│   │   └── components/                            # dashboard UI components (see design.md)
│   └── worker/
│       └── src/
│           ├── queue/            # DB-backed job poll/lock/complete
│           ├── enumerator/
│           ├── crawler/
│           ├── detector/
│           ├── sourcemap/
│           ├── endpoints/
│           ├── waf/
│           ├── ai/               # provider adapters
│           ├── monitoring/       # cron scheduler + diff engine
│           ├── webhooks/         # HMAC signer + delivery + retry
│           └── report/
│               ├── html/
│               └── pdf.ts
├── packages/
│   ├── db/                       # Prisma schema + generated client
│   ├── shared/                   # shared types, config schema, AI interface
│   └── rules/                    # secret regex rule pack (YAML, user-editable)
├── cli/                          # thin CLI wrapper calling /api/v1
├── docker-compose.yml            # web + worker + db, single-command self-host
├── wraithjs.config.yaml
└── README.md
```

## 4. Prisma schema (core tables, illustrative)

```
User            (single row in practice) id, email, passwordHash
Target          id, value, kind(domain|file|url-list), ports, ipv6Enabled
Scan            id, targetId, mode(domain|deep|smart), status, startedAt, finishedAt
ScanEvent       id, scanId, ts, message      -- feeds the SSE progress stream
Host            id, scanId, hostname, alive, ip, wafFingerprint
Asset           id, hostId, url, contentHash, hasSourceMap
Finding         id, scanId, assetId, category, severity, confidence,
                 redactedValue, fileLine, status(active|ignored), ignoreReason
ApiKey          id, name, hashedKey, rateLimit, createdAt, revokedAt
Webhook         id, url, hashedSecret, events[], lastDeliveryStatus
Job             id, type, payload, status, lockedAt   -- the DB-backed queue
```

## 5. Key design decisions

- **Worker is separate from web, DB-queue not Redis**: keeps self-hosting to one `docker compose up`, no Redis to run/secure, still gets async long-running scans without blocking the Next.js process. Fine at single-user scale; swappable for BullMQ later if concurrency ever matters.
- **SSE over WebSockets**: one-directional (server→browser) progress stream is all that's needed; SSE is simpler to implement/self-host behind a plain reverse proxy than WebSockets.
- **Playwright reused for both Deep Scan and PDF export**: avoids a second headless-browser dependency (e.g. Puppeteer) just for reporting.
- **AI is provider-pluggable, never load-bearing**: every AI-labeled feature (AI Security Intelligence, AI-Powered Report Analysis, Ghost AI Mode) is a secondary enrichment pass over findings the deterministic engine already produced; the app must be fully usable (scan, detect, report, PDF, webhooks, API) with zero AI provider configured.
- **Dashboard behind real auth, even for one user**: this is a normal reachable HTTP service (not a CLI that only ever touches localhost), so it gets the same baseline auth a single-user admin panel would (see rules.md).
- **Rate limiting is real, not cosmetic**: even self-hosted, a simple token-bucket limiter on `/api/v1` protects the target from an accidental runaway CI loop as much as it protects the app.
