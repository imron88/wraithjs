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

---

# Phases 13+ — Reconnaissance Depth Expansion

Phases 0–12 above cover the original GhostJS-parity scope (recon, secrets, AI, reporting, monitoring, API, webhooks) and, per the current build's README, are largely already implemented (monorepo scaffolded, CLI working against `/api/v1`, Docker Compose deploy, phase10/11/12 DoD test scripts present). The phases below extend WraithJS with additional recon techniques Ronak wants folded in — favicon-hash asset clustering, deeper DNS/takeover checks, cloud bucket discovery, scoped exposure-template scanning, and authenticated application/API mapping — targeting the same domains/subdomains the existing pipeline already discovers, not a separate tool.

Each phase keeps the same rules: one phase at a time, DoD before moving on, append a dated `memory.md` entry when done.

## Phase 13 — Favicon Intelligence (FavFreak-style clustering)
- For every live host discovered in Phase 1's pipeline, fetch `/favicon.ico`, compute its **mmh3 (MurmurHash3) hash** — the same algorithm Shodan indexes on (`http.favicon.hash`) — so results are directly usable as a Shodan dork even though WraithJS doesn't call Shodan itself by default.
- Maintain a local, user-editable **favicon fingerprint dictionary** (`packages/rules/favicons.yaml`) mapping known hashes → known software/panel (mirrors the secret rule-pack pattern — data file, not code).
- Cluster hosts by matching favicon hash **within the same scan/org**, surfacing "same icon, different (possibly forgotten) host" pairs as a new `AssetCluster` finding type.
- Optional: a Settings → Integrations → **Shodan** entry (BYO API key, same pattern as AI providers) that, only if configured, runs the generated dork (`http.favicon.hash:<value>`) against Shodan to surface *other* internet-wide hosts sharing the icon. Absent a key, WraithJS still shows the hash and the ready-to-paste dork string — it just doesn't query Shodan itself.
- **DoD**: A fixture pair of hosts serving the identical favicon are correctly clustered; the computed hash matches Shodan's known hash for a public test icon; with no Shodan key configured, the dork string still renders and the app behaves identically minus the live query.

