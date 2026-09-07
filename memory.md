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

- Status: **docs-only** — prd.md, architecture.md, rules.md, phases.md written; no code yet.
- Next action: start Phase 0 (scaffolding) per phases.md.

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
- Status: **docs-only** still — no code written yet. Next action: Phase 0 (monorepo scaffolding) per the new phases.md.
