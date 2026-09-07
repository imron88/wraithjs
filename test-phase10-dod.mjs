import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import { hashApiKey, resetAllRateLimits } from "@wraithjs/shared";
import { processNextJob } from "./apps/worker/dist/index.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const FIXTURE_PORT = 3097;

async function runPhase10DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 10 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  let fixture = null;

  try {
    // Clear rate limit state from any previous run
    resetAllRateLimits();

    // 1. Authenticate admin user (for internal API key management)
    console.log("[1/9] Authenticating admin user...");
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
    console.log("       ✓ Authenticated successfully");

    // 2. Create API Key (Rule #7 — plaintext shown once, hash stored)
    console.log("[2/9] Creating API key (Rule #7: plaintext shown once, hash stored)...");
    const createKeyRes = await fetch(`${BASE_URL}/api/internal/api-keys`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({ name: "Phase 10 Test Key" }),
    });
    assert.equal(createKeyRes.status, 201, "Create API key should return 201");
    const createKeyData = await createKeyRes.json();
    assert.ok(createKeyData.success);
    assert.ok(createKeyData.key, "Plaintext key must be returned once");
    assert.ok(createKeyData.key.startsWith("wrth_"), "Key must start with wrth_");

    const plaintextKey = createKeyData.key;
    const keyId = createKeyData.apiKey.id;

    // Verify hash is stored in DB (not plaintext)
    const dbKey = await prisma.apiKey.findUnique({ where: { id: keyId } });
    assert.ok(dbKey, "API key must exist in DB");
    assert.equal(dbKey.hashedKey, hashApiKey(plaintextKey), "DB must store SHA-256 hash");
    assert.ok(!dbKey.hashedKey.includes("wrth_"), "Hash must not contain plaintext prefix");

    // Verify GET doesn't return plaintext
    const listKeysRes = await fetch(`${BASE_URL}/api/internal/api-keys`, {
      headers: { Cookie: sessionCookie },
    });
    const listKeysData = await listKeysRes.json();
    const keyStr = JSON.stringify(listKeysData);
    assert.ok(!keyStr.includes(plaintextKey), "List response must NEVER include plaintext key");
    console.log("       ✓ API key created, plaintext returned once, hash stored, never leaked in list");

    // 3. Start fixture server
    console.log(`[3/9] Starting fixture server on port ${FIXTURE_PORT}...`);
    fixture = await createFixtureServer(FIXTURE_PORT);
    console.log(`       ✓ Fixture server running at http://127.0.0.1:${FIXTURE_PORT}`);

    // 4. REST API v1: Create scan, poll, get findings via API key
    console.log("[4/9] Testing /api/v1 scan lifecycle (create → poll → findings)...");
    const authHeader = { Authorization: `Bearer ${plaintextKey}`, "Content-Type": "application/json" };

    // Create scan
    const v1CreateRes = await fetch(`${BASE_URL}/api/v1/scans`, {
      method: "POST",
      headers: authHeader,
      body: JSON.stringify({ target: `http://127.0.0.1:${FIXTURE_PORT}`, mode: "domain", ports: `${FIXTURE_PORT}` }),
    });
    assert.equal(v1CreateRes.status, 201, "v1 scan create should return 201");
    const v1CreateData = await v1CreateRes.json();
    assert.ok(v1CreateData.success);
    const v1ScanId = v1CreateData.data.scanId;

    // Verify rate limit headers
    assert.ok(v1CreateRes.headers.get("X-RateLimit-Limit"), "Must include X-RateLimit-Limit header");
    assert.ok(v1CreateRes.headers.get("X-RateLimit-Remaining") !== null, "Must include X-RateLimit-Remaining header");
    assert.ok(v1CreateRes.headers.get("X-RateLimit-Reset"), "Must include X-RateLimit-Reset header");
    console.log(`       ✓ Scan created: ${v1ScanId} with rate limit headers`);

    // Process scan
    const jobRan = await processNextJob();
    assert.equal(jobRan, true, "Worker should process scan job");

    // Get scan details
    const v1DetailRes = await fetch(`${BASE_URL}/api/v1/scans/${v1ScanId}`, {
      headers: authHeader,
    });
    assert.equal(v1DetailRes.status, 200);
    const v1DetailData = await v1DetailRes.json();
    assert.equal(v1DetailData.data.status, "completed");
    assert.ok(v1DetailData.data.findings.length > 0, "Should have findings");
    console.log(`       ✓ Scan completed with ${v1DetailData.data.findings.length} findings`);

    // Get findings for scan
    const v1FindingsRes = await fetch(`${BASE_URL}/api/v1/scans/${v1ScanId}/findings`, {
      headers: authHeader,
    });
    assert.equal(v1FindingsRes.status, 200);
    const v1FindingsData = await v1FindingsRes.json();
    assert.ok(v1FindingsData.data.length > 0, "Findings endpoint should return results");
    assert.ok(v1FindingsData.pagination, "Should include pagination");
    console.log(`       ✓ Findings endpoint returned ${v1FindingsData.data.length} findings with pagination`);

    // List scans
    const v1ListRes = await fetch(`${BASE_URL}/api/v1/scans?limit=5`, {
      headers: authHeader,
    });
    assert.equal(v1ListRes.status, 200);
    const v1ListData = await v1ListRes.json();
    assert.ok(v1ListData.data.length > 0, "Should list scans");
    assert.ok(v1ListData.pagination, "Should include pagination");
    console.log(`       ✓ List scans: ${v1ListData.data.length} results with pagination`);

    // Global findings
    const v1AllFindingsRes = await fetch(`${BASE_URL}/api/v1/findings?limit=5`, {
      headers: authHeader,
    });
    assert.equal(v1AllFindingsRes.status, 200);
    const v1AllFindingsData = await v1AllFindingsRes.json();
    assert.ok(v1AllFindingsData.data.length > 0);
    console.log("       ✓ Global findings endpoint working");

    // 5. Rate Limiting (Rule #9 — server-enforced 429)
    console.log("[5/9] Testing server-enforced rate limiting (Rule #9)...");

    // Create a second API key with very low limits for testing
    const rlKeyRes = await fetch(`${BASE_URL}/api/internal/api-keys`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({ name: "Rate Limit Test Key" }),
    });
    const rlKeyData = await rlKeyRes.json();
    const rlKey = rlKeyData.key;
    const rlKeyId = rlKeyData.apiKey.id;

    // Override rate limit in DB to very low (2/min for testing)
    await prisma.apiKey.update({
      where: { id: rlKeyId },
      data: { rateLimitPerMin: 2, rateLimitPerDay: 100 },
    });

    const rlHeader = { Authorization: `Bearer ${rlKey}`, "Content-Type": "application/json" };

    // Make 2 allowed requests
    for (let i = 0; i < 2; i++) {
      const r = await fetch(`${BASE_URL}/api/v1/scans?limit=1`, { headers: rlHeader });
      assert.equal(r.status, 200, `Request ${i + 1} should succeed`);
    }

    // 3rd request should be rate-limited
    const blockedRes = await fetch(`${BASE_URL}/api/v1/scans?limit=1`, { headers: rlHeader });
    assert.equal(blockedRes.status, 429, "Exceeding rate limit must return 429");
    assert.ok(blockedRes.headers.get("Retry-After"), "429 response must include Retry-After header");
    assert.ok(blockedRes.headers.get("X-RateLimit-Remaining") === "0", "Remaining must be 0");
    const blockedBody = await blockedRes.json();
    assert.ok(blockedBody.error.includes("Rate limit"), "Error message should mention rate limit");
    console.log(`       ✓ 429 returned with Retry-After: ${blockedRes.headers.get("Retry-After")}s`);

    // 6. Auth rejection tests
    console.log("[6/9] Testing auth rejection (no key, bad key, revoked key)...");

    // No auth header
    const noAuthRes = await fetch(`${BASE_URL}/api/v1/scans`);
    assert.equal(noAuthRes.status, 401, "No auth should return 401");

    // Bad key
    const badKeyRes = await fetch(`${BASE_URL}/api/v1/scans`, {
      headers: { Authorization: "Bearer wrth_invalid_key_here" },
    });
    assert.equal(badKeyRes.status, 401, "Bad key should return 401");

    // Revoke key and retry
    await fetch(`${BASE_URL}/api/internal/api-keys/${rlKeyId}`, {
      method: "DELETE",
      headers: { Cookie: sessionCookie },
    });

    // Clear rate limit so we're testing revocation, not rate limit
    resetAllRateLimits();

    const revokedRes = await fetch(`${BASE_URL}/api/v1/scans`, {
      headers: { Authorization: `Bearer ${rlKey}` },
    });
    assert.equal(revokedRes.status, 401, "Revoked key should return 401");
    const revokedBody = await revokedRes.json();
    assert.ok(revokedBody.error.includes("revoked"), "Error should mention revoked");
    console.log("       ✓ 401 for: no key, bad key, and revoked key");

    // 7. Dependency Confusion check
    console.log("[7/9] Testing Dependency Confusion check endpoint...");

    // Check a known-public package (express)
    const depPublicRes = await fetch(`${BASE_URL}/api/v1/depcheck`, {
      method: "POST",
      headers: authHeader,
      body: JSON.stringify({ packageName: "express" }),
    });
    assert.equal(depPublicRes.status, 200);
    const depPublicData = await depPublicRes.json();
    assert.equal(depPublicData.data.existsOnPublicRegistry, true);
    assert.equal(depPublicData.data.isVulnerable, false);
    console.log("       ✓ Public package 'express': exists, not vulnerable");

    // Check a known-private/fake package name
    const depPrivateRes = await fetch(`${BASE_URL}/api/v1/depcheck`, {
      method: "POST",
      headers: authHeader,
      body: JSON.stringify({ packageName: "wraithjs-internal-super-private-pkg-999" }),
    });
    assert.equal(depPrivateRes.status, 200);
    const depPrivateData = await depPrivateRes.json();
    assert.equal(depPrivateData.data.existsOnPublicRegistry, false);
    assert.equal(depPrivateData.data.isVulnerable, true);
    console.log("       ✓ Private package 'wraithjs-internal-super-private-pkg-999': not on npm, flagged vulnerable");

    // Batch check
    const depBatchRes = await fetch(`${BASE_URL}/api/v1/depcheck`, {
      method: "POST",
      headers: authHeader,
      body: JSON.stringify({ packages: ["express", "wraithjs-internal-nonexistent-pkg-abc"] }),
    });
    assert.equal(depBatchRes.status, 200);
    const depBatchData = await depBatchRes.json();
    assert.equal(depBatchData.data.total, 2);
    assert.equal(depBatchData.data.vulnerable, 1);
    console.log("       ✓ Batch check: 2 packages, 1 vulnerable");

    // 8. Session auth must NOT work on /api/v1
    console.log("[8/9] Verifying session cookie cannot access /api/v1 routes...");
    const sessionV1Res = await fetch(`${BASE_URL}/api/v1/scans`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(sessionV1Res.status, 401, "Session cookie must NOT authenticate v1 routes");
    console.log("       ✓ Session cookie correctly rejected on /api/v1");

    // 9. Public API key management aliases
    console.log("[9/9] Verifying public API route aliases...");
    const pubKeysRes = await fetch(`${BASE_URL}/api/api-keys`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(pubKeysRes.status, 200, "/api/api-keys alias must work");
    console.log("       ✓ Public API key management alias verified");

    console.log("\n>>> ALL PHASE 10 DEFINITION OF DONE CHECKS PASSED! <<<");
  } finally {
    if (fixture?.server) {
      fixture.server.close();
    }
    await prisma.$disconnect();
  }
}

runPhase10DodVerification().catch((err) => {
  console.error("\n❌ Phase 10 Verification Failed:", err);
  process.exit(1);
});
