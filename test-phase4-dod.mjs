import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import { processNextJob } from "./apps/worker/dist/index.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const FIXTURE_PORT = 3091;

async function runPhase4DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 4 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  // 1. Start fixture server on port 3099 in Version 1
  console.log("[1/8] Starting local fixture server on port 3099 (Version 1)...");
  const fixture = await createFixtureServer(FIXTURE_PORT);
  fixture.setVersion(1);
  console.log(`      ✓ Fixture server running on http://127.0.0.1:${FIXTURE_PORT} [v1]`);

  // Ensure clean baseline state for test target
  await prisma.target.deleteMany({ where: { value: `http://127.0.0.1:${FIXTURE_PORT}` } });

  try {
    // 2. Authenticate admin user
    console.log("[2/8] Authenticating admin user to obtain session cookie...");
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "admin@wraithjs.local",
        password: "wraithjs_admin_password_change_me",
      }),
    });

    assert.equal(loginRes.status, 200, "Login should succeed with 200");
    const setCookie = loginRes.headers.get("set-cookie");
    assert.ok(setCookie?.includes("wraith_session="), "Expected wraith_session cookie");
    const sessionCookie = setCookie.split(";")[0];
    console.log("      ✓ Authenticated successfully with signed session cookie");

    // 3. Launch Scan #1 against fixture (Version 1 Baseline)
    console.log("[3/8] Launching Scan #1 (Baseline) against fixture...");
    const targetUrl = `http://127.0.0.1:${FIXTURE_PORT}`;
    const scan1Res = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        target: targetUrl,
        mode: "domain",
        ports: `${FIXTURE_PORT}`,
      }),
    });

    assert.equal(scan1Res.status, 201, `Scan #1 launch failed: HTTP ${scan1Res.status}`);
    const { scanId: scan1Id } = await scan1Res.json();
    console.log(`      ✓ Scan #1 created with ID: ${scan1Id}`);

    // Process job with worker
    const job1Processed = await processNextJob();
    assert.equal(job1Processed, true, "Worker should process Scan #1 job");

    const scan1Record = await prisma.scan.findUnique({
      where: { id: scan1Id },
      include: { findings: true },
    });
    assert.equal(scan1Record.status, "completed");
    assert.equal(scan1Record.findings.length, 4, "Expected 4 initial baseline findings");
    console.log(`      ✓ Scan #1 completed with ${scan1Record.findings.length} findings (Baseline)`);

    // 4. Verify History API for baseline scan
    console.log("[4/8] Querying GET /api/internal/history for baseline status...");
    const history1Res = await fetch(`${BASE_URL}/api/internal/history`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(history1Res.status, 200);
    const history1Data = await history1Res.json();
    assert.ok(history1Data.targets.length > 0, "Expected targets in history");

    const targetGroup1 = history1Data.targets.find((t) => t.value === targetUrl);
    assert.ok(targetGroup1, `Target ${targetUrl} should exist in history`);
    const historyScan1 = targetGroup1.scans.find((s) => s.id === scan1Id);
    assert.ok(historyScan1, "Scan #1 should exist in target history");
    assert.equal(historyScan1.isBaseline, true, "Scan #1 must be marked isBaseline");
    assert.equal(historyScan1.delta.newCount, 4, "Baseline scan delta newCount must equal findings count");
    assert.equal(historyScan1.delta.resolvedCount, 0, "Baseline scan delta resolvedCount must be 0");
    console.log("      ✓ Baseline scan accurately recorded with delta counts in history");

    // 5. Mutate fixture server to Version 2 (add GitHub token, remove Google API key)
    console.log("[5/8] Mutating fixture server to Version 2 (+GitHub Token, -Google API Key)...");
    fixture.setVersion(2);
    assert.equal(fixture.getVersion(), 2);
    console.log("      ✓ Fixture bundle updated to Version 2");

    // 6. Launch Scan #2 against the same target
    console.log("[6/8] Launching Scan #2 against the same target to capture regression diff...");
    const scan2Res = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        target: targetUrl,
        mode: "domain",
        ports: `${FIXTURE_PORT}`,
      }),
    });

    assert.equal(scan2Res.status, 201, `Scan #2 launch failed: HTTP ${scan2Res.status}`);
    const { scanId: scan2Id } = await scan2Res.json();
    console.log(`      ✓ Scan #2 created with ID: ${scan2Id}`);

    // Process job with worker
    const job2Processed = await processNextJob();
    assert.equal(job2Processed, true, "Worker should process Scan #2 job");

    const scan2Record = await prisma.scan.findUnique({
      where: { id: scan2Id },
      include: { findings: true },
    });
    assert.equal(scan2Record.status, "completed");
    assert.equal(scan2Record.findings.length, 4, "Scan #2 should have 4 findings");
    console.log(`      ✓ Scan #2 completed with ${scan2Record.findings.length} findings`);

    // 7. Verify Scan Diff API: GET /api/internal/scans/[id]/diff
    console.log("[7/8] Verifying Diff API: GET /api/internal/scans/[id]/diff...");
    const diffRes = await fetch(`${BASE_URL}/api/internal/scans/${scan2Id}/diff`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(diffRes.status, 200, `Diff API failed: HTTP ${diffRes.status}`);
    const diffData = await diffRes.json();

    console.log("      Diff results:", JSON.stringify(diffData.delta));
    assert.equal(diffData.isBaseline, false, "Scan #2 should not be baseline");
    assert.equal(diffData.previousScan.id, scan1Id, "Preceding scan should be Scan #1");

    // Exact Definition of Done Assertions:
    assert.equal(diffData.delta.newCount, 1, "Expected exactly 1 new finding in Scan #2");
    assert.equal(diffData.delta.resolvedCount, 1, "Expected exactly 1 resolved finding in Scan #2");
    assert.equal(diffData.delta.unchangedCount, 3, "Expected exactly 3 unchanged findings");

    // Verify finding categories
    assert.equal(diffData.newFindings.length, 1);
    assert.equal(diffData.newFindings[0].category, "VCS SaaS", "New finding should be GitHub Token");
    assert.ok(diffData.newFindings[0].redactedValue.startsWith("ghp_"), "New finding should match GitHub prefix");

    assert.equal(diffData.resolvedFindings.length, 1);
    assert.equal(diffData.resolvedFindings[0].category, "Cloud Keys", "Resolved finding should be Google Key");
    assert.ok(diffData.resolvedFindings[0].redactedValue.startsWith("AIza"), "Resolved finding should match Google key prefix");

    assert.equal(diffData.unchangedFindings.length, 3);
    const unchangedCategories = diffData.unchangedFindings.map((f) => f.category).sort();
    assert.deepEqual(unchangedCategories, ["Cloud Keys", "Hidden Endpoint", "Payment SaaS"].sort());
    console.log("      ✓ Exact diff verified: +1 New (GitHub), -1 Resolved (Google), 3 Unchanged (Stripe, AWS, Endpoint)");

    // 8. Verify History UI page rendering & public route aliases
    console.log("[8/8] Verifying History UI and public API aliases...");
    const pageRes = await fetch(`${BASE_URL}/history`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(pageRes.status, 200, "GET /history should return HTTP 200");
    const pageHtml = await pageRes.text();
    assert.ok(pageHtml.includes("Scan History"), "History page should render Scan History header");

    const publicAliasRes = await fetch(`${BASE_URL}/api/history`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(publicAliasRes.status, 200, "Public alias GET /api/history should return 200");

    const publicDiffRes = await fetch(`${BASE_URL}/api/scans/${scan2Id}/diff`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(publicDiffRes.status, 200, "Public alias GET /api/scans/[id]/diff should return 200");

    console.log("      ✓ History UI page rendered successfully (HTTP 200)");
    console.log("      ✓ Public API aliases verified successfully");

    console.log("\n>>> ALL PHASE 4 DEFINITION OF DONE CHECKS PASSED! <<<\n");
  } finally {
    await fixture.close();
  }
}

runPhase4DodVerification().catch((err) => {
  console.error("\n❌ Phase 4 Verification Failed:", err);
  process.exit(1);
});