## Phase 14 — Extended DNS & Subdomain-Takeover Intelligence
- Per discovered host: full DNS record inventory (A/AAAA/CNAME/MX/TXT/NS), not just the resolution check already used for "live host" filtering.
- **Zone-transfer misconfiguration check**: attempt AXFR against each domain's authoritative nameservers (a passive query, not an attack) and flag it as a High-severity finding if allowed — this is checking the *target's own* DNS server's response to a standard query type, not exploiting anything.
- **Dangling-CNAME / subdomain-takeover detection**: for subdomains whose CNAME points at a third-party service (S3, GitHub Pages, Heroku, Azure, etc.), fetch the endpoint and match the response body against a local fingerprint list of "unclaimed resource" signatures (e.g. GitHub Pages' 404 text, S3's `NoSuchBucket` XML). Flag matches as a Critical finding — the host is one signup-away from takeover — but WraithJS never actually claims/registers the resource itself (detection only, rules.md #2).
- **Import external enumeration output**: a small "paste/upload subdomain list" entry point on the New Scan target input, so output from tools Ronak already runs outside WraithJS (subfinder, amass, gobuster dns, etc.) can be ingested into the same live-filter → crawl → detect pipeline instead of re-implementing every third-party tool.
- **DoD**: A fixture zone allowing AXFR is correctly flagged; a fixture CNAME pointing at a simulated "unclaimed" endpoint is correctly flagged as takeover-risk; a pasted list of subdomains flows through the existing pipeline identically to organically-discovered ones.

## Phase 15 — Cloud Storage Bucket Discovery
- From each target's domain/org name, generate a bounded set of plausible bucket-name permutations (e.g. `<org>`, `<org>-backup`, `<org>-assets`, `<org>-dev`) and probe the standard public endpoint pattern for S3, GCS, and Azure Blob Storage.
- Detection only: check whether a generated name resolves to a real bucket and whether it's **publicly listable/readable** (HTTP status + a listing response). Never write, delete, or download bulk contents — the finding records the bucket name, provider, and listable/readable flag, with at most a small evidence sample (first few object names), redacted like any other finding if it looks sensitive.
- New `Finding` category: `cloud-storage-exposure`.
- **DoD**: A fixture public test bucket is correctly identified as listable; a fixture private/non-existent bucket name produces no finding; no write/delete call is ever made (verified by a test asserting only GET/HEAD requests occur in this module).

## Phase 16 — Scoped Exposure-Template Scanning
- A local, user-editable **exposure template pack** (`packages/rules/exposures.yaml`), same data-file pattern as secrets/favicons — but scoped strictly to **known misconfiguration/exposure signatures**, not a general CVE/exploit-template engine: exposed `.git`/`.env`/backup files, default/unauthenticated admin panels, debug endpoints left enabled, exposed GraphQL introspection or Swagger/OpenAPI docs, directory listing left on.
- This is a deliberate scope limit (see new rules.md #21): WraithJS does not become a Nuclei-style general vulnerability scanner. If a template pack entry starts looking like a CVE/exploit signature rather than a "this shouldn't be publicly reachable" misconfiguration, it doesn't belong here — flag it instead of adding it.
- Extend the existing tech-stack fingerprinting (already partially present via response headers) to also read generator meta tags and common JS-framework signatures, so exposure findings can be annotated with "this host runs X."
- **DoD**: Fixture hosts with a deliberately exposed `.git` directory and an unauthenticated debug endpoint are both correctly flagged; a fixture host with neither produces no exposure finding.

## Phase 17 — Authenticated Application/API Surface Mapping
- Optional, per-target feature: Ronak can supply one or more session tokens/cookies representing different roles on an app **he owns and is authorized to test** (e.g. anonymous, standard user, admin).
- The worker replays the same endpoint set already discovered (from JS-extracted API routes, per architecture.md's Endpoint Extractor) under each supplied credential and records, per endpoint per role: reachable yes/no, status code, and response shape (not full response bodies — just enough to compare, e.g. keys/shape hash).
- Output is a **response-diff inventory**, presented as a new "Application Map" report section (functions/routes grouped by area, tagged with which supplied role(s) could reach them). This is explicitly a mapping/inventory artifact for Ronak to manually review for access-control issues — WraithJS does not automatically flag or claim an access-control vulnerability itself, since that requires human judgment about intended behavior (rules.md #22).
- Session tokens/cookies are treated like any other secret: encrypted at rest for the duration of the scan run, never logged, discarded after the scan completes unless the target is saved for monitoring (in which case storage follows the same encryption rule).
- **DoD**: Given two fixture tokens (one "admin," one "user") against a fixture app with one admin-only route, the Application Map correctly shows that route reachable under the admin token and not under the user token; no automated "vulnerability found" verdict is produced — only the inventory.

## Phase 18 — Unified Correlation, Reporting & Final Polish
- Extend the `Finding`/report model so favicon clusters, DNS/takeover flags, cloud-storage exposures, exposure-template hits, and the Application Map all surface in one per-target **Attack Surface Profile** view, alongside the original secrets/endpoints — not as five disconnected new tabs.
- Extend Attack Surface Monitoring (Phase 8) to diff on these new categories too, so a newly-listable bucket or a newly-dangling CNAME triggers the same monitoring/webhook/Slack path as a newly-found secret.
- Update the PDF report template, webhook payload schema, and REST API responses to include the new finding categories.
- Full security/ethics re-audit pass across every module added in Phases 13–17 against rules.md before calling this scope "done."
- **DoD**: A single scan against a fixture target populates all finding categories in one unified profile view; a monitored fixture target's new bucket/CNAME/exposure finding fires a webhook exactly like a new secret finding always has; PDF/API/webhook payloads all include the new categories with correct redaction/severity handling.