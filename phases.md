# WraithJS — Build Phases (v2, Web/Next.js)

Each phase has a Definition of Done (DoD). Don't start phase N+1 until phase N's DoD is met. After finishing a phase, append a dated entry to `memory.md` summarizing what was built, key decisions, and anything deferred.

## Phase 0 — Monorepo scaffolding
- `apps/web` (Next.js App Router + TypeScript + Tailwind + shadcn/ui), `apps/worker` (Node/TS), `packages/db` (Prisma + SQLite), `packages/shared`, `packages/rules`, `cli/`.
- `docker-compose.yml` bringing up web + worker + db with one command.
- Single-admin auth: seed one admin user, login page, session cookie, all dashboard/API routes gated behind it (rules.md #6).
- **DoD**: `docker compose up` gives a running app; logging in with the seeded admin account reaches an empty Overview page; hitting any dashboard/API route unauthenticated redirects/401s.

## Phase 1 — Scan engine core (port from v1 CLI design)
- Port subdomain enumerator (10 passive sources + CT logs + passive DNS), live-host filter, static crawler, secret detector (rule-pack + entropy), source-map resolver, endpoint extractor into `apps/worker`.
- DB-backed job queue (`Job` table): insert on scan create, worker poll/lock/complete loop.
- **DoD**: Triggering a scan via a direct DB insert (no UI yet) against a local fixture site produces `Finding` rows in the DB matching the fixture's planted secrets, with zero false positives on the clean fixture.

## Phase 2 — Real-time progress + New Scan UI
- `ScanEvent` table, worker writes progress events during each pipeline step.
- `/api/internal/scans/[id]/events` SSE route; `scans/new` form (single target); `scans/[scanId]` live progress page with activity log + status indicator.
- **DoD**: Starting a scan from the UI shows live-updating status and a scrolling activity log until completion, matching what's actually happening in the worker.

## Phase 3 — Findings UI + False-Positive Manager
- Findings table/list UI: severity badges (from entropy+format confidence grading), redacted values by default, per-finding reveal action (rule 4).
- Ignore/Restore actions with a reason note; ignored findings excluded from reports/alerts but retained.
- **DoD**: Findings from a completed scan render correctly redacted; ignoring a finding removes it from the report view and any subsequent webhook/PDF, and it can be restored.

## Phase 4 — Scan History Center
- `history` page: timeline of past scans per target, timestamps, finding counts, status, quick diff vs. previous run for the same target.
- **DoD**: Running two scans against the same fixture target with a changed finding shows a correct diff count in the history view.

## Phase 5 — Smarter targeting: bulk, ports, IPv6, file/URL-list scanning
- Extend `scans/new` + `Target` model: bulk targets (up to configurable cap, default 50), custom port syntax (`host:port`), IPv6/dual-stack resolution, file upload (`.js`/`.txt`/`.json`) and URL-list paste, all routed through the same pipeline as a domain scan.
- **DoD**: A bulk submission of multiple targets, a custom-port target, an IPv6-only fixture target, and an uploaded `.js` file all produce correct scans/findings through the same UI flow.

## Phase 6 — Deep Scan + WAF fingerprinting
- Playwright-based deep crawl (dynamic imports, lazily-loaded chunks), configurable max-JS-URL cap (default 5,000).
- WAF fingerprint detection (response headers/block-page signatures) + adaptive request pacing per rules.md #2's scope (no evasion beyond polite pacing/headers).
- **DoD**: Deep mode against a fixture catches a JS chunk only requested after simulated interaction; WAF fingerprint field populates correctly against a fixture with a known WAF signature.

## Phase 7 — PDF Security Reports
- Render the HTML report template via Playwright `page.pdf()`; include findings, severity, remediation text, and redacted evidence snippets.
- `reports/[scanId]` viewer page + PDF export button.
- **DoD**: PDF generated from a completed scan opens correctly, redaction rules are respected, and remediation section is populated for every finding category.

## Phase 8 — Attack Surface Monitoring
- Scheduled re-scan (cron) against saved/monitored targets; diff engine reused from Phase 4, now automatic; "new since last scan" surfaced distinctly.
- `monitoring` page: list of monitored targets, last-checked time, new-finding count.
- **DoD**: A monitored fixture target that changes between two scheduled runs correctly surfaces only the delta on the monitoring page.

## Phase 9 — AI integration
- Provider adapter interface + implementations: Ollama (default/local), OpenAI, Anthropic, Gemini, Grok, OpenRouter. Settings page for provider + BYO key (encrypted at rest, rules.md #8).
- AI-Powered Report Analysis (per-finding impact/exploitation-path/remediation), Ghost AI Mode (deobfuscation pass + finding ranking).
- **DoD**: With no provider configured, the app behaves identically to Phase 8 (AI sections simply absent/disabled). With Ollama configured, AI analysis populates. Swapping to a cloud provider with a test key produces equivalent output shape.

## Phase 10 — REST API + API keys + Dependency Confusion check
- `/api/v1/*` routes: create scan, get scan/findings, Dependency Confusion check. Scoped API key auth, server-enforced rate limiting (rules.md #9).
- `cli/` thin wrapper calling `/api/v1` instead of running its own engine.
- **DoD**: A scan can be started, polled, and its findings pulled entirely via `curl`/CLI using an API key; exceeding the rate limit returns a proper 429; the old `wraithjs scan` CLI command still works end-to-end against the local web app.

## Phase 11 — Webhooks + Slack alerts
- Webhook CRUD (Settings), HMAC-SHA256 signing with one-time-shown secret, delivery + retry/backoff on `scan.completed`/`scan.failed`, signature verification unit test (rules.md #10).
- Slack Incoming Webhook integration reusing the dispatcher for new-findings alerts from monitored targets.
- **DoD**: A test HTTP receiver confirms a correctly-signed payload on scan completion and failure; a failed delivery retries with backoff and is visible in the webhook's delivery log; a Slack test message delivers correctly.

## Phase 12 — Polish & deployment
- README with `docker compose up` self-host instructions, `wraithjs.config.yaml` documented inline, security-hardening pass (dependency audit, header checks, rule 6–10 re-verification).
- **DoD**: Fresh clone → `docker compose up` → login → run a full scan with PDF export, webhook delivery, and AI triage all working, with no manual steps beyond editing `.env` for secrets/AI keys.
