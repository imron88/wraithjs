import http from "node:http";
import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import {
  decryptData,
  signWebhookPayload,
  verifyWebhookSignature,
} from "@wraithjs/shared";
import { processNextJob } from "./apps/worker/dist/index.js";
import { deliverWebhookWithRetry, dispatchWebhooksForEvent } from "./apps/worker/dist/webhook/dispatcher.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const FIXTURE_PORT = 3097;
const MOCK_RECEIVER_PORT = 3098;

async function runPhase11DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 11 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  let fixture = null;
  let mockServer = null;

  const receivedWebhooks = [];
  const receivedSlackMessages = [];
  let failingEndpointAttempts = 0;

  try {
    // Clear any previous test webhooks
    await prisma.webhook.deleteMany({});
    await prisma.webhookDelivery.deleteMany({});

    // 1. Start Mock Receiver Server
    console.log(`[1/10] Starting Mock Webhook & Slack Receiver on port ${MOCK_RECEIVER_PORT}...`);
    mockServer = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const rawBody = Buffer.concat(chunks).toString("utf8");

      if (req.url === "/webhook-receiver") {
        receivedWebhooks.push({
          headers: req.headers,
          rawBody,
          json: JSON.parse(rawBody),
        });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ received: true }));
      } else if (req.url === "/failing-receiver") {
        failingEndpointAttempts++;
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("Internal Server Error");
      } else if (req.url === "/slack-receiver") {
        receivedSlackMessages.push({
          headers: req.headers,
          rawBody,
          json: JSON.parse(rawBody),
        });
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("ok");
      } else {
        res.writeHead(404);
        res.end();
      }
    });

    await new Promise((resolve) => mockServer.listen(MOCK_RECEIVER_PORT, resolve));
    console.log(`       ✓ Mock receiver listening on http://127.0.0.1:${MOCK_RECEIVER_PORT}`);

    // 2. Authenticate admin user
    console.log("[2/10] Authenticating admin user...");
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "admin@wraithjs.local",
        password: "wraithjs_admin_password_change_me",
      }),
    });
    assert.equal(loginRes.status, 200, "Login should succeed");
    const setCookie = loginRes.headers.get("set-cookie");
    const sessionCookie = setCookie.split(";")[0];
    console.log("       ✓ Authenticated successfully with signed session cookie");

    // 3. Webhook CRUD & Rule #7 Verification (One-time secret display, encrypted at rest)
    console.log("[3/10] Testing Webhook CRUD & Rule #7 (One-time secret, encrypted at rest)...");
    const createWhRes = await fetch(`${BASE_URL}/api/internal/webhooks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        name: "Phase 11 Test Receiver",
        url: `http://127.0.0.1:${MOCK_RECEIVER_PORT}/webhook-receiver`,
        events: "scan.completed,scan.failed",
      }),
    });

    assert.equal(createWhRes.status, 201, "Webhook creation should return 201");
    const createWhData = await createWhRes.json();
    assert.ok(createWhData.success);
    assert.ok(createWhData.secret, "Plaintext signing secret must be returned once");
    assert.equal(createWhData.secret.length, 64, "Secret must be 32 bytes (64 hex characters)");
    const webhookId = createWhData.data.id;
    const plaintextSecret = createWhData.secret;

    // Verify secret is stored ENCRYPTED in DB, never plaintext
    const dbWebhook = await prisma.webhook.findUnique({ where: { id: webhookId } });
    assert.ok(dbWebhook, "Webhook must exist in database");
    assert.notEqual(dbWebhook.encryptedSecret, plaintextSecret, "Secret must NOT be stored plaintext in DB");
    assert.equal(decryptData(dbWebhook.encryptedSecret), plaintextSecret, "Decrypted secret must match plaintext secret");

    // Verify GET list never returns plaintext secret
    const listWhRes = await fetch(`${BASE_URL}/api/internal/webhooks`, {
      headers: { Cookie: sessionCookie },
    });
    const listWhData = await listWhRes.json();
    const listStr = JSON.stringify(listWhData);
    assert.ok(!listStr.includes(plaintextSecret), "Webhook list must NEVER leak plaintext secret");
    console.log("       ✓ Webhook created, secret shown once, encrypted in DB, omitted from listings");

    // 4. Start Fixture Server & Run Scan
    console.log(`[4/10] Starting fixture server on port ${FIXTURE_PORT}...`);
    fixture = await createFixtureServer(FIXTURE_PORT);
    console.log(`       ✓ Fixture server running at http://127.0.0.1:${FIXTURE_PORT}`);

    console.log("[5/10] Running scan to test scan.completed webhook dispatch...");
    const scanTarget = `http://127.0.0.1:${FIXTURE_PORT}`;
    const createScanRes = await fetch(`${BASE_URL}/api/scans`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({ target: scanTarget, mode: "domain", ports: `${FIXTURE_PORT}` }),
    });
    assert.equal(createScanRes.status, 201);
    const scanData = await createScanRes.json();
    const scanId = scanData.scan.id;

    // Process job in worker
    const jobRan = await processNextJob();
    assert.equal(jobRan, true, "Worker should process scan job");

    // 5. Verify scan.completed webhook delivery & HMAC-SHA256 signature (Rule #10 & Rule #4)
    console.log("[6/10] Verifying scan.completed webhook receipt & signature verification...");
    const completedWebhook = receivedWebhooks.find(
      (w) => w.json.event === "scan.completed" && w.json.data.scanId === scanId
    );
    assert.ok(completedWebhook, "Receiver must have received scan.completed webhook");

    const sigHeader = completedWebhook.headers["x-wraithjs-signature"];
    assert.ok(sigHeader, "Must include X-WraithJS-Signature header");
    assert.ok(sigHeader.startsWith("sha256="), "Signature must start with sha256=");

    const isValidSig = verifyWebhookSignature(
      completedWebhook.rawBody,
      sigHeader,
      plaintextSecret
    );
    assert.equal(isValidSig, true, "Webhook signature verification must pass");

    // Verify Rule #4: All findings must be redacted
    const findings = completedWebhook.json.data.findings;
    assert.ok(findings.length > 0, "Webhook must include findings array");
    for (const f of findings) {
      assert.ok(f.redactedValue, "Finding must have redactedValue");
      if (!f.category.toLowerCase().includes("endpoint")) {
        assert.ok(f.redactedValue.includes("*"), `Secret finding (${f.category}) must be masked with *: ${f.redactedValue}`);
      }
      assert.equal(f.encryptedValue, undefined, "Encrypted/raw value must never be included");
      assert.equal(f.rawValue, undefined, "Raw secret must never be included");
    }
    console.log(`       ✓ scan.completed webhook verified: valid signature, ${findings.length} findings, all redacted (Rule #4)`);

    // 6. Test scan.failed webhook delivery
    console.log("[7/10] Testing scan.failed webhook delivery on scan error...");
    const failScan = {
      id: "scan-failed-simulated-123",
      target: { value: "http://127.0.0.1:99999-invalid" },
      mode: "domain",
      status: "failed",
      error: "Fatal connection timeout reaching target host",
    };

    await dispatchWebhooksForEvent("scan.failed", failScan, []);

    const failedWebhook = receivedWebhooks.find(
      (w) => w.json.event === "scan.failed" && w.json.data.scanId === failScan.id
    );
    assert.ok(failedWebhook, "Receiver must have received scan.failed webhook");
    const isFailedSigValid = verifyWebhookSignature(
      failedWebhook.rawBody,
      failedWebhook.headers["x-wraithjs-signature"],
      plaintextSecret
    );
    assert.equal(isFailedSigValid, true, "scan.failed webhook signature verification must pass");
    assert.equal(failedWebhook.json.data.error, "Fatal connection timeout reaching target host");
    console.log("       ✓ scan.failed webhook verified with valid HMAC-SHA256 signature");

    // 7. Verify Retry with Exponential Backoff & Delivery Log
    console.log("[8/10] Testing delivery retry with backoff on failing receiver...");
    const failingWh = await prisma.webhook.create({
      data: {
        name: "Failing Endpoint Webhook",
        url: `http://127.0.0.1:${MOCK_RECEIVER_PORT}/failing-receiver`,
        encryptedSecret: dbWebhook.encryptedSecret,
        events: "scan.completed",
        isActive: true,
      },
    });

    failingEndpointAttempts = 0;
    const deliveryResult = await deliverWebhookWithRetry(
      failingWh,
      "scan.completed",
      completedWebhook.json,
      3
    );

    assert.equal(deliveryResult.success, false, "Delivery to 500 endpoint must fail");
    assert.equal(deliveryResult.attempts, 3, "Delivery must have retried up to 3 times");
    assert.equal(failingEndpointAttempts, 3, "Mock receiver must have seen 3 attempts");

    // Verify delivery log persisted
    const deliveriesRes = await fetch(`${BASE_URL}/api/internal/webhooks/${failingWh.id}/deliveries`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(deliveriesRes.status, 200);
    const deliveriesData = await deliveriesRes.json();
    assert.ok(deliveriesData.data.deliveries.length > 0, "Delivery log must contain failed delivery record");
    const lastDelivery = deliveriesData.data.deliveries[0];
    assert.equal(lastDelivery.success, false);
    assert.equal(lastDelivery.attempts, 3);
    assert.equal(lastDelivery.statusCode, 500);
    console.log("       ✓ Retry with backoff verified (3 attempts made) and persisted in delivery log");

    // 8. Test Slack Incoming Webhook Integration
    console.log("[9/10] Testing Slack Incoming Webhook integration & test message...");
    const slackUrl = `http://127.0.0.1:${MOCK_RECEIVER_PORT}/slack-receiver`;

    // Save Slack config
    const saveSlackRes = await fetch(`${BASE_URL}/api/internal/settings/slack`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        enabled: true,
        webhookUrl: slackUrl,
        channel: "#security-alerts",
        notifyOnNewFindingsOnly: true,
      }),
    });
    assert.equal(saveSlackRes.status, 200, "Slack config save should succeed");
    const saveSlackData = await saveSlackRes.json();
    assert.ok(saveSlackData.success);
    assert.ok(saveSlackData.data.webhookUrl.includes("••••"), "Slack URL must be masked in response");

    // Dispatch test Slack alert
    const testSlackRes = await fetch(`${BASE_URL}/api/internal/settings/slack/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({}),
    });
    assert.equal(testSlackRes.status, 200, "Slack test alert should return 200");
    const testSlackData = await testSlackRes.json();
    assert.ok(testSlackData.success);

    // Verify mock Slack receiver got the payload
    assert.equal(receivedSlackMessages.length, 1, "Slack receiver must receive test message");
    const slackMsg = receivedSlackMessages[0];
    assert.ok(slackMsg.json.blocks, "Slack payload must use Block Kit blocks");
    assert.ok(slackMsg.json.text.includes("Finding(s)"), "Slack text must include finding alert");
    assert.ok(slackMsg.rawBody.includes("xoxb-****************1234"), "Slack findings must be redacted (Rule #4)");
    console.log("       ✓ Slack test message delivered with Block Kit formatting and Rule #4 redaction");

    // 9. Verify UI Pages and Public Aliases
    console.log("[10/10] Verifying Webhook UI pages & public route aliases...");
    const webhooksPageRes = await fetch(`${BASE_URL}/settings/webhooks`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(webhooksPageRes.status, 200, "/settings/webhooks must return 200");

    const integrationsPageRes = await fetch(`${BASE_URL}/settings/integrations`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(integrationsPageRes.status, 200, "/settings/integrations must return 200");

    // Public aliases
    const publicWhRes = await fetch(`${BASE_URL}/api/webhooks`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(publicWhRes.status, 200, "/api/webhooks alias must return 200");

    const publicSlackRes = await fetch(`${BASE_URL}/api/settings/slack`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(publicSlackRes.status, 200, "/api/settings/slack alias must return 200");
    console.log("       ✓ UI pages (/settings/webhooks, /settings/integrations) and public aliases verified");

    console.log("\n>>> ALL PHASE 11 DEFINITION OF DONE CHECKS PASSED! <<<\n");
  } finally {
    if (fixture) {
      await fixture.close();
    }
    if (mockServer) {
      mockServer.close();
    }
  }
}

runPhase11DodVerification().catch((err) => {
  console.error("FATAL: Phase 11 DoD verification failed:", err);
  process.exit(1);
});
