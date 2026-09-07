# WraithJS — Project Memory

This file is the cross-session continuity log for whichever AI agent (or Ronak) is working on WraithJS. Read this first, every session, before touching code. Append a new dated entry at the bottom after any meaningful work — don't rewrite history above.

## Origin / reference analysis (2026-09-04)

WraithJS is Ronak's free, offline, personal-use reproduction of the core capability behind **TrinetLayer's "GhostJS"** scanner (a paid SaaS at trinetlayer.com / app.trinetlayer.com), analyzed from their public marketing pages:

- GhostJS's pitch: scans live JS, subdomains, and source maps for exposed API keys/tokens/credentials, with "AI analysis and continuous monitoring."
- Advertises 3 scan modes (Domain / Deep / Smart Target), 10 subdomain-enumeration sources, ~152 secret detection patterns across 8+ categories, "AI-enhanced, low false positives."
- Sample output shown on their site: subdomain count → JS bundle crawl count → per-finding lines like `AWS Access Key app.4f2c.js:1182`, `Stripe Secret Key vendor.bundle.js:88`, `Hidden endpoint /internal/v2/admin`.
- They also sell a separate "Secrets Validator" product (tests whether a found key is still live) — explicitly **out of scope** for WraithJS v1 (see rules.md #2, phases.md Phase 8 note).
- This analysis is the *feature inspiration* only — no TrinetLayer code, assets, or copy were copied; no TrinetLayer infrastructure is ever a scan target (rules.md #3).

## Current state

- Status: **Phase 2 completed** — Real-time progress + New Scan UI complete (interactive `/scans/new` form, SSE `/api/internal/scans/[id]/events` stream, live `/scans/[scanId]` detail page with real-time stat cards, step visualizer, findings feed, collapsible `TerminalDrawer` with auto-scroll and copy, and scan cancellation endpoint). All Phase 2 DoD checks passing.
- Next action: start Phase 3 (Findings UI + False-Positive Manager) per phases.md.

## Standing decisions (don't relitigate without a reason)

- Language/runtime: Node.js + TypeScript (source-map/JS-parsing ecosystem fit).
- Storage: SQLite (`better-sqlite3`), enables cheap `--watch` diffing.
- AI triage is local-only via Ollama on `localhost:11434`, optional, never load-bearing.
- No paid APIs anywhere in the default path (rules.md #6).
- Redact findings by default; `--reveal` opts in to full display (rules.md #4).

## Session log

- **2026-09-04** — Initial doc suite generated (prd.md, architecture.md, rules.md, phases.md, memory.md) after analyzing trinetlayer.com/GhostJS's public feature set. No code written yet.

<!-- Append new entries below this line, most recent last. Format:
- **YYYY-MM-DD** — what was built/decided, what's deferred, what to pick up next.
-->

## Pivot — 2026-09-04 (same session, later)

WraithJS pivoted from a CLI-only tool to a **full web app on Next.js**, matching the *complete* GhostJS feature list Ronak provided (false-positive manager, PDF reports, attack surface monitoring, scan history, real-time progress via SSE, HMAC-signed webhooks, scoped REST API, multi-provider AI triage, WAF fingerprinting, custom ports, IPv6, file/URL-list scanning, bulk targets, deep scan, Ghost AI mode) — still free, still no plan tiers/billing, still self-hosted for personal authorized-target use only.

- `prd.md`, `architecture.md`, `rules.md`, `phases.md` rewritten for the web/Next.js scope. New `design.md` added (dashboard UI/UX system — not written before).
- Architecture: monorepo — `apps/web` (Next.js dashboard + REST API) + `apps/worker` (background scan engine) + `packages/db` (Prisma/SQLite) + `packages/shared` + `packages/rules`, DB-backed job queue (no Redis), SSE for live progress, Playwright reused for both Deep Scan crawling and PDF generation.
- "WAF Bypass Intelligence" scoped deliberately narrow: fingerprinting + polite request pacing only, explicitly not real evasion/bypass techniques — see rules.md #2.
- v1 CLI-only docs are superseded; the CLI now survives only as a thin client over `/api/v1` (Phase 10).
- Status: **Phase 0 completed** — monorepo scaffolded, Prisma SQLite configured, single-admin Argon2id auth enforced, Next.js dashboard shell and empty Overview state live, worker heartbeat running, all Phase 0 DoD checks passing.
- Next action: Phase 1 (Scan engine core port).

## Phase 0 Completion — 2026-09-07

- **Built**:
  - Monorepo workspace configuration via npm workspaces (`apps/web`, `apps/worker`, `packages/db`, `packages/shared`, `packages/rules`, `cli`).
  - `packages/db`: Prisma schema modeling `User`, `Target`, `Scan`, `ScanEvent`, `Host`, `Asset`, `Finding`, `ApiKey`, `Webhook`, `Job`, and `Setting` backed by SQLite. Admin user seed script with Argon2id hashing.
  - `packages/shared`: Core library with Argon2id password hashing/verification, Web Crypto HMAC-SHA256 session token management (edge-compatible for middleware), AES-256-GCM encryption/decryption (`APP_ENCRYPTION_KEY`), Rule 4 compliant secret redaction (`redactSecret`), YAML config loader for `wraithjs.config.yaml`, and 7 automated unit tests.
  - `packages/rules`: Rule pack loader supporting PCRE `(?i)` flag adaptation with starter rules for cloud keys and SaaS tokens.
  - `apps/web`: Next.js 15 App Router app with dark security-tool UI adhering to `design.md`. Persistent Sidebar, Header with real-time DB & worker health indicator, `/login` page, session auth `middleware.ts` gating all `/` and `/api/*` routes, `/` Overview page with fresh-install state, placeholder pages for all routes, and shared UI components (`SeverityBadge`, `StatusPill`, `RedactedValue`).
  - `apps/worker`: Background engine skeleton with DB-backed `Job` table polling loop and `worker_heartbeat` writer in the `Setting` table.
  - `docker-compose.yml`: Unified configuration for `web` (port 3000) and `worker` sharing `/data/wraithjs.db`.
  - `test-phase0-dod.mjs`: Automated E2E verification test suite verifying all 6 Definition of Done assertions.
- **Decisions / Trade-offs**:
  - Used `@node-rs/argon2` with prebuilt N-API Rust binaries to guarantee reliable native execution across Windows and Linux without C++ toolchain dependencies.
  - Used standard Web Crypto API for session signing/verification in `packages/shared` and Next.js `middleware.ts` to ensure compatibility across edge and Node runtimes.
  - Adapted PCRE inline flags (`(?i)`) in `packages/rules` dynamically for JS RegExp compilation.
- **Deferred**: Core scan engine pipeline implementation (enumeration, crawler, secret scanner, source-map resolution) scheduled for Phase 1.
- **Next**: Start Phase 1 (Scan engine core).

## Phase 1 Completion — 2026-09-07

- **Built**:
  - `apps/worker/src/enumerator/sources/index.ts`: 10-source passive subdomain discovery (`crt.sh`, `HackerTarget`, `AlienVault`, `Anubis`, `ThreatMiner`, `Sublist3r`, `RapidDNS`, `urlscan.io`, `CertSpotter`, `Archive.org`) with parallel execution via `Promise.allSettled`, 5-second per-source timeouts, local/private IP bypass, and target self-inclusion.
  - `apps/worker/src/enumerator/liveFilter.ts`: Multi-port DNS (IPv4 A and IPv6 AAAA) and HTTP/HTTPS probe with HEAD/GET fallbacks, host alive determination, and configurable caps.
  - `apps/worker/src/waf/wafFingerprint.ts`: Passive header inspection detecting Cloudflare, AWS CloudFront/WAF, Akamai, Imperva, Fastly, Sucuri, and F5 BIG-IP, paired with polite adaptive request pacing (100ms baseline, 250ms on WAF detection).
  - `apps/worker/src/crawler/staticCrawler.ts`: Static JavaScript crawler discovering `<script src>`, preload links, inline scripts, dynamic chunks (`import()` and `chunk.js`), source-map directive headers (`//# sourceMappingURL=`), and sibling `.map` probing with content-type verification.
  - `apps/worker/src/sourcemap/vlq.ts` & `resolver.ts`: Zero-dependency Base64 Variable-Length Quantity (VLQ) decoder for Source Map v3 mappings with delta-state tracking and reverse lookup mapping minified bundle locations to original source files and lines.
  - `apps/worker/src/detector/entropy.ts`: Shannon entropy scanner detecting high-entropy tokens with sensitive variable context keywords (`key`, `secret`, `token`, `password`, `auth`, `api`, `bearer`).
  - `apps/worker/src/detector/falsePositive.ts`: Multi-stage false-positive filter eliminating known vendor placeholders, mock tokens (`AKIAIOSFODNN7EXAMPLE`), low-variety character runs, SVG paths, data URIs, and Webpack runtime boilerplate.
  - `apps/worker/src/detector/secretDetector.ts`: Multi-engine secret detector evaluating YAML rule packs from `@wraithjs/rules` and Shannon entropy, resolving locations to original TypeScript/JavaScript source files, and redacting values by default via `@wraithjs/shared`.
  - `apps/worker/src/endpoints/extractor.ts`: Hidden API route and cloud storage extractor detecting internal routes (`/internal/`, `/admin/`), GraphQL endpoints, S3/Azure/GCS buckets, and client HTTP call targets.
  - `apps/worker/src/pipeline.ts`: Full pipeline orchestrator managing DB persistence for `Host`, `Asset`, `Finding`, and `ScanEvent` logs, updating `Scan` metrics upon completion.
  - `apps/worker/src/queue/jobRunner.ts`: Atomic DB-backed queue worker claiming and processing jobs from the `Job` table.
  - `test-fixtures/server.mjs`: Local HTTP fixture server serving both a dirty target (planted AWS, Stripe, Google keys, hidden endpoint, and multi-line Source Map v3) and a clean target (standard minified Webpack boilerplate and dummy placeholders).
  - `test-phase1-dod.mjs`: Automated Definition of Done verification test triggering scans via direct DB inserts against dirty and clean fixtures.
- **Verification Results**:
  - Dirty fixture scan: 100% of planted secrets and endpoints detected (Stripe Secret Key, AWS Access Key, Google Cloud API Key, `/internal/v2/admin/keys`), default redaction verified for all secrets, and source-map resolution successfully mapped locations to `src/services/billing.ts:1` and `src/admin/auth.ts:1`.
  - Clean fixture scan: Exactly 0 false positive secret findings.
  - Both worker and web applications compile and build with zero TypeScript errors.
- **Next**: Phase 2 (Real-time scan UX — scan launch UI, Server-Sent Events stream, live terminal log drawer, scan detail page, and cancel scan button).

## Phase 2 Completion — 2026-09-07

- **Built**:
  - `apps/worker/src/pipeline.ts`: Added `ScanCancelledError` and injected `assertNotCancelled` checks at each pipeline stage (pre-enumeration, pre-filtering, live hosts loop, asset crawling/scanning loop, and pre-completion) to abort cleanly without database corruption.
  - `apps/worker/src/queue/jobRunner.ts`: Added cancellation handling so that pre-cancelled or in-flight cancelled scans immediately transition `Job.status = "cancelled"` without marking the scan or job as failed.
  - `apps/web/app/api/internal/scans/route.ts`: Scan creation and listing API (`POST` creates/links `Target`, creates `Scan` [status: `queued`], logs initial `ScanEvent`, and creates `Job` [status: `pending`]).
  - `apps/web/app/api/internal/scans/[id]/route.ts`: Scan details API returning scan record, target, metrics, hosts, and discovered findings.
  - `apps/web/app/api/internal/scans/[id]/events/route.ts`: High-performance Server-Sent Events (SSE) route streaming `ScanEvent` rows (`event: scan_event`), live metric counters (`event: scan_status`), and completion state (`event: terminal`) via standard `ReadableStream`.
  - `apps/web/app/api/internal/scans/[id]/cancel/route.ts`: Cancellation endpoint setting `Scan.status = "cancelled"`, updating pending/processing jobs to `cancelled`, and logging a user cancellation `ScanEvent`.
  - `apps/web/app/api/scans/...`: Absolute `@/app/api/internal/...` aliases ensuring both `/api/internal/scans` and `/api/scans` work seamlessly.
  - `apps/web/components/ui/StatusPill.tsx`: Added amber status pill and dot for `"cancelled"` status.
  - `apps/web/components/scans/TerminalDrawer.tsx`: Full-featured monospace streaming terminal drawer with auto-scroll toggle, "Copy Logs" action, level color tags (`INFO` cyan, `WARN` amber, `ERR` rose), active step badge, and minimize/maximize toggle.
  - `apps/web/app/(dashboard)/scans/new/page.tsx`: Interactive scan launch form with 3 mode selection cards (Domain, Deep, Smart), target URL/hostname input, quick test presets (`localhost:3099`, `localhost:3098`), and collapsible advanced options (custom ports, IPv6).
  - `apps/web/app/(dashboard)/scans/[scanId]/page.tsx` & `ScanDetailClient.tsx`: Real-time scan progress dashboard displaying target header, live `StatusPill`, WAF badge, mode badge, duration timer, "Cancel Scan" button, 4 real-time stat cards, dynamic 6-step pipeline tracker, live findings preview table with `SeverityBadge` and `RedactedValue`, and embedded `TerminalDrawer`.
  - `apps/web/app/(dashboard)/scans/page.tsx`: Scans management table displaying target, mode, status pill, candidate/alive hosts, crawled files, findings count, and direct links to live scan views.
  - `test-phase2-dod.mjs`: Complete automated end-to-end Definition of Done verification test suite.
- **Verification Results**:
  - `test-phase2-dod.mjs` passed 8/8 test phases:
    1. Local fixture HTTP server started on port 3099.
    2. Admin user authenticated with signed session cookie.
    3. Launched scan via `POST /api/internal/scans` -> Verified Scan status `queued` and Job `pending`.
    4. Connected to SSE route `/api/internal/scans/[id]/events` with `text/event-stream`.
    5. Ran worker pipeline in parallel with live SSE consumption -> Received all 10 log events and 2 status updates across `init`, `enumerate`, `filter`, `crawl`, `detect`, and `done`.
    6. Verified completed scan state, counts (`aliveSubdomains: 1`, `jsFilesCrawled: 1`, `findingsCount: 4`), and verified scan detail page HTML renders `TERMINAL STREAM` and `Live Findings Feed`.
    7. Verified cancellation endpoint: queued jobs cancelled immediately without worker execution; in-flight cancellation cleanly stops worker without marking scan as failed.
    8. Verified that attempting to cancel a completed scan returns HTTP 400.
  - Zero regression on Phase 0 and Phase 1 (`test-phase0-dod.mjs`, `test-phase1-dod.mjs`, and `npm run test --workspace=@wraithjs/shared` all passing 100%).
  - Both `@wraithjs/web` and `@wraithjs/worker` compile cleanly with zero TypeScript errors.
- **Next**: Phase 3 (Findings UI + False-Positive Manager).

