import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import { processNextJob } from "./apps/worker/dist/index.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const FIXTURE_PORT = 3099;

// Helper to parse SSE chunks into structured events
function parseSSEChunk(chunk) {
  const lines = chunk.split("\n");
  let currentEvent = null;
  let currentData = "";
  let currentId = null;
  const events = [];

  for (const line of lines) {
    if (line.startsWith("event: ")) {
      currentEvent = line.slice(7).trim();
    } else if (line.startsWith("data: ")) {
      currentData = line.slice(6).trim();
    } else if (line.startsWith("id: ")) {
      currentId = line.slice(4).trim();
    } else if (line === "") {
      if (currentEvent && currentData) {
        try {
          events.push({
            event: currentEvent,
            id: currentId,
            data: JSON.parse(currentData),
          });
        } catch {
          events.push({
            event: currentEvent,
            id: currentId,
            data: currentData,
          });
        }
        currentEvent = null;
        currentData = "";
        currentId = null;
      }
    }
  }

  return events;
}

async function runPhase2DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 2 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  // 1. Start fixture server
  console.log("[1/8] Starting local fixture HTTP server on port 3099...");
  const fixture = await createFixtureServer(FIXTURE_PORT);
  console.log(`      ✓ Fixture server running on http://127.0.0.1:${FIXTURE_PORT}`);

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

    // 3. Launch scan via POST /api/internal/scans
    console.log("[3/8] Launching scan via POST /api/internal/scans...");
    const launchRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        target: `http://127.0.0.1:${FIXTURE_PORT}`,
        mode: "domain",
        ports: `${FIXTURE_PORT}`,
        ipv6Enabled: false,
      }),
    });

    assert.equal(launchRes.status, 201, `Launch should return 201, got ${launchRes.status}`);
    const launchData = await launchRes.json();
    assert.ok(launchData.success, "Launch should be marked success");
    assert.ok(launchData.scanId, "Launch must return scanId");
    const scanId = launchData.scanId;
    console.log(`      ✓ Scan launched successfully with ID: ${scanId}`);

    // Verify initial scan state in DB
    const scanInDb = await prisma.scan.findUnique({
      where: { id: scanId },
      include: { target: true, jobs: true },
    });
    assert.equal(scanInDb.status, "queued");
    assert.equal(scanInDb.jobs.length, 1);
    assert.equal(scanInDb.jobs[0].status, "pending");
    console.log("      ✓ Verified Scan status is 'queued' and Job is 'pending' in database");

    // 4. Connect to SSE route GET /api/internal/scans/[id]/events
    console.log(`[4/8] Connecting to SSE stream at /api/internal/scans/${scanId}/events...`);
    const sseRes = await fetch(`${BASE_URL}/api/internal/scans/${scanId}/events`, {
      headers: {
        Cookie: sessionCookie,
        Accept: "text/event-stream",
      },
    });

    assert.equal(sseRes.status, 200, "SSE endpoint should return 200");
    const contentType = sseRes.headers.get("content-type");
    assert.ok(contentType?.includes("text/event-stream"), `Expected text/event-stream, got ${contentType}`);
    console.log("      ✓ Connected to SSE stream with correct text/event-stream content type");

    // Stream reader setup
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    const receivedEvents = [];
    const receivedStatusUpdates = [];
    let streamCompleted = false;

    // Async worker runner while consuming stream
    const sseConsumer = (async () => {
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split("\n\n");
        // Keep the last part in buffer in case it is incomplete
        buffer = parts.pop() || "";

        for (const part of parts) {
          if (!part.trim()) continue;
          const parsedList = parseSSEChunk(part + "\n\n");
          for (const ev of parsedList) {
            if (ev.event === "scan_event") {
              receivedEvents.push(ev.data);
            } else if (ev.event === "scan_status") {
              receivedStatusUpdates.push(ev.data);
            } else if (ev.event === "terminal") {
              streamCompleted = true;
            }
          }
        }

        if (streamCompleted) {
          break;
        }
      }
    })();

    // 5. Worker processes the pending job
    console.log("[5/8] Running worker job execution in parallel with SSE streaming...");
    const jobProcessed = await processNextJob();
    assert.equal(jobProcessed, true, "Worker should claim and execute the job");

    // Wait for SSE consumer to complete
    await sseConsumer;
    console.log(`      ✓ SSE stream received ${receivedEvents.length} log event(s) and ${receivedStatusUpdates.length} status update(s)`);

    // Verify received events include key pipeline steps
    const stepsReceived = receivedEvents.map((e) => e.step).filter(Boolean);
    console.log("      Pipeline steps captured via SSE:", [...new Set(stepsReceived)]);
    assert.ok(stepsReceived.includes("init"), "SSE stream must include 'init' event");
    assert.ok(stepsReceived.includes("enumerate"), "SSE stream must include 'enumerate' event");
    assert.ok(stepsReceived.includes("filter"), "SSE stream must include 'filter' event");
    assert.ok(stepsReceived.includes("crawl"), "SSE stream must include 'crawl' event");
    assert.ok(stepsReceived.includes("detect"), "SSE stream must include 'detect' event");
    assert.ok(stepsReceived.includes("done"), "SSE stream must include 'done' event");
    console.log("      ✓ All pipeline execution steps streamed in real-time via SSE!");

    // 6. Verify completed scan state and metrics
    console.log("[6/8] Verifying final scan state and findings...");
    const completedScan = await prisma.scan.findUnique({
      where: { id: scanId },
      include: { findings: true, target: true },
    });

    assert.equal(completedScan.status, "completed", "Scan must complete");
    assert.ok(completedScan.aliveSubdomains >= 1, "Must have at least 1 alive subdomain");
    assert.ok(completedScan.jsFilesCrawled >= 1, "Must crawl at least 1 JS file");
    assert.ok(completedScan.findingsCount >= 4, "Must detect all planted secrets");
    console.log(`      Status: ${completedScan.status}`);
    console.log(`      Crawled JS Files: ${completedScan.jsFilesCrawled}`);
    console.log(`      Findings Detected: ${completedScan.findingsCount}`);
    console.log("      ✓ Scan metrics accurately populated and stored");

    // Verify scan detail page renders
    const pageRes = await fetch(`${BASE_URL}/scans/${scanId}`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(pageRes.status, 200, "Scan detail page must return 200");
    const pageHtml = await pageRes.text();
    assert.ok(pageHtml.includes("TERMINAL STREAM"), "Terminal drawer must render on page");
    assert.ok(pageHtml.includes("Live Findings Feed"), "Findings feed must render on page");
    console.log("      ✓ Scan detail page and Terminal Drawer UI verified");

    // 7. Test Scan Cancellation
    console.log("[7/8] Testing scan cancellation endpoint POST /api/internal/scans/[id]/cancel...");
    // Launch a second scan to cancel
    const cancelLaunchRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        target: `http://127.0.0.1:${FIXTURE_PORT}`,
        mode: "deep",
        ports: `${FIXTURE_PORT}`,
      }),
    });
    const cancelLaunchData = await cancelLaunchRes.json();
    const cancelScanId = cancelLaunchData.scanId;
    console.log(`      Created scan to cancel: ${cancelScanId}`);

    // Call cancel endpoint
    const cancelRes = await fetch(`${BASE_URL}/api/internal/scans/${cancelScanId}/cancel`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(cancelRes.status, 200, "Cancel endpoint must return 200");
    const cancelData = await cancelRes.json();
    assert.equal(cancelData.success, true);
    assert.equal(cancelData.status, "cancelled");

    // Verify DB reflects cancelled state
    const cancelledScanDb = await prisma.scan.findUnique({
      where: { id: cancelScanId },
      include: { jobs: true },
    });
    assert.equal(cancelledScanDb.status, "cancelled", "Scan status must be 'cancelled'");
    assert.equal(cancelledScanDb.jobs[0].status, "cancelled", "Job status must be 'cancelled'");
    console.log("      ✓ Scan and Job immediately marked 'cancelled' in database");

    // Verify pending job was cancelled so queue has no pending jobs left
    const cancelProcessed = await processNextJob();
    assert.equal(cancelProcessed, false, "Queue should have no pending jobs after cancellation");
    console.log("      ✓ Queued job cancelled immediately without worker execution");

    // Test in-flight cancellation handling:
    // If a job is claimed by the worker while scan status becomes cancelled
    const inflightScan = await prisma.scan.create({
      data: {
        targetId: cancelledScanDb.targetId,
        mode: "domain",
        status: "cancelled",
      },
    });
    const inflightJob = await prisma.job.create({
      data: {
        type: "scan",
        scanId: inflightScan.id,
        payload: JSON.stringify({ scanId: inflightScan.id }),
        status: "pending",
      },
    });

    const inflightProcessed = await processNextJob();
    assert.equal(inflightProcessed, true, "Worker should process job");
    const postInflightJob = await prisma.job.findUnique({ where: { id: inflightJob.id } });
    assert.equal(postInflightJob.status, "cancelled", "Job should transition to cancelled");
    const postInflightScan = await prisma.scan.findUnique({ where: { id: inflightScan.id } });
    assert.equal(postInflightScan.status, "cancelled", "Scan status should remain cancelled");
    console.log("      ✓ In-flight cancellation handled cleanly without marking scan as failed");

    // 8. Test invalid cancellation on already completed scan
    console.log("[8/8] Testing error handling when attempting to cancel completed scan...");
    const badCancelRes = await fetch(`${BASE_URL}/api/internal/scans/${scanId}/cancel`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(badCancelRes.status, 400, "Should reject cancelling completed scan with 400");
    const badCancelData = await badCancelRes.json();
    assert.ok(badCancelData.error.includes("Cannot cancel"), "Should return descriptive error");
    console.log("      ✓ Bad cancel request correctly rejected with 400");

    console.log("\n>>> ALL PHASE 2 DEFINITION OF DONE CHECKS PASSED! <<<");
  } finally {
    await fixture.close();
  }
}

runPhase2DodVerification().catch((err) => {
  console.error("\n❌ Phase 2 Verification Failed:", err);
  process.exit(1);
});
