# WraithJS (v2) — Client-Side Attack Surface & Secret Reconnaissance

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-22+-green.svg)](https://nodejs.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15-black.svg)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg)](https://www.typescriptlang.org/)

**WraithJS** is a free, self-hosted, personal security reconnaissance platform designed to discover exposed credentials, API tokens, sensitive endpoints, and attack-surface regressions in client-side JavaScript assets and source maps.

Built from the ground up as a modern Next.js 15 application with a decoupled background scanning engine, SQLite persistence, real-time Server-Sent Events (SSE), executive PDF report generation, continuous attack surface monitoring, multi-provider AI triage, scoped REST API, HMAC-signed webhooks, and Slack alerts.

---

## Architecture Overview

WraithJS is organized as a lightweight TypeScript monorepo using npm workspaces:

```text
wraithjs-web/
├── apps/
│   ├── web/           # Next.js 15 App Router dashboard, Tailwind CSS, REST API v1
│   └── worker/        # Background scan engine, job queue runner, cron scheduler
├── packages/
│   ├── db/            # Prisma ORM schema & SQLite database management
│   ├── shared/        # Crypto (Argon2id, AES-256-GCM, HMAC), rate limiting, AI adapters
│   └── rules/         # Rule pack loader supporting PCRE YAML detection patterns
├── cli/               # Modern command-line client connecting to /api/v1
├── test-fixtures/     # Synthetic test server for zero false-positive validation
├── docker-compose.yml # Single-command container deployment for Web + Worker
└── wraithjs.config.yaml # Scanning caps, rate limits, and operational presets
```

---

## Key Features

- **Advanced Secret & Endpoint Detection**: 150+ rule patterns matching cloud credentials (AWS, GCP, Azure), SaaS tokens (Stripe, GitHub, Slack), JWTs, DB connection URIs, and internal REST endpoints, reinforced by Shannon entropy confidence grading.
- **Source Map Resolution**: Recursively fetches `.map` files to map minified bundle detections back to original TypeScript/JavaScript source files and exact line numbers.
- **Real-Time Progress Streaming**: SSE-backed live terminal feed tracking subdomain enumeration, live-host filtering, WAF fingerprinting, crawling, and secret detection.
- **False-Positive Manager**: Ignore/restore findings with audit reasons. Ignored items are retained for triage history but suppressed from alerts and reports.
- **Scan History Center & Regression Tracker**: Automatic diff engine computing consecutive run deltas (`+N New`, `-M Resolved`, `Unchanged`) with side-by-side inspection modals.
- **Smarter Targeting**: Supports single domains, bulk target batches (up to 50), custom ports (`target.com:8443`), IPv6 addresses, URL-lists, and `.js` file uploads.
- **Deep Scan & WAF Fingerprinting**: Playwright-powered headless browser crawling for lazy-loaded imports and single-page application (SPA) chunks. Automatic detection of Cloudflare, AWS WAF, Akamai, Imperva, and fastly with polite request pacing.
- **Executive PDF Security Reports**: Pixel-perfect vector PDF generation via headless Chromium with finding breakdown metrics, remediation guidance, and masked evidence snippets.
- **Continuous Attack Surface Monitoring**: Autonomous background cron runner scheduling re-scans at customizable intervals (`1h`, `6h`, `12h`, `24h`, `7d`) with instant manual trigger prevention.
- **Multi-Provider AI Triage (Additive & Offline-Safe)**: Enrich findings with per-finding impact analysis, exploitation paths, and Ghost AI Mode deobfuscation. Supports Ollama (local/offline), OpenAI, Anthropic, Gemini, Grok, and OpenRouter.
- **Public REST API v1 & Scoped API Keys**: Full programmatic scan management with server-enforced sliding-window rate limiting (60/min, 1,000/day per key).
- **Dependency Confusion Checker**: Detection-only queries to public registry metadata identifying unregistered internal package names vulnerable to hijacking.
- **HMAC-Signed Webhooks & Slack Alerts**: Real-time event notifications (`scan.completed`, `scan.failed`) with exponential backoff retries and Slack Block Kit cards.

---

## Security Hard Gates (Rules 1–20)

WraithJS strictly adheres to core ethical and architectural gates:
1. **Authorized Targets Only**: No real third-party domains hardcoded anywhere. Testing is strictly for authorized scope.
2. **Detection Only, Never Exploitation**: Never tests or uses found credentials, never auto-exploits endpoints, and never performs malicious WAF evasion.
3. **Redacted by Default Everywhere (Rule #4)**: CLI, web UI, PDF exports, webhooks, and Slack alerts always mask sensitive values (`AKIA****************1234`).
4. **Single-Admin Authentication (Rule #6)**: Admin account secured with Argon2id password hashing and signed HTTP-only session cookies.
5. **One-Time Secret Display (Rule #7)**: API keys and webhook HMAC secrets are displayed once in plaintext upon creation. API keys store only SHA-256 hashes; webhook secrets and AI keys are encrypted at rest with AES-256-GCM.
6. **Server-Enforced Rate Limiting (Rule #9)**: `/api/v1/*` enforces sliding-window limits with standard `X-RateLimit-*` and 429 `Retry-After` headers.
7. **Offline-Capable Core (Rule #11 & #13)**: Core reconnaissance functions 100% offline with zero external paid APIs.

---

## Quickstart with Docker Compose

The fastest way to deploy WraithJS is with Docker Compose:

### 1. Clone the repository and prepare environment
```bash
git clone https://github.com/your-username/wraithjs.git
cd wraithjs

# Copy template configuration
cp .env.example .env
```

### 2. Configure environment variables in `.env`
Generate secure keys:
```bash
# Generate session secret:
openssl rand -base64 32

# Generate 64-char AES-256-GCM encryption key:
openssl rand -hex 32
```
Update `.env` with your secrets and desired admin credentials:
```env
SESSION_SECRET="your_generated_session_secret"
APP_ENCRYPTION_KEY="your_generated_64_hex_character_key"
ADMIN_EMAIL="admin@yourdomain.local"
ADMIN_PASSWORD="your_strong_admin_password"
```

### 3. Launch with Docker Compose
```bash
docker compose up -d
```

Open your browser at **`http://localhost:3000`** and log in with your configured admin credentials.

---

## Manual Local Development Setup

### Prerequisites
- Node.js >= 20.0.0
- npm >= 10.0.0

### Step-by-step setup:
```bash
# 1. Install all dependencies across workspaces
npm install

# 2. Configure environment variables
cp .env.example .env

# 3. Synchronize database schema and seed initial admin user
npm run db:push
npm run db:seed

# 4. Build shared libraries
npm run build --workspace=@wraithjs/shared
npm run build --workspace=@wraithjs/rules
npm run build --workspace=@wraithjs/db

# 5. Start development servers:
# In terminal 1 (Web Dashboard):
npm run dev --workspace=@wraithjs/web

# In terminal 2 (Background Scan Worker):
npm run dev --workspace=@wraithjs/worker
```

Dashboard is live at `http://localhost:3000`.

---

## CLI Client Usage

The WraithJS CLI interacts with the web application via REST API v1:

```bash
# Build CLI
npm run build --workspace=cli

# Link CLI globally (or run node cli/dist/index.js)
npm link --workspace=cli

# Export environment variables:
export WRAITHJS_API_URL="http://localhost:3000"
export WRAITHJS_API_KEY="wrth_your_api_key_from_settings_page"

# Run a scan against an authorized target:
wraithjs scan https://target.example.com --mode domain

# List recent scans:
wraithjs scans --limit 10

# Check packages for Dependency Confusion risk:
wraithjs depcheck express my-internal-corp-package
```

---

## REST API v1 Reference

All `/api/v1/*` endpoints require the header:
```http
Authorization: Bearer wrth_your_api_key
```

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/scans` | Start a new scan (`target`, `mode`, `ports`) |
| `GET` | `/api/v1/scans` | List historical scans with pagination |
| `GET` | `/api/v1/scans/:id` | Get status, live host counts, and masked findings |
| `GET` | `/api/v1/scans/:id/findings` | Filter findings by `severity`, `category`, `status` |
| `GET` | `/api/v1/findings` | Search findings across all scans |
| `POST` | `/api/v1/depcheck` | Verify npm package names against registry metadata |

---

## Testing & Verification

WraithJS includes dedicated Definition of Done test suites for every architectural phase:

```bash
# Run unit tests (crypto, diff engine, rate limiter, webhook HMAC):
npm run test --workspace=@wraithjs/shared

# Run full end-to-end integration test suites:
node test-phase10-dod.mjs   # REST API & Dependency Confusion verification
node test-phase11-dod.mjs   # Webhooks & Slack alerts verification
node test-phase12-dod.mjs   # Comprehensive production readiness verification
```

---

## License

WraithJS is released under the **MIT License**. Created for authorized security testing and defensive attack-surface hardening.
