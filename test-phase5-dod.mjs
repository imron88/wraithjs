import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import { processNextJob } from "./apps/worker/dist/index.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;

async function runPhase5DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 5 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  let fixturePort3093 = null;
  let fixtureIpv6 = null;

  try {
    // 1. Authenticate Admin User
    console.log("[1/6] Authenticating admin user to obtain session cookie...");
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

    // 2. Test Custom Port Target (e.g. host:3093)
    console.log("[2/6] Testing Custom-Port Target (127.0.0.1:3093)...");
    fixturePort3093 = await createFixtureServer(3093, "127.0.0.1");

    const customPortRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        target: "http://127.0.0.1:3093",
        mode: "domain",
        ports: "3093",
      }),
    });

    assert.equal(customPortRes.status, 201, `Custom port scan launch failed: HTTP ${customPortRes.status}`);
    const { scanId: customPortScanId } = await customPortRes.json();
    console.log(`      ✓ Custom port scan created: ${customPortScanId}`);

    const job1Processed = await processNextJob();
    assert.equal(job1Processed, true, "Worker should process custom port scan job");

    const scan1Record = await prisma.scan.findUnique({
      where: { id: customPortScanId },
      include: { hosts: true, findings: true },
    });
    assert.equal(scan1Record.status, "completed");
    assert.equal(scan1Record.aliveSubdomains, 1);
    assert.equal(scan1Record.findings.length, 4);
    console.log(`      ✓ Custom-port target verified: 1 live host on port 3093, ${scan1Record.findings.length} findings`);

    // 3. Test IPv6 Dual-Stack Target ([::1]:3092)
    console.log("[3/6] Testing IPv6 Target ([::1]:3092)...");
    fixtureIpv6 = await createFixtureServer(3092, "::1");

    const ipv6Res = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        target: "http://[::1]:3092",
        mode: "domain",
        ports: "3092",
        ipv6Enabled: true,
      }),
    });

    assert.equal(ipv6Res.status, 201, `IPv6 scan launch failed: HTTP ${ipv6Res.status}`);
    const { scanId: ipv6ScanId } = await ipv6Res.json();
    console.log(`      ✓ IPv6 scan created: ${ipv6ScanId}`);

    const job2Processed = await processNextJob();
    assert.equal(job2Processed, true, "Worker should process IPv6 scan job");

    const scan2Record = await prisma.scan.findUnique({
      where: { id: ipv6ScanId },
      include: { hosts: true, findings: true },
    });
    assert.equal(scan2Record.status, "completed");
    assert.equal(scan2Record.aliveSubdomains, 1);
    assert.ok(scan2Record.findings.length > 0, "Expected findings from IPv6 target");
    console.log(`      ✓ IPv6 target verified: scan completed successfully with ${scan2Record.findings.length} findings`);

    // 4. Test Direct File Upload Analysis (.js file)
    console.log("[4/6] Testing Uploaded .js File Analysis (Offline Static Scan)...");
    const testBundleContent = `
// Client bundle with planted secrets
const stripeSecret = "sk_live_51MTestStripeKeySecretLive998877";
const awsKey = "AKIA2TESTSECRETKEY99";
fetch("/internal/v2/admin/keys");
`;
    const fileRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        targetKind: "file",
        filename: "uploaded-finance-app.js",
        content: testBundleContent,
      }),
    });

    assert.equal(fileRes.status, 201, `File scan launch failed: HTTP ${fileRes.status}`);
    const { scanId: fileScanId } = await fileRes.json();
    console.log(`      ✓ File analysis scan created: ${fileScanId}`);

    const job3Processed = await processNextJob();
    assert.equal(job3Processed, true, "Worker should process file scan job");

    const scan3Record = await prisma.scan.findUnique({
      where: { id: fileScanId },
      include: { hosts: { include: { assets: true } }, findings: true },
    });
    assert.equal(scan3Record.status, "completed");
    assert.equal(scan3Record.totalSubdomains, 0, "File scan should have 0 subdomains");
    assert.equal(scan3Record.jsFilesCrawled, 1, "File scan should have 1 asset");
    assert.equal(scan3Record.findings.length, 3, "Expected 3 planted findings (Stripe, AWS, Endpoint)");
    assert.ok(
      scan3Record.findings.every((f) => f.redactedValue.includes("*") || f.redactedValue.startsWith("/")),
      "All findings must be redacted"
    );
    console.log(`      ✓ Uploaded .js file analysis verified: ${scan3Record.findings.length} findings detected with zero DNS queries`);

    // 5. Test Bulk Target Submission (Multiple Targets Batch)
    console.log("[5/6] Testing Bulk Target Batch Submission...");
    const bulkRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        targetKind: "bulk",
        targets: ["http://127.0.0.1:3093", "http://127.0.0.1:3098"],
        mode: "domain",
      }),
    });

    assert.equal(bulkRes.status, 201, `Bulk scan launch failed: HTTP ${bulkRes.status}`);
    const bulkData = await bulkRes.json();
    assert.equal(bulkData.bulk, true, "Expected bulk: true");
    assert.equal(bulkData.count, 2, "Expected 2 queued scans in batch");
    console.log(`      ✓ Bulk batch created: ${bulkData.count} scans queued`);

    // Process both bulk jobs
    const job4Processed = await processNextJob();
    assert.equal(job4Processed, true);
    const job5Processed = await processNextJob();
    assert.equal(job5Processed, true);

    const bulkScan1 = await prisma.scan.findUnique({ where: { id: bulkData.scans[0].scanId } });
    const bulkScan2 = await prisma.scan.findUnique({ where: { id: bulkData.scans[1].scanId } });
    assert.equal(bulkScan1.status, "completed");
    assert.equal(bulkScan2.status, "completed");
    console.log("      ✓ Bulk scan batch processed and verified 100%");

    // 6. Verify UI Page Rendering for Scans/New
    console.log("[6/6] Verifying New Scan UI Page with Intake Tabs...");
    const newPageRes = await fetch(`${BASE_URL}/scans/new`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(newPageRes.status, 200);
    const pageHtml = await newPageRes.text();
    assert.ok(pageHtml.includes("Target Intake Mode") || pageHtml.includes("Single Domain"));
    console.log("      ✓ /scans/new UI rendered successfully with intake options");

    console.log("\n>>> ALL PHASE 5 DEFINITION OF DONE CHECKS PASSED! <<<\n");
  } finally {
    if (fixturePort3093) await fixturePort3093.close();
    if (fixtureIpv6) await fixtureIpv6.close();
  }
}

runPhase5DodVerification().catch((err) => {
  console.error("\n❌ Phase 5 Verification Failed:", err);
  process.exit(1);
});
