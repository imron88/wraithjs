import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import { processNextJob } from "./apps/worker/dist/index.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const FIXTURE_PORT = 3099;

async function runPhase3DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 3 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  // 1. Start fixture server
  console.log("[1/8] Starting local dirty fixture server on port 3099...");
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
    console.log("[3/8] Launching scan against fixture via POST /api/internal/scans...");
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
      }),
    });

    assert.equal(launchRes.status, 201, `Launch should return 201, got ${launchRes.status}`);
    const { scanId } = await launchRes.json();
    console.log(`      ✓ Scan created with ID: ${scanId}`);

    // Process job via worker
    const jobProcessed = await processNextJob();
    assert.equal(jobProcessed, true, "Worker should claim and process the job");

    const completedScan = await prisma.scan.findUnique({
      where: { id: scanId },
      include: { findings: true },
    });
    assert.equal(completedScan.status, "completed");
    assert.ok(completedScan.findings.length >= 4, "Must detect all planted secrets & endpoints");
    console.log(`      ✓ Worker completed scan; generated ${completedScan.findings.length} findings`);

    // 4. Test Findings API Default Redaction (Hard Gate Rule #4)
    console.log("[4/8] Querying GET /api/internal/findings — verifying default redaction...");
    const findingsRes = await fetch(`${BASE_URL}/api/internal/findings?scanId=${scanId}`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(findingsRes.status, 200, "Findings API should return 200");
    const findingsData = await findingsRes.json();
    assert.ok(findingsData.success);
    assert.ok(Array.isArray(findingsData.findings));
    assert.ok(findingsData.findings.length >= 4);

    // Verify all findings have redacted values and encryptedValue is NOT exposed
    for (const f of findingsData.findings) {
      assert.ok(f.redactedValue, "Every finding must have redactedValue");
      assert.ok(!f.encryptedValue, "EncryptedValue must never be leaked in list query (Rule #4)");
      if (f.category === "Payment SaaS") {
        assert.ok(f.redactedValue.includes("****"), "Stripe key must be redacted with asterisks");
        assert.ok(!f.redactedValue.includes("51MTestStripeKeySecretLive"), "Raw Stripe secret must not be exposed");
      }
      if (f.category === "Cloud Keys" && f.redactedValue.startsWith("AKIA")) {
        assert.ok(f.redactedValue.includes("****"), "AWS key must be redacted with asterisks");
        assert.ok(!f.redactedValue.includes("AKIA2TESTSECRETKEY99"), "Raw AWS secret must not be exposed");
      }
    }
    console.log("      ✓ All findings rendered with default masking; zero raw secrets leaked in list API");

    // 5. Test Per-Finding Deliberate Reveal (Rule #4 explicit unmask action)
    console.log("[5/8] Testing POST /api/internal/findings/[id]/reveal on Stripe and AWS findings...");
    const stripeFinding = findingsData.findings.find((f) => f.category === "Payment SaaS");
    const awsFinding = findingsData.findings.find(
      (f) => f.category === "Cloud Keys" && f.redactedValue.startsWith("AKIA")
    );
    assert.ok(stripeFinding, "Stripe finding must exist");
    assert.ok(awsFinding, "AWS finding must exist");

    // Reveal Stripe key
    const stripeRevealRes = await fetch(`${BASE_URL}/api/internal/findings/${stripeFinding.id}/reveal`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(stripeRevealRes.status, 200, "Reveal should return 200");
    const stripeRevealData = await stripeRevealRes.json();
    assert.ok(stripeRevealData.success);
    assert.equal(
      stripeRevealData.revealed,
      "sk_live_51MTestStripeKeySecretLive998877",
      "Stripe secret must be accurately decrypted"
    );
    console.log(`      ✓ Stripe Secret revealed: ${stripeRevealData.revealed}`);

    // Reveal AWS key
    const awsRevealRes = await fetch(`${BASE_URL}/api/internal/findings/${awsFinding.id}/reveal`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(awsRevealRes.status, 200, "Reveal should return 200");
    const awsRevealData = await awsRevealRes.json();
    assert.ok(awsRevealData.success);
    assert.equal(
      awsRevealData.revealed,
      "AKIA2TESTSECRETKEY99",
      "AWS secret must be accurately decrypted"
    );
    console.log(`      ✓ AWS Secret revealed: ${awsRevealData.revealed}`);

    // Test unauthenticated reveal returns 401
    const unauthRevealRes = await fetch(`${BASE_URL}/api/internal/findings/${awsFinding.id}/reveal`, {
      method: "POST",
    });
    assert.equal(unauthRevealRes.status, 401, "Unauthenticated reveal request must return 401");
    console.log("      ✓ Unauthenticated reveal blocked with 401");

    // 6. Test False-Positive Manager Ignore Action
    console.log("[6/8] Testing POST /api/internal/findings/[id]/ignore with reason notes...");
    const ignoreReason = "Known False Positive — Verified Internal Mock Key";
    const ignoreRes = await fetch(`${BASE_URL}/api/internal/findings/${awsFinding.id}/ignore`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ reason: ignoreReason }),
    });

    assert.equal(ignoreRes.status, 200, "Ignore should return 200");
    const ignoreData = await ignoreRes.json();
    assert.ok(ignoreData.success);
    assert.equal(ignoreData.finding.status, "ignored");
    assert.equal(ignoreData.finding.ignoreReason, ignoreReason);
    assert.ok(ignoreData.finding.ignoredAt);
    console.log("      ✓ Finding status updated to 'ignored' with reason note stored in DB");

    // Verify Active Filter excludes the ignored finding
    const activeFilterRes = await fetch(`${BASE_URL}/api/internal/findings?status=active&scanId=${scanId}`, {
      headers: { Cookie: sessionCookie },
    });
    const activeData = await activeFilterRes.json();
    const stillInActive = activeData.findings.some((f) => f.id === awsFinding.id);
    assert.equal(stillInActive, false, "Ignored finding must be excluded from active findings view");
    console.log("      ✓ Verified: Ignored finding removed from active view and report queries");

    // Verify Ignored Filter includes the finding
    const ignoredFilterRes = await fetch(`${BASE_URL}/api/internal/findings?status=ignored&scanId=${scanId}`, {
      headers: { Cookie: sessionCookie },
    });
    const ignoredData = await ignoredFilterRes.json();
    const foundInIgnored = ignoredData.findings.find((f) => f.id === awsFinding.id);
    assert.ok(foundInIgnored, "Finding must be present in ignored filter view");
    assert.equal(foundInIgnored.ignoreReason, ignoreReason);
    console.log("      ✓ Verified: Finding correctly surfaced in Ignored / False-Positive filter");

    // 7. Test False-Positive Manager Restore Action
    console.log("[7/8] Testing POST /api/internal/findings/[id]/restore...");
    const restoreRes = await fetch(`${BASE_URL}/api/internal/findings/${awsFinding.id}/restore`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(restoreRes.status, 200, "Restore should return 200");
    const restoreData = await restoreRes.json();
    assert.ok(restoreData.success);
    assert.equal(restoreData.finding.status, "active");
    assert.equal(restoreData.finding.ignoreReason, null);

    // Verify finding is back in active view
    const postRestoreRes = await fetch(`${BASE_URL}/api/internal/findings?status=active&scanId=${scanId}`, {
      headers: { Cookie: sessionCookie },
    });
    const postRestoreData = await postRestoreRes.json();
    const restoredBack = postRestoreData.findings.some((f) => f.id === awsFinding.id);
    assert.equal(restoredBack, true, "Restored finding must return to active findings view");
    console.log("      ✓ Finding successfully restored to active status");

    // 8. Verify Findings Dashboard Page (/findings) HTML Rendering
    console.log("[8/8] Verifying GET /findings UI page rendering...");
    const pageRes = await fetch(`${BASE_URL}/findings`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(pageRes.status, 200, "Findings page must return 200");
    const pageHtml = await pageRes.text();
    assert.ok(pageHtml.includes("Findings &amp; False-Positive Manager") || pageHtml.includes("Findings & False-Positive Manager"), "Page title must be rendered");
    assert.ok(pageHtml.includes("Active Findings"), "Status tabs must be rendered");
    assert.ok(pageHtml.includes("All Severities"), "Severity filter must be rendered");
    console.log("      ✓ Findings Dashboard page and interactive filters rendered successfully");

    console.log("\n>>> ALL PHASE 3 DEFINITION OF DONE CHECKS PASSED! <<<");
  } finally {
    await fixture.close();
  }
}

runPhase3DodVerification().catch((err) => {
  console.error("\n❌ Phase 3 Verification Failed:", err);
  process.exit(1);
});
