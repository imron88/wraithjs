import http from "node:http";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { prisma } from "@wraithjs/db";
import {
  decryptData,
  hashApiKey,
  verifyWebhookSignature,
  resetAllRateLimits,
} from "@wraithjs/shared";
import { processNextJob, updateHeartbeat } from "./apps/worker/dist/index.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const FIXTURE_PORT = 3097;
const MOCK_RECEIVER_PORT = 3098;

async function runPhase12DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 12 Definition of Done (DoD) & Final Security Suite ===");
  console.log("==========================================================");

  let fixture = null;
  let mockReceiver = null;
  const receivedWebhooks = [];

  try {
    resetAllRateLimits();

    // --------------------------------------------------------------------------
    // [1/11] Security Hardening: HTTP Security Headers
    // --------------------------------------------------------------------------
    console.log("[1/11] Verifying HTTP Security Headers on web responses...");
    const rootRes = await fetch(`${BASE_URL}/login`);
    const headers = rootRes.headers;

    assert.equal(headers.get("x-frame-options"), "DENY", "X-Frame-Options must be DENY");
    assert.equal(headers.get("x-content-type-options"), "nosniff", "X-Content-Type-Options must be nosniff");
    assert.ok(headers.get("strict-transport-security"), "Strict-Transport-Security must be present");
    assert.ok(headers.get("referrer-policy")?.includes("strict-origin"), "Referrer-Policy must be set");
    assert.ok(headers.get("permissions-policy")?.includes("camera=()"), "Permissions-Policy must be set");
    console.log("       ✓ Security Headers verified (HSTS, DENY, nosniff, Referrer, Permissions)");

    // --------------------------------------------------------------------------
    // [2/11] Hard Gate Rule #6: Single-Admin Authentication & Argon2id
    // --------------------------------------------------------------------------
    console.log("[2/11] Verifying Rule #6: Authentication & Argon2id Password Hashing...");
    // Unauthenticated access must redirect or reject
    const unauthRes = await fetch(`${BASE_URL}/history`, { redirect: "manual" });
    assert.ok(
      unauthRes.status === 307 || unauthRes.status === 302 || unauthRes.status === 401,
      "Unauthenticated request must be redirected or rejected"
    );

    // Verify admin password hash in DB is Argon2id
    const adminUser = await prisma.user.findFirst({ where: { email: "admin@wraithjs.local" } });
    assert.ok(adminUser, "Admin user must exist in DB");
    assert.ok(adminUser.passwordHash.startsWith("$argon2id$"), "Password must be hashed with Argon2id");

    // Authenticate admin user
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "admin@wraithjs.local",
        password: "wraithjs_admin_password_change_me",
      }),
    });
    assert.equal(loginRes.status, 200, "Login must succeed");
    const setCookie = loginRes.headers.get("set-cookie");
    assert.ok(setCookie?.includes("wraith_session="), "Must set signed session cookie");
    const sessionCookie = setCookie.split(";")[0];
    console.log("       ✓ Rule #6 Verified: Argon2id password hash, signed session cookie, auth protection");

    // --------------------------------------------------------------------------
    // [3/11] Hard Gate Rule #7 & #10: API Keys, Webhook Secrets & HMAC Signing
    // --------------------------------------------------------------------------
    console.log("[3/11] Verifying Rule #7 & Rule #10: One-time plaintext display & HMAC signatures...");
    // Create API Key
    const apiKeyRes = await fetch(`${BASE_URL}/api/internal/api-keys`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({ name: "Phase 12 Master Key" }),
    });
    assert.equal(apiKeyRes.status, 201);
    const apiKeyData = await apiKeyRes.json();
    const plaintextApiKey = apiKeyData.key;
    assert.ok(plaintextApiKey.startsWith("wrth_"), "API key must have wrth_ prefix");

    // Verify DB stores only SHA-256 hash
    const dbApiKey = await prisma.apiKey.findUnique({ where: { id: apiKeyData.apiKey.id } });
    assert.equal(dbApiKey.hashedKey, hashApiKey(plaintextApiKey), "DB must store SHA-256 hash of API key");

    // Setup Mock Webhook Receiver
    mockReceiver = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const rawBody = Buffer.concat(chunks).toString("utf8");
      receivedWebhooks.push({ headers: req.headers, rawBody, json: JSON.parse(rawBody) });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise((resolve) => mockReceiver.listen(MOCK_RECEIVER_PORT, resolve));

    // Clear old test webhooks
    await prisma.webhook.deleteMany({});
    await prisma.webhookDelivery.deleteMany({});

    // Create Webhook
    const createWhRes = await fetch(`${BASE_URL}/api/internal/webhooks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        name: "Phase 12 Audit Webhook",
        url: `http://127.0.0.1:${MOCK_RECEIVER_PORT}/webhook`,
        events: "scan.completed",
      }),
    });
    assert.equal(createWhRes.status, 201);
    const createWhData = await createWhRes.json();
    const plaintextWebhookSecret = createWhData.secret;
    assert.equal(plaintextWebhookSecret.length, 64, "Webhook secret must be 64 hex characters");

    // Verify DB stores secret encrypted at rest
    const dbWh = await prisma.webhook.findUnique({ where: { id: createWhData.data.id } });
    assert.notEqual(dbWh.encryptedSecret, plaintextWebhookSecret, "Secret must NOT be plaintext in DB");
    assert.equal(decryptData(dbWh.encryptedSecret), plaintextWebhookSecret, "Decrypted secret matches plaintext");
    console.log("       ✓ Rule #7 Verified: Plaintext secrets shown once, hashed/encrypted in database");

    // --------------------------------------------------------------------------
    // [4/11] Hard Gate Rule #8: AI Provider Keys Encrypted at Rest
    // --------------------------------------------------------------------------
    console.log("[4/11] Verifying Rule #8: AI Provider Keys Encrypted at Rest via AES-256-GCM...");
    const testAiKey = "sk-test-byo-provider-key-123456789";
    const saveAiRes = await fetch(`${BASE_URL}/api/internal/settings/ai`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        enabled: true,
        provider: "openai",
        model: "gpt-4o-mini",
        apiKey: testAiKey,
        ghostModeEnabled: true,
      }),
    });
    assert.equal(saveAiRes.status, 200);

    const dbAiSetting = await prisma.setting.findUnique({ where: { key: "ai_config" } });
    assert.ok(dbAiSetting?.encryptedValue, "AI config must have encryptedValue");
    assert.notEqual(dbAiSetting.encryptedValue, testAiKey, "Raw AI key must never be stored in plaintext");
    assert.equal(decryptData(dbAiSetting.encryptedValue), testAiKey, "Decrypted AI key matches saved key");
    console.log("       ✓ Rule #8 Verified: AI provider keys encrypted at rest with AES-256-GCM");

    // --------------------------------------------------------------------------
    // [5/11] Hard Gate Rule #9: Server-Enforced Rate Limiting on /api/v1
    // --------------------------------------------------------------------------
    console.log("[5/11] Verifying Rule #9: Server-Enforced Sliding-Window Rate Limiting...");
    const probeKeyRes = await fetch(`${BASE_URL}/api/internal/api-keys`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({ name: "Rate Limit Probe Key" }),
    });
    assert.equal(probeKeyRes.status, 201);
    const probeKeyData = await probeKeyRes.json();
    const probeKey = probeKeyData.key;

    // Hit /api/v1/findings 61 times with probeKey to trip 60/min limit
    let hit429 = false;
    let retryAfterHeader = null;
    for (let i = 0; i < 65; i++) {
      const rateRes = await fetch(`${BASE_URL}/api/v1/findings?limit=1`, {
        headers: { Authorization: `Bearer ${probeKey}` },
      });
      if (rateRes.status === 429) {
        hit429 = true;
        retryAfterHeader = rateRes.headers.get("Retry-After");
        break;
      }
    }
    assert.equal(hit429, true, "Exceeding rate limit must return HTTP 429");
    assert.ok(retryAfterHeader, "HTTP 429 response must include Retry-After header");
    console.log(`       ✓ Rule #9 Verified: HTTP 429 returned when limit exceeded (Retry-After: ${retryAfterHeader}s)`);

    // --------------------------------------------------------------------------
    // [6/11] Start Fixture Server & Execute Full Scan
    // --------------------------------------------------------------------------
    console.log(`[6/11] Starting fixture server on port ${FIXTURE_PORT} & executing scan...`);
    fixture = await createFixtureServer(FIXTURE_PORT);

    const createScanRes = await fetch(`${BASE_URL}/api/v1/scans`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${plaintextApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        target: `http://127.0.0.1:${FIXTURE_PORT}`,
        mode: "domain",
        ports: `${FIXTURE_PORT}`,
      }),
    });
    assert.equal(createScanRes.status, 201);
    const scanData = await createScanRes.json();
    const scanId = scanData.data.scanId;

    // Process in background worker
    const jobRan = await processNextJob();
    assert.equal(jobRan, true, "Worker must claim and process scan job");

    const scanDetailRes = await fetch(`${BASE_URL}/api/v1/scans/${scanId}`, {
      headers: { Authorization: `Bearer ${plaintextApiKey}` },
    });
    const scanDetail = await scanDetailRes.json();
    assert.equal(scanDetail.data.status, "completed", "Scan must complete successfully");
    assert.equal(scanDetail.data.findingsCount, 4, "Must detect planted fixture findings");
    console.log(`       ✓ Full scan completed with ${scanDetail.data.findingsCount} findings detected`);

    // --------------------------------------------------------------------------
    // [7/11] Hard Gate Rule #4: Redacted by Default Everywhere
    // --------------------------------------------------------------------------
    console.log("[7/11] Verifying Rule #4: Redaction by default across all finding values...");
    const findingsRes = await fetch(`${BASE_URL}/api/v1/scans/${scanId}/findings`, {
      headers: { Authorization: `Bearer ${plaintextApiKey}` },
    });
    const findingsData = await findingsRes.json();
    const findingsList = Array.isArray(findingsData.data) ? findingsData.data : findingsData.data.findings;
    for (const f of findingsList) {
      assert.ok(f.redactedValue, "Finding must have redactedValue");
      if (!f.category.toLowerCase().includes("endpoint")) {
        assert.ok(f.redactedValue.includes("*"), "Secret finding must be masked with *");
      }
      assert.equal(f.encryptedValue, undefined, "Encrypted/raw value must never be returned");
    }
    console.log("       ✓ Rule #4 Verified: All finding secrets masked by default");

    // --------------------------------------------------------------------------
    // [8/11] Webhook Delivery & HMAC Signature Verification (Rule #10)
    // --------------------------------------------------------------------------
    console.log("[8/11] Verifying Webhook Delivery & HMAC-SHA256 Signature Verification (Rule #10)...");
    assert.ok(receivedWebhooks.length > 0, "Receiver must have received scan.completed webhook");
    const receivedWh = receivedWebhooks.find((w) => w.json.event === "scan.completed" && w.json.data.scanId === scanId);
    assert.ok(receivedWh, "Completed webhook must be present");

    const sigHeader = receivedWh.headers["x-wraithjs-signature"];
    assert.ok(sigHeader?.startsWith("sha256="), "Must include X-WraithJS-Signature header");
    const isValidSignature = verifyWebhookSignature(receivedWh.rawBody, sigHeader, plaintextWebhookSecret);
    assert.equal(isValidSignature, true, "Webhook HMAC signature must match payload and secret");
    console.log("       ✓ Rule #10 Verified: Webhook payload signed and verified via HMAC-SHA256");

    // --------------------------------------------------------------------------
    // [9/11] Executive PDF Report Generation
    // --------------------------------------------------------------------------
    console.log("[9/11] Verifying Executive PDF Security Report Generation...");
    const pdfRes = await fetch(`${BASE_URL}/api/reports/${scanId}/pdf`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(pdfRes.status, 200, "PDF export should return 200");
    assert.equal(pdfRes.headers.get("content-type"), "application/pdf", "Content-Type must be application/pdf");
    const pdfBuffer = Buffer.from(await pdfRes.arrayBuffer());
    assert.ok(pdfBuffer.length > 1000, "PDF buffer must be non-empty");
    assert.equal(pdfBuffer.slice(0, 4).toString("utf8"), "%PDF", "Must have valid %PDF header");
    console.log(`       ✓ PDF Report verified (${pdfBuffer.length} bytes, valid %PDF binary)`);

    // --------------------------------------------------------------------------
    // [10/11] CLI Wrapper End-to-End Verification
    // --------------------------------------------------------------------------
    console.log("[10/11] Verifying CLI Wrapper against live server...");
    const cliOutput = execSync(
      `node cli/dist/index.js scans --limit 3`,
      {
        env: {
          ...process.env,
          WRAITHJS_API_URL: BASE_URL,
          WRAITHJS_API_KEY: plaintextApiKey,
        },
      }
    ).toString();
    assert.ok(cliOutput.includes("Recent Scans"), "CLI scans output must include Recent Scans header");
    assert.ok(cliOutput.includes(scanId), "CLI scans output must contain recent scan ID");
    console.log("       ✓ CLI Wrapper successfully communicated with REST API v1");

    // --------------------------------------------------------------------------
    // [11/11] Dependency Confusion & Health Check
    // --------------------------------------------------------------------------
    console.log("[11/11] Verifying Dependency Confusion check & System Health endpoint...");
    const depcheckRes = await fetch(`${BASE_URL}/api/v1/depcheck`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${plaintextApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ packages: ["express", "wraithjs-corp-internal-fake-pkg-xyz"] }),
    });
    assert.equal(depcheckRes.status, 200);
    const depcheckData = await depcheckRes.json();
    const vuln = depcheckData.data.vulnerable ?? depcheckData.data.summary?.vulnerableCount;
    assert.equal(vuln, 1, "Must detect 1 vulnerable package");

    await updateHeartbeat();
    const healthRes = await fetch(`${BASE_URL}/api/internal/health`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(healthRes.status, 200);
    const healthData = await healthRes.json();
    assert.equal(healthData.status, "healthy", "System health must be healthy");
    assert.equal(healthData.database, "connected");
    assert.equal(healthData.worker, "active");
    console.log("       ✓ Dependency Confusion & System Health endpoints verified");

    console.log("\n==========================================================");
    console.log(">>> ALL PHASE 12 DEFINITION OF DONE CHECKS PASSED! <<<");
    console.log("==========================================================\n");
  } finally {
    if (fixture) await fixture.close();
    if (mockReceiver) mockReceiver.close();
  }
}

runPhase12DodVerification()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error("FATAL: Phase 12 DoD verification failed:", err);
    process.exit(1);
  });
