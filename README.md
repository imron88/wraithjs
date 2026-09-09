# WraithJS (v2) — Client-Side Attack Surface & Secret Reconnaissance

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-22+-green.svg)](https://nodejs.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15-black.svg)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg)](https://www.typescriptlang.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED.svg)](https://www.docker.com/)

**WraithJS** is an enterprise-grade, self-hosted security reconnaissance platform engineered to uncover exposed secrets, API keys, credentials, internal endpoints, and attack-surface regressions across client-side JavaScript bundles and source maps.

Built as a high-performance TypeScript monorepo with a decoupled background scan engine, SQLite persistence, real-time Server-Sent Events (SSE), executive PDF report generation, continuous attack surface monitoring, multi-provider AI triage, scoped REST API v1, HMAC-signed webhooks, and Slack alerts.

---

## 🏛️ Architecture Overview

WraithJS is organized as a modular TypeScript monorepo using npm workspaces:

```text
wraithjs-web/
├── apps/
│   ├── web/           # Next.js 15 App Router dashboard, Tailwind CSS, REST API v1
│   └── worker/        # Background scan engine, concurrent job runner, cron scheduler
├── packages/
│   ├── db/            # Prisma ORM schema, migrations, and SQLite persistence
│   ├── shared/        # Crypto (Argon2id, AES-256-GCM, HMAC), rate limiting, AI adapters
│   └── rules/         # Rule pack engine with optimized PCRE/JS regex pattern compilation
├── cli/               # Modern command-line client connecting to /api/v1
├── test-fixtures/     # Synthetic test server for zero false-positive validation
├── docker-compose.yml # Container deployment for Web + Worker with shared SQLite volume
└── wraithjs.config.yaml # Scanning caps, rate limits, and operational presets
```

---

## ✨ Key Features

### 🔍 Advanced Secret & Key Detection
- **High-Performance Detection Rules**: Pre-compiled rule packs in `packages/rules/rules/` matching cloud credentials (AWS, Google Cloud, Azure), SaaS tokens (Stripe, GitHub, Slack), and an **optimized generic secret key pattern** covering 150+ token/credential keywords with ~1.6 ms scan execution over 1+ MB bundles.
- **Shannon Entropy Analysis**: Multi-stage entropy scoring identifying random high-entropy strings, secrets, and private tokens.
- **Strict Redaction (Rule #4)**: All secrets are masked by default everywhere in the UI, PDF reports, webhooks, and CLI (`AKIA****************1234`). Full values are encrypted at rest with AES-256-GCM and only revealable on-demand by authenticated admins.

### 🌐 Smart Crawling & Headless Playwright Recon
- **Concurrent Static Crawler**: 4-worker concurrent pool with bounded timeouts (3,500 ms) and automated circuit breakers to prevent hangs on slow or hostile CDN networks.
- **Deep Dynamic Crawling**: Headless Chromium (Playwright) rendering SPAs, executing client-side routing, intercepting runtime network requests, and simulating user interactions to trigger lazy-loaded JavaScript chunks and dynamic `import()` modules.
- **WAF Fingerprinting**: Automatic detection of Cloudflare, AWS WAF, Akamai, Imperva, and Fastly with polite request pacing to prevent blocking.
- **Source Map Resolution**: Recursively detects `.map` files, reconstructing original TypeScript and React file paths and exact line locations.

### 📊 Attack Surface Monitoring & Regression Tracking
- **Automated Surveillance**: Cron-style scheduled re-scans at customizable intervals (`1h`, `6h`, `12h`, `24h`, `7d`).
- **Concurrent Queue Processor**: Worker engine executes up to 2 jobs simultaneously (`MAX_CONCURRENT_JOBS = 2`) with atomic claiming and automatic recovery of stranded/interrupted scans on restart.
- **Regression Diff Engine**: Computes exact deltas between consecutive runs (`+N New`, `-M Resolved`, `Unchanged`).
- **Interactive Diff Inspection**: Dedicated inspection modal showing newly exposed versus resolved secrets with side-by-side location context.
- **Live State Feedback**: Clear, real-time status indicators (`Check Now`, `Scanning...`, `Queued...`, `[Running (Live)]`) with auto-refreshing polling.

### 🤖 Multi-Provider AI Triage (Offline-Safe)
- Enrich findings with AI-generated risk impact explanations, exploitation scenarios, and tailored remediation steps.
- **Ghost AI Mode**: Deobfuscates minified or packed JavaScript surrounding identified secrets.
- **Supported Providers**: Ollama (100% offline & local), OpenAI, Anthropic, Google Gemini, Grok (xAI), and OpenRouter.

### 📑 Executive PDF Security Reports
- Vector-rendered executive security reports generated via headless Chromium.
- Includes severity breakdowns, executive summaries, host inventories, masked evidence snippets, and actionable remediation advice.

### 🔌 Developer Integration: REST API v1, CLI & Webhooks
- **REST API v1**: Complete programmatic control secured via scoped API keys with server-enforced sliding-window rate limits (60/min, 1,000/day).
- **CLI Client**: Full-featured command-line interface (`wraithjs scan`, `wraithjs scans`, `wraithjs depcheck`).
- **Dependency Confusion Checker**: Safe, detection-only checks against public package registries to flag hijackable internal package names.
- **HMAC-Signed Webhooks**: Deliver scan event notifications (`scan.completed`, `scan.failed`) with cryptographic HMAC signatures, automated delivery logging, and test pings.
- **Slack Alerts**: Native Slack Block Kit card notifications for completed scans and detected deltas.

---

## 🔒 Security Hard Gates

WraithJS strictly enforces enterprise security and ethical reconnaissance boundaries:
1. **Authorized Scope Only**: Strictly designed for security assessments against systems you own or have explicit written permission to test.
2. **Detection-Only, Never Exploitation**: WraithJS never tests found credentials, never executes backend commands, and never performs aggressive WAF evasion.
3. **Redacted by Default Everywhere**: Plaintext secrets are never stored unencrypted or rendered unmasked in logs, reports, or dashboards.
4. **Argon2id Authentication**: Admin access is guarded by state-of-the-art Argon2id password hashing and signed HTTP-only cookies.
5. **AES-256-GCM Encryption at Rest**: Webhook signing secrets, AI provider API keys, and raw finding values are encrypted with authenticated AES-256-GCM.
6. **One-Time Secret Display**: API keys are shown exactly once upon generation; only their SHA-256 hash is persisted.
7. **Offline-Capable Core**: All scanning, AST parsing, regex pattern matching, entropy analysis, and WAF fingerprinting operate 100% offline with zero external dependencies.

---

## 🚀 Quickstart with Docker Compose

The recommended production deployment method uses Docker Compose:

### 1. Clone & Configure Environment
```bash
git clone https://github.com/imron88/wraithjs.git
cd wraithjs

# Copy environment template
cp .env.example .env
```

### 2. Configure `.env`
Generate cryptographic secrets:
```bash
# Generate session secret:
openssl rand -base64 32

# Generate 64-hex-character AES-256-GCM encryption key:
openssl rand -hex 32
```

Update `.env`:
```env
PORT=3000
DATABASE_URL="file:/data/wraithjs.db"
SESSION_SECRET="your_generated_session_secret"
APP_ENCRYPTION_KEY="your_64_hex_character_encryption_key"
ADMIN_EMAIL="admin@wraithjs.local"
ADMIN_PASSWORD="your_strong_admin_password"
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium
```

### 3. Launch Services
```bash
docker compose up -d --build
```

Access the dashboard at **`http://localhost:3000`** and log in with your configured admin credentials.

---

## 💻 Manual Local Development Setup

### Prerequisites
- **Node.js** >= 20.0.0 (v22 LTS recommended)
- **npm** >= 10.0.0

### Step-by-Step Setup

```bash
# 1. Install all dependencies across all workspaces
npm install

# 2. Configure environment variables
cp .env.example .env

# 3. Synchronize database schema and seed initial admin account
npm run db:push
npm run db:seed

# 4. Build all shared libraries and packages
npm run build

# 5. Start development servers:
# Start both Web Dashboard and Worker concurrently:
npm run dev:all

# OR start individually in separate terminals:
# Terminal 1: Web Dashboard (Next.js 15)
npm run dev --workspace=@wraithjs/web

# Terminal 2: Background Scan Worker
npm run dev --workspace=@wraithjs/worker
```

The Web Dashboard will be available at `http://localhost:3000`.

---

## 🖥️ CLI Client Usage

The WraithJS CLI interacts with the backend platform via the REST API v1:

```bash
# 1. Build CLI package
npm run build --workspace=cli

# 2. Link CLI globally
npm link --workspace=cli

# 3. Configure connection credentials
export WRAITHJS_API_URL="http://localhost:3000"
export WRAITHJS_API_KEY="wrth_your_api_key_from_settings_page"

# 4. Start a scan against an authorized target
wraithjs scan https://target.example.com --mode domain

# 5. Run a deep scan with Playwright headless browser
wraithjs scan https://target.example.com --mode deep

# 6. List recent scan executions
wraithjs scans --limit 10

# 7. Check npm dependencies for Dependency Confusion risks
wraithjs depcheck express @my-internal-org/auth-client
```

---

## 📡 REST API v1 Reference

All `/api/v1/*` requests require an API key passed in the `Authorization` header:
```http
Authorization: Bearer wrth_your_api_key
```

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/scans` | Dispatch a new scan (`target`, `mode`, `ports`) |
| `GET` | `/api/v1/scans` | List historical scans with status and finding metrics |
| `GET` | `/api/v1/scans/:id` | Retrieve detailed status, host breakdown, and masked findings |
| `GET` | `/api/v1/scans/:id/findings` | Query scan findings filtered by `severity`, `category`, and `status` |
| `GET` | `/api/v1/findings` | Global search across all historical findings |
| `POST` | `/api/v1/depcheck` | Verify package names against public registries for Dependency Confusion |

---

## 🧪 Testing & Verification

WraithJS includes dedicated test suites for unit logic and end-to-end Definition of Done validations:

```bash
# Run unit tests (cryptography, diff calculation, rate limiting, HMAC webhooks):
npm run test --workspace=@wraithjs/shared

# Run monorepo type-checking and build verification:
npm run build

# Run end-to-end architectural test suites:
node test-phase10-dod.mjs   # REST API & Dependency Confusion verification
node test-phase11-dod.mjs   # Webhooks & Slack alerts verification
node test-phase12-dod.mjs   # Comprehensive production readiness verification
```

---

## 📄 License

WraithJS is released under the **MIT License**. Engineered for defensive security operations, attack-surface management, and authorized reconnaissance.
