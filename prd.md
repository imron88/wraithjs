# WraithJS — Product Requirements Document (v2, Web/Next.js)

## 1. Summary

WraithJS is a **free, self-hosted, single-user** web application that reproduces the full feature set of TrinetLayer's paid "GhostJS" SaaS — subdomain/attack-surface recon, JS + source-map secret scanning, continuous monitoring, AI-assisted triage, PDF reporting, webhooks, and a REST API — with **no billing, no plan tiers, no usage quotas tied to payment, and no dependency on TrinetLayer's infrastructure**. It runs on Ronak's own machine/server, for targets he is personally authorized to test.

v1 was a CLI. **v2 is a full Next.js web app**: a dashboard UI plus a background scan engine, backed by a local database, with the CLI/API kept as a thin client on top of the same engine (not the other way around).

"Free and offline" means: zero cost, zero external accounts required for core functionality, and no dependency on any paid third-party service. It does **not** mean air-gapped — the app is a normal self-hosted web service (reachable at `localhost` or on Ronak's own network/server) and its whole job is making outbound requests to scan targets. Optional AI features may call cloud LLM providers *only if Ronak supplies his own API key*; a fully local path (Ollama) is always available.

## 2. Feature scope (mapped from GhostJS's public feature list, de-tiered)

Every feature below is available to the single user by default — no "Free vs Pro" split. Where GhostJS advertises a plan-gated cap (e.g. "Free 50 / Pro 100 alive subdomains," "up to 5,000 JS URLs on Deep Scan Pro"), WraithJS exposes the **same knobs as plain config values** in `wraithjs.config.yaml` — generous defaults, user-editable, never paywalled.

### Recon / scanning
| Feature | Behavior |
|---|---|
| Subdomain Discovery | 10 free passive sources + certificate-transparency logs + passive DNS; optional active brute force |
| Live-Subdomain Testing | Only resolves-and-responds hosts are scanned; dead hosts are dropped before crawl budget is spent; cap configurable (default 200) |
| Custom Port Scanning | Target any port, e.g. `example.com:8443`, not just 80/443 |
| IPv6 Support | Full AAAA resolution; scans IPv6-only and dual-stack targets |
| JS File Crawling | Deep recursive crawl of JS assets, inline `<script>` blocks, and dynamically-imported chunks |
| File & URL-List Scanning | Upload local `.js`/`.txt`/`.json` files, or paste a URL list, and run the full detection pipeline over them exactly like a domain scan |
| Smart Target Scan | Single target or bulk (up to a configurable cap, default 50) targets from one form/API call |
| Deep Scan | Exhaustive recursive crawl + JS analysis + hidden-endpoint discovery + full attack-surface mapping; configurable max JS URLs per scan (default 5,000) |
| WAF Bypass Intelligence | Fingerprints the WAF/CDN in front of a target (response headers, block-page signatures, timing) and **adaptively paces requests / rotates benign headers to avoid tripping rate limits during a legitimate scan** — this is scan-politeness/evasion-of-false-blocking, not an exploitation feature; no payload-level WAF-rule bypass techniques are implemented (see rules.md) |

### Detection
| Feature | Behavior |
|---|---|
| Advanced Secret Detection | 150+ patterns: cloud keys (AWS/GCP/Azure), SaaS tokens (Stripe/Slack/GitHub/etc.), JWTs, DB connection strings, private-key PEM blocks, exposed config files |
| Severity Analysis | Entropy scoring + format validation (checksum/structure checks where the secret format allows one) → confidence grade (High/Medium/Low) |
| Smarter Detection | Large false-positive filter library (known placeholder/example values, test fixtures, minified library boilerplate); catches word-prefixed keys (e.g. `sk_live_...` embedded mid-string) |
| False-Positive Manager | Per-finding Ignore/Restore with a reason note; ignored findings are excluded from reports/alerts but never deleted, so they can be restored |

### AI
| Feature | Behavior |
|---|---|
| AI Security Intelligence | Provider-agnostic: local Ollama (default, no key needed) or BYO API key for OpenAI, Anthropic (Claude), Gemini, Grok, or OpenRouter — user picks in Settings, keys stored encrypted at rest |
| AI-Powered Report Analysis | Per finding: plain-language impact, plausible exploitation path, step-by-step remediation — generated on demand, never blocking the core (non-AI) report |
| Ghost AI Mode | Deobfuscates/prettifies minified JS for review, ranks findings by likely real-world impact, and does a secondary pass for secrets the regex/entropy engine's pattern list might miss |

### Reporting & monitoring
| Feature | Behavior |
|---|---|
| PDF Security Reports | Professional PDF export per scan: findings, severity ratings, remediation guidance, evidence (redacted secret snippet + file/line) |
| Scan History Center | Timeline of every past scan per target: timestamps, finding counts, status, quick diff vs. previous run |
| Real-Time Scan Progress | Live status + a scrolling activity log while a scan runs (subdomains found → hosts alive → JS files pulled → findings surfacing), pushed via SSE |
| Attack Surface Monitoring | Scheduled re-scans of a saved target; diffs against the last run; surfaces newly exposed endpoints/secrets/assets only |
| Slack Alerts | New findings from a monitored target pushed to a Slack channel via incoming webhook |
| Scan Webhooks | HMAC-signed HTTP callback to a user-configured endpoint on `scan.completed` / `scan.failed`; one-time signing secret shown at creation, so the receiver can verify `X-WraithJS-Signature` |

### API / integration
| Feature | Behavior |
|---|---|
| REST API | Scoped API keys (create/revoke in Settings); start scans, pull findings, run a Dependency-Confusion check, all callable from CI or the CLI; sane default rate limit (60/min, 1,000/day per key — a **quality-of-service default, not a monetization gate**, editable in config) |
| CLI | Thin client over the same REST API — `wraithjs scan <target>` still works, now talking to the local web app instead of running its own standalone engine |

## 3. Non-goals

- No multi-tenant accounts, teams, or org billing.
- No plan tiers of any kind — every feature above is available to the single configured user.
- No exploitation of found secrets/endpoints, no automated WAF-rule bypass beyond polite request pacing (rules.md is the hard gate here).
- No scanning of infrastructure Ronak doesn't own or isn't authorized to test — and specifically never TrinetLayer's own domains.
- Not a general web-vuln scanner (no SQLi/XSS/etc.) — scope stays recon + secrets + client-side attack surface.

## 4. Users

Single user (Ronak), reached through the dashboard UI, the REST API (from CI/scripts), or the CLI wrapper. Basic session auth (single admin account) protects the dashboard/API since this is a normal reachable web service, not a process that only ever runs on localhost.

## 5. Success criteria

- Every feature in section 2 works end-to-end against an authorized test target with zero recurring cost.
- Real-time progress and PDF/webhook/API pieces feel production-grade (this is meant to be *better* than the SaaS it replaces for Ronak's own use, not a stripped-down clone).
- Self-hosting is a single `docker compose up` (see architecture.md).

## 6. Legal/ethical note

Unchanged from v1: authorized targets only, no default target list, TrinetLayer's own infrastructure is never a scan target. See rules.md.
