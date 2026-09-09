# WraithJS — Rules (Hard Gates, v2 Web)

These are non-negotiable for any AI agent (or human) working on this codebase. If a requested change would violate one of these, stop and flag it instead of implementing it.

## Scope & ethics — hard gates

1. **Authorized targets only.** No default/example target list beyond `localhost`/`example.com` in docs, seed data, or fixtures. Never hardcode, suggest, or auto-populate a real third-party domain to scan.
2. **Detection only, never exploitation.** WraithJS finds and reports secrets/endpoints/attack surface. It never uses a discovered credential, never auto-exploits a discovered endpoint, and never implements true WAF-rule-bypass/exploitation techniques. "WAF Bypass Intelligence" means: (a) fingerprinting which WAF/CDN sits in front of a target, and (b) pacing/backing off requests and using standard, non-deceptive headers so a *legitimate, authorized* scan doesn't trip false-positive blocking. It does not mean payload obfuscation, signature evasion, or anything designed to defeat a WAF's actual security function.
3. **No scanning of TrinetLayer's own infrastructure.** `trinetlayer.com`, `app.trinetlayer.com`, `validator.trinetlayer.com` are feature inspiration only. Never target them in code, tests, fixtures, seed data, or examples.
4. **Redact by default, everywhere.** CLI output, dashboard tables, PDF reports, webhook payloads, Slack alerts, and API responses must all redact secret values (e.g. `AKIA****************1234`) by default. A finding's full value is only ever shown after an explicit "reveal" action per-finding, and that action should require the user to be actively looking at that finding (no bulk "reveal all").
5. **No telemetry, no phone-home.** Zero analytics, crash reporting, or update-check calls to any Anthropic/Vercel/third party outside what the user explicitly configured (their own webhook URL, their own Slack webhook, their own chosen AI provider). The app must run fully with all of those unconfigured.

## Web-app-specific security rules

6. **The dashboard and REST API are always behind auth**, even though there's one user. Single admin account, password hashed with argon2 (never plaintext, never a reversible scheme), session cookie with `httpOnly`/`secure`/`sameSite` set appropriately. No "skip auth for localhost" special case — the whole point is this can be reached beyond localhost if Ronak deploys it on his own network.
7. **API keys and webhook secrets are shown once, in plaintext, at creation only.** Store only a hash (API keys) or the raw secret encrypted at rest (webhook HMAC secret, since it must be used to sign again on regeneration flows) — never log either in plaintext anywhere, including error logs and stack traces.
8. **AI provider API keys are encrypted at rest** (app-level `AES-256-GCM`, key from env, never committed), never logged, and only ever sent to the provider the user selected for that key — never forwarded anywhere else, never used as a default for a different provider.
9. **Rate limiting on `/api/v1` is enforced server-side**, not just documented. Default 60/min, 1,000/day per API key. This exists to protect scan targets from runaway automation and to keep the self-hosted instance stable — it is a QoS default, not a monetization mechanism, and Ronak can raise it in config, but the code must not silently ignore the limit.
10. **Webhook delivery must verify its own signature logic with a test** before being considered done — an HMAC implementation bug here silently breaks the receiver's ability to trust payloads.

## Technical rules

11. **No paid APIs required for core functionality.** Subdomain enumeration, crawling, detection, PDF reports, scan history, webhooks, and the REST API must all work with zero API keys and zero paid accounts. AI features are the one deliberate exception, and are opt-in per rule 12.
12. **AI triage is additive only.** Every AI-labeled feature enriches findings the deterministic detector already produced. The app must pass all tests and produce a complete report/PDF/webhook payload with no AI provider configured — AI failures/timeouts must degrade gracefully, never block or fail a scan.
13. **Offline-capable core.** With no AI provider and no external webhook/Slack configured, the app makes outbound calls only to the scan target itself (and DNS/CT-log/passive-recon sources needed for enumeration). No other third party is contacted by default.
14. **Rule packs are data files, not code.** Secret-detection patterns live under `packages/rules/*.yaml`. Don't hardcode new patterns directly into detector code — add a rule file.
15. **No secrets, real targets, or real API keys in the repo.** No committed `.env`, no committed scan results, no committed real hostnames in tests/seed data/fixtures — `example.com`/`localhost`/synthetic fixtures only. `docker-compose.yml`'s example env values must be obvious placeholders.
16. **TypeScript strict mode on** across `apps/*` and `packages/*`. No `any` without a `// justified:` comment.
17. **Every module gets a unit test** for its core logic before a phase is considered done (see phases.md's Definition of Done). Webhook signing and the rate limiter specifically need tests per rule 10.
18. **Config over hardcoding.** Crawl depth, timeouts, source lists, mode presets, bulk-target cap, max-JS-URL cap, and rate limits live in `wraithjs.config.yaml`/env, not scattered as magic numbers in source.
19. **Dependencies must be free/OSS**, MIT/Apache/BSD-equivalent licensed, no paid-tier gating — this applies to npm packages, not to the optional cloud AI providers a user opts into with their own key.
20. **Commit discipline.** One logical change per commit; message states which phase/module it belongs to.

## Reconnaissance depth rules (Phases 13–18)

21. **Scoped exposure templates only, never a general CVE/exploit engine.** `packages/rules/exposures.yaml` is strictly limited to misconfigurations and exposed sensitive resources (e.g. exposed `.git`/`.env`/backup files, unauthenticated admin panels, debug endpoints, exposed Swagger/GraphQL introspection, open directory listings). Do not implement exploit payloads, proof-of-concept exploits, or general CVE vulnerability signatures.
22. **Authenticated application/API mapping is inventory-only.** Replaying endpoints across user roles produces a response-diff matrix for manual review. WraithJS never claims or issues an automated "access control vulnerability found" verdict. All supplied role tokens/cookies are encrypted at rest with AES-256-GCM, never logged in plaintext, and discarded after scan completion (unless explicitly saved for scheduled monitoring).
23. **Cloud storage bucket discovery is strictly non-destructive and read-only.** Bounded bucket name permutations for S3, GCS, and Azure Blob Storage check only for bucket existence and public readability/listability using GET/HEAD queries. Never send PUT, POST, DELETE, or mutation requests, and never bulk-download bucket objects.
24. **Dangling CNAME / takeover checks are detection-only.** Detect dangling DNS pointers by matching HTTP response signatures against known unclaimed resource patterns (e.g. GitHub Pages 404, S3 NoSuchBucket). Never claim, reserve, or hijack any unclaimed resource.
25. **DNS AXFR / zone transfer checks are passive queries.** Query the target's authoritative nameservers for zone transfer capability to detect configuration errors. Never perform aggressive DNS attacks or spoofing.
26. **Favicon intelligence is offline-capable with optional BYO Shodan key.** Favicon fetching, MurmurHash3 calculation, local dictionary matching (`packages/rules/favicons.yaml`), intra-scan asset clustering, and ready-to-use Shodan dork strings must work 100% offline without any API key. Live Shodan queries require a user-supplied key and must gracefully degrade if unconfigured.

## When in doubt

If a task pushes toward rule 1–5 or 21–26 territory (scanning something not clearly authorized, building real exploitation/evasion instead of detection and polite-pacing, adding a phone-home call, or showing unredacted secrets somewhere new), stop and ask rather than proceeding.
