import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import { processNextJob, checkAndQueueMonitoredScans } from "./apps/worker/dist/index.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const FIXTURE_PORT = 3088;

async function runPhase8DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 8 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  let fixture = null;

  try {
    // 1. Authenticate Admin User
    console.log("[1/9] Authenticating admin user to obtain session cookie...");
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

    // 2. Setup Fixture Server (v1)
    console.log("[2/9] Starting fixture server on port 3088 (Version 1)...");
    fixture = await createFixtureServer(FIXTURE_PORT);
    const targetUrl = `http://127.0.0.1:${FIXTURE_PORT}`;
    console.log(`      ✓ Fixture server running at ${targetUrl} [v1]`);

    // 3. Register Monitored Target via POST /api/internal/monitoring
    console.log("[3/9] Registering target for continuous scheduled monitoring...");
    const monitorRes = await fetch(`${BASE_URL}/api/internal/monitoring`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        value: targetUrl,
        interval: "24h",
        mode: "domain",
        ports: `${FIXTURE_PORT}`,
        runBaseline: true,
      }),
    });

    assert.equal(monitorRes.status, 201, `Failed to register monitored target: ${monitorRes.status}`);
    const monitorData = await monitorRes.json();
    assert.ok(monitorData.target?.id, "Expected target.id in response");
    assert.equal(monitorData.target.isMonitored, true);
    assert.equal(monitorData.target.monitoringInterval, "24h");
    assert.ok(monitorData.scanId, "Expected initial baseline scanId");
    assert.ok(monitorData.jobId, "Expected initial baseline jobId");

    const targetId = monitorData.target.id;
    const baselineScanId = monitorData.scanId;
    console.log(`      ✓ Target registered (ID: ${targetId}, Baseline Scan ID: ${baselineScanId})`);

    // 4. Process Initial Baseline Scan
    console.log("[4/9] Processing initial baseline scan in worker...");
    const jobProcessed1 = await processNextJob();
    assert.equal(jobProcessed1, true, "Worker should claim and process baseline scan job");

    const baselineScan = await prisma.scan.findUnique({
      where: { id: baselineScanId },
      include: { findings: true },
    });
    assert.equal(baselineScan.status, "completed");
    assert.equal(baselineScan.findings.length, 4, "Expected 4 planted findings in fixture v1");

    const baselineTarget = await prisma.target.findUnique({ where: { id: targetId } });
    assert.equal(baselineTarget.lastDiffNewCount, 0, "Baseline scan should have 0 new delta findings");
    assert.equal(baselineTarget.lastDiffResolvedCount, 0, "Baseline scan should have 0 resolved findings");
    assert.ok(baselineTarget.lastScannedAt, "lastScannedAt must be populated");
    console.log(`      ✓ Baseline scan completed: 4 findings, delta: 0 new (initial baseline)`);

    // 5. Mutate Fixture to Version 2 (+GitHub Token, -Google Key)
    console.log("[5/9] Mutating fixture server to Version 2 (+GitHub Token, -Google Key)...");
    fixture.setVersion(2);
    console.log("      ✓ Fixture bundle updated to Version 2");

    // 6. Test Automated Scheduler: checkAndQueueMonitoredScans()
    console.log("[6/9] Testing scheduler auto-detection of due target...");
    // Simulate schedule expiration by setting nextRunAt to past
    await prisma.target.update({
      where: { id: targetId },
      data: { nextRunAt: new Date(Date.now() - 5000) },
    });

    const queuedScans = await checkAndQueueMonitoredScans();
    assert.equal(queuedScans.length, 1, "Scheduler should identify and queue exactly 1 due target");
    assert.equal(queuedScans[0].targetId, targetId);

    const scheduledScanId = queuedScans[0].scanId;
    console.log(`      ✓ Scheduler automatically queued scan ${scheduledScanId}`);

    // Verify nextRunAt was automatically pushed forward ~24h
    const targetAfterQueue = await prisma.target.findUnique({ where: { id: targetId } });
    const nextRunMs = new Date(targetAfterQueue.nextRunAt).getTime() - Date.now();
    assert.ok(nextRunMs > 23 * 60 * 60 * 1000, "nextRunAt must be advanced to next 24h interval");
    console.log(`      ✓ Next scheduled run advanced: ${targetAfterQueue.nextRunAt.toISOString()}`);

    // 7. Process Scheduled Scan & Verify Automatic Delta Calculation
    console.log("[7/9] Processing scheduled scan & asserting automatic diff calculation...");
    const jobProcessed2 = await processNextJob();
    assert.equal(jobProcessed2, true, "Worker should process scheduled scan job");

    const scheduledScan = await prisma.scan.findUnique({
      where: { id: scheduledScanId },
      include: { findings: true },
    });
    assert.equal(scheduledScan.status, "completed");

    // Check target delta tracking fields
    const targetAfterDiff = await prisma.target.findUnique({ where: { id: targetId } });
    assert.equal(targetAfterDiff.lastDiffNewCount, 1, "Expected exactly 1 new finding (+GitHub Token)");
    assert.equal(targetAfterDiff.lastDiffResolvedCount, 1, "Expected exactly 1 resolved finding (-Google Key)");
    console.log("      ✓ DoD Assertion Passed: Delta automatically computed (+1 New, -1 Resolved)!");

    // 8. Verify Monitoring API (GET /api/internal/monitoring)
    console.log("[8/9] Verifying Monitoring API (GET /api/internal/monitoring)...");
    const getMonRes = await fetch(`${BASE_URL}/api/internal/monitoring`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(getMonRes.status, 200);
    const getMonData = await getMonRes.json();
    assert.ok(Array.isArray(getMonData.targets), "Expected array of targets");
    const foundTarget = getMonData.targets.find((t) => t.id === targetId);
    assert.ok(foundTarget, "Monitored target must exist in API response");
    assert.equal(foundTarget.lastDiffNewCount, 1);
    assert.equal(foundTarget.lastDiffResolvedCount, 1);
    assert.ok(foundTarget.latestScan, "latestScan should be populated");
    assert.ok(foundTarget.previousScan, "previousScan should be populated");
    console.log("      ✓ GET /api/internal/monitoring returned accurate deltas and scan lineage");

    // 9. Verify Monitoring UI Page (GET /monitoring)
    console.log("[9/9] Verifying Monitoring Dashboard UI & Control Operations...");
    const uiRes = await fetch(`${BASE_URL}/monitoring`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(uiRes.status, 200);
    const uiHtml = await uiRes.text();
    assert.ok(uiHtml.includes("Attack Surface Monitoring"), "Dashboard title expected");
    assert.ok(uiHtml.includes("New Finding") || uiHtml.includes("Deltas") || uiHtml.includes("127.0.0.1"), "Delta or target expected in HTML");
    console.log("      ✓ GET /monitoring dashboard rendered successfully (HTTP 200)");

    // Test Pause / Resume: PATCH /api/internal/monitoring/[id]
    const pauseRes = await fetch(`${BASE_URL}/api/internal/monitoring/${targetId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ isMonitored: false }),
    });
    assert.equal(pauseRes.status, 200);
    const pauseData = await pauseRes.json();
    assert.equal(pauseData.target.isMonitored, false);
    assert.equal(pauseData.target.nextRunAt, null);
    console.log("      ✓ Monitoring paused successfully");

    const resumeRes = await fetch(`${BASE_URL}/api/internal/monitoring/${targetId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ isMonitored: true, interval: "12h" }),
    });
    assert.equal(resumeRes.status, 200);
    const resumeData = await resumeRes.json();
    assert.equal(resumeData.target.isMonitored, true);
    assert.equal(resumeData.target.monitoringInterval, "12h");
    assert.ok(resumeData.target.nextRunAt, "nextRunAt should be set on resume");
    console.log("      ✓ Monitoring resumed with new schedule (12h)");

    // Test Manual Trigger: POST /api/internal/monitoring/[id]/trigger ("Check Now")
    const triggerRes = await fetch(`${BASE_URL}/api/internal/monitoring/${targetId}/trigger`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(triggerRes.status, 201);
    const triggerData = await triggerRes.json();
    assert.ok(triggerData.scanId, "Expected scanId from manual trigger");
    assert.ok(triggerData.jobId, "Expected jobId from manual trigger");
    console.log("      ✓ Manual scan trigger ('Check Now') verified: scan created and queued");

    // Test Concurrent Trigger Rejection (HTTP 409 Conflict)
    const duplicateRes = await fetch(`${BASE_URL}/api/internal/monitoring/${targetId}/trigger`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(duplicateRes.status, 409, "Duplicate concurrent trigger must return 409 Conflict");
    console.log("      ✓ Concurrent trigger prevention verified (HTTP 409)");

    // Process the triggered scan
    const jobProcessed3 = await processNextJob();
    assert.equal(jobProcessed3, true);
    console.log("      ✓ Triggered scan completed by worker");

    // Test Public API Aliases
    const pubGetRes = await fetch(`${BASE_URL}/api/monitoring`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(pubGetRes.status, 200);
    console.log("      ✓ Public API alias /api/monitoring verified");

    console.log("\n>>> ALL PHASE 8 DEFINITION OF DONE CHECKS PASSED! <<<\n");
  } finally {
    if (fixture) await fixture.close();
  }
}

runPhase8DodVerification().catch((err) => {
  console.error("\n❌ Phase 8 Verification Failed:", err);
  process.exit(1);
});
