# WraithJS — Design (UI/UX System)

This defines the visual language and page-by-page layout for the dashboard. It's a planning doc for whoever builds the UI, not implementation code — when actual components get built, follow the frontend-design conventions of whatever environment is doing the building.

## 1. Design direction

- **Dark-first, terminal-adjacent security-tool aesthetic.** Primary surface is a dark neutral background (not pure black — a deep slate/charcoal), not a light SaaS-dashboard look. This is a tool Ronak will have open during long-running scans; it should read as a "control room," not a marketing product.
- **Monospace for anything evidentiary.** File paths, URLs, redacted secret values, JSON payloads, and the live activity log all render in a monospace font. Everything else (nav, labels, buttons, prose) uses a clean sans-serif.
- **Severity has one consistent color scale everywhere** it appears (findings table, PDF report, monitoring deltas, Slack alerts): Critical/High = red, Medium = amber, Low = blue/gray, Info = neutral gray. Never remap these per-page.
- **Redaction is visually obvious, not just textual.** Redacted values render with a distinct monospace masked style (e.g. dimmed characters + a small "reveal" icon inline), so it's immediately clear something is intentionally hidden vs. just short.
- **Motion is functional, not decorative.** The only animated elements are: the live activity log (new lines appending), a subtle pulse on the scan status indicator while running, and standard loading skeletons. No gratuitous transitions.

## 2. Information architecture / navigation

Left sidebar, persistent across the dashboard, sections in this order:

1. **Overview** — landing page after login
2. **New Scan**
3. **Scans** (in-progress + recent, links into live progress page)
4. **History** — Scan History Center
5. **Findings** — False-Positive Manager (global, cross-scan view)
6. **Monitoring** — Attack Surface Monitoring
7. **Reports** — generated PDF reports list
8. **Settings**
   - API Keys
   - Webhooks
   - AI Providers
   - Integrations (Slack)

A top bar shows: current logged-in admin, a global "New Scan" button, and a connection/health indicator (worker reachable? DB reachable?) — this is a self-hosted single-instance app, so surfacing "is my own infrastructure healthy" matters more than it would in a managed SaaS.

## 3. Page-by-page

### Overview
- Summary cards: active scans, targets monitored, findings needing review (non-ignored, not yet triaged), last 24h webhook delivery health.
- Recent scans list (last 5) with status pills.
- Recent findings needing attention (High/Critical, not yet reviewed).

### New Scan
- Mode selector as three clear cards (not a dropdown): **Domain** (fast sweep), **Deep** (thorough, slower), **Smart** (balanced, prioritized). Each card shows its concrete preset (crawl depth, sources) inline, not just a marketing label — matches architecture.md's mode table.
- Target input supports: single domain/host:port, bulk paste (up to cap, with a live counter against the cap), file upload (`.js`/`.txt`/`.json`), or URL-list paste — tabs, not a single overloaded textbox.
- Advanced options (collapsed by default): IPv6 toggle, max JS URLs, AI triage on/off for this scan, "save as monitored target" checkbox.

### Live Scan Progress (`scans/[scanId]`)
- Status header: target(s), mode, elapsed time, pulsing status indicator (queued/running/completed/failed).
- Left: pipeline step tracker (Enumerate → Filter live hosts → Crawl → Detect → Resolve maps → Extract endpoints → Done), each step shows a count as it completes (e.g. "34 subdomains found," "12 alive").
- Right: scrolling monospace activity log (the raw `ScanEvent` stream), auto-scrolling, pausable.
- Findings appear in a live-updating table below as they're detected mid-scan, not only after completion — this is what makes "real-time" actually feel real-time rather than a fake progress bar.

### Findings / False-Positive Manager
- Filterable/sortable table: severity, category, target, file/line, status (active/ignored), first-seen date.
- Redacted value column by default; click-to-reveal per row (confirmation not required, but the action is deliberate — not hover-to-reveal).
- Bulk actions limited to filtering + individual ignore/restore — no bulk-reveal (rules.md #4).
- Ignore action requires a short reason (dropdown: "test/example value," "known false positive," "accepted risk," "other" + free text).

### Scan History Center
- Per-target timeline view (grouped by target, most recent first), each entry: timestamp, mode, finding count, delta vs. previous run, status.
- Clicking an entry opens that scan's completed-state view (same layout as Live Progress, minus the "live" parts).

### Monitoring
- List of monitored targets: schedule (interval), last checked, next check, new-findings-since-last-check count.
- Add/edit monitored target reuses the New Scan target-input component.

### Reports
- List of generated PDF reports (per scan), download link, regenerate button (in case the underlying scan's findings changed after an ignore/restore).

### Settings → API Keys
- Table of keys: name, created date, last used, rate limit, revoke action. Creating a key shows the plaintext value **once**, in a copy-to-clipboard field, with an explicit "you won't see this again" notice.

### Settings → Webhooks
- Table: URL, subscribed events (`scan.completed`/`scan.failed`), last delivery status, delivery log (expandable). Creating one shows the signing secret once, same pattern as API keys.

### Settings → AI Providers
- Provider selector (Ollama local / OpenAI / Anthropic / Gemini / Grok / OpenRouter), key input (masked after save), a "test connection" button, and a plain note that this is fully optional and the app works without it.

### Settings → Integrations
- Slack Incoming Webhook URL field + "send test alert" button.

## 4. Shared components (build these once, reuse everywhere)

- `SeverityBadge` — the one place the color scale from §1 is defined.
- `RedactedValue` — masked monospace text + reveal toggle, used in Findings, Reports, and anywhere a secret value appears.
- `ActivityLog` — scrolling monospace event feed, used in Live Progress and (read-only, historical) in completed scan views.
- `StatusPill` — queued/running/completed/failed, consistent across Overview, New Scan results, History, Monitoring.
- `TargetInput` — the tabbed single/bulk/file/URL-list input, used in New Scan and Monitoring's add-target flow.
- `SecretRevealField` — the "shown once" pattern for API keys and webhook secrets.

## 5. Empty / edge states worth designing explicitly

- No scans yet (fresh install) — Overview and History should point directly at "New Scan," not just show a blank table.
- Scan failed mid-pipeline — Live Progress must show *which step* failed and why (from `ScanEvent`), not just a generic "failed" pill.
- AI provider not configured — AI-related UI (per-finding "Explain this" button, Ghost AI ranking) should be visibly present but clearly disabled/greyed with a one-line "configure an AI provider in Settings" hint, not hidden entirely — so Ronak always knows the feature exists.
- Webhook/Slack delivery failure — surfaced in the delivery log with the HTTP status/error, not silently swallowed.
