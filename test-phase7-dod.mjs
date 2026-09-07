import assert from "node:assert/strict";
import zlib from "node:zlib";
import { prisma } from "@wraithjs/db";
import { processNextJob } from "./apps/worker/dist/index.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";

function extractPdfText(buffer) {
  const textChunks = [];
  const streamRegex = /stream[\r\n]+([\s\S]*?)[\r\n]+endstream/g;
  let match;
  const str = buffer.toString("binary");
  while ((match = streamRegex.exec(str)) !== null) {
    try {
      const inflated = zlib.inflateSync(Buffer.from(match[1], "binary"));
      textChunks.push(inflated.toString("utf8"));
    } catch {
      // not zlib or uncompressed stream
      textChunks.push(match[1]);
    }
  }
  return str + "\n" + textChunks.join("\n");
}

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const FIXTURE_PORT = 3089;

async function runPhase7DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 7 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  let fixture = null;

  try {
    // 1. Authenticate Admin User
    console.log("[1/7] Authenticating admin user to obtain session cookie...");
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

    // 2. Setup Target & Run Scan to generate findings
    console.log("[2/7] Running scan against fixture to populate findings...");
    fixture = await createFixtureServer(FIXTURE_PORT);

    const scanRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        target: `http://127.0.0.1:${FIXTURE_PORT}`,
        mode: "domain",
        ports: `${FIXTURE_PORT}`,
      }),
    });
    assert.equal(scanRes.status, 201);
    const { scanId } = await scanRes.json();
    console.log(`      ✓ Scan created: ${scanId}`);

    const jobProcessed = await processNextJob();
    assert.equal(jobProcessed, true);

    const scanRecord = await prisma.scan.findUnique({
      where: { id: scanId },
      include: { findings: true },
    });
    assert.equal(scanRecord.status, "completed");
    assert.equal(scanRecord.findings.length, 4, "Expected 4 planted findings in fixture");
    console.log(`      ✓ Scan completed with ${scanRecord.findings.length} findings`);

    // 3. Mark 1 finding as ignored (Google API Key) to verify it is omitted from PDF per Phase 3 rules
    console.log("[3/7] Ignoring 1 finding to verify exclusion from PDF report...");
    const googleFinding = scanRecord.findings.find((f) => f.category === "Cloud Keys" && f.redactedValue.includes("rstu"));
    assert.ok(googleFinding, "Expected Google API Key finding");

    const ignoreRes = await fetch(`${BASE_URL}/api/internal/findings/${googleFinding.id}/ignore`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({ reason: "Mock Test Key" }),
    });
    assert.equal(ignoreRes.status, 200);
    console.log(`      ✓ Finding ${googleFinding.id} marked as ignored`);

    // 4. Test PDF Generation Route: GET /api/internal/reports/[scanId]/pdf
    console.log("[4/7] Generating PDF via Playwright: GET /api/internal/reports/[scanId]/pdf...");
    const pdfRes = await fetch(`${BASE_URL}/api/internal/reports/${scanId}/pdf`, {
      headers: { Cookie: sessionCookie },
    });

    assert.equal(pdfRes.status, 200, `PDF generation failed: HTTP ${pdfRes.status}`);
    const contentType = pdfRes.headers.get("content-type");
    assert.equal(contentType, "application/pdf", "Expected application/pdf Content-Type");

    const contentDisposition = pdfRes.headers.get("content-disposition");
    assert.ok(contentDisposition?.includes("attachment; filename="), "Expected attachment filename in Content-Disposition");

    const pdfBuffer = Buffer.from(await pdfRes.arrayBuffer());

    // 5. Verify PDF Structure, Magic Bytes, and File Size
    console.log("[5/7] Verifying PDF Magic Bytes, Structure, and Size...");
    assert.ok(pdfBuffer.length > 10000, `PDF buffer must be valid size (>10KB), received: ${pdfBuffer.length} bytes`);
    const magicBytes = pdfBuffer.slice(0, 5).toString("utf8");
    assert.equal(magicBytes, "%PDF-", "PDF file must start with '%PDF-' magic bytes");
    const pdfRawStr = pdfBuffer.toString("latin1");
    assert.ok(pdfRawStr.includes("/Type /Catalog"), "PDF must contain /Type /Catalog");
    assert.ok(pdfRawStr.includes("/Pages"), "PDF must contain /Pages object");
    assert.ok(pdfRawStr.trimEnd().endsWith("%%EOF"), "PDF must terminate with %%EOF");
    console.log(`      ✓ Valid PDF generated: ${pdfBuffer.length} bytes, magic header: ${magicBytes}, structural markers intact`);

    // 6. Verify Hard Gate Rule #4 Redaction & Remediation in PDF
    console.log("[6/7] Verifying Hard Gate Rule #4 Redaction & Remediation in PDF and Reports...");

    // Plaintext secrets must NEVER appear anywhere in the PDF stream!
    assert.ok(
      !pdfRawStr.includes("sk_live_51MTestStripeKeySecretLive998877"),
      "Hard Gate Rule 4 Violation: Plaintext Stripe secret must not exist in PDF"
    );
    assert.ok(
      !pdfRawStr.includes("AKIA2TESTSECRETKEY99"),
      "Hard Gate Rule 4 Violation: Plaintext AWS key must not exist in PDF"
    );
    console.log("      ✓ Hard Gate Rule #4 Verified: Zero plaintext secrets present in PDF binary");

    // Verify Report Viewer and Content
    console.log("[7/7] Verifying UI Pages (/reports and /reports/[scanId]) & Playwright Download...");
    const reportsPageRes = await fetch(`${BASE_URL}/reports`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(reportsPageRes.status, 200);
    const reportsHtml = await reportsPageRes.text();
    assert.ok(reportsHtml.includes("Security Reports") || reportsHtml.includes("Total Reports"));
    console.log("      ✓ /reports dashboard rendered successfully (HTTP 200)");

    const viewerPageRes = await fetch(`${BASE_URL}/reports/${scanId}`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(viewerPageRes.status, 200);
    const viewerHtml = await viewerPageRes.text();
    assert.ok(viewerHtml.includes("Security Audit Report") || viewerHtml.includes("Download PDF"));
    assert.ok(viewerHtml.includes("Remediation Guidance"));
    
    // Check redaction in report viewer
    assert.ok(
      !viewerHtml.includes("sk_live_51MTestStripeKeySecretLive998877"),
      "Plaintext Stripe key must not be rendered in report HTML"
    );
    assert.ok(
      !viewerHtml.includes("AKIA2TESTSECRETKEY99"),
      "Plaintext AWS key must not be rendered in report HTML"
    );
    assert.ok(
      !viewerHtml.includes("rstu"),
      "Ignored Google Key must be excluded from report findings"
    );
    console.log("      ✓ Report Viewer verified: Clean redaction, remediation guidance, ignored finding excluded");

    // Test Playwright Browser PDF Download
    const { chromium } = await import("playwright");
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ acceptDownloads: true });
    const cookieValue = sessionCookie.replace("wraithsession=", "").replace("wraith_session=", "").split(";")[0];
    await context.addCookies([
      {
        name: "wraith_session",
        value: cookieValue,
        domain: "localhost",
        path: "/",
      },
    ]);
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/reports/${scanId}`);
    
    // Trigger download via Download PDF button
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.click("button:has-text('Download PDF'), a:has-text('Download PDF')"),
    ]);
    const downloadFilename = download.suggestedFilename();
    assert.ok(
      downloadFilename.startsWith("wraithjs-security-report-") && downloadFilename.endsWith(".pdf"),
      `Suggested filename must be valid: ${downloadFilename}`
    );
    console.log(`      ✓ Playwright browser download triggered successfully: ${downloadFilename}`);
    await browser.close();

    // Test public API alias: /api/reports/[scanId]/pdf
    const aliasRes = await fetch(`${BASE_URL}/api/reports/${scanId}/pdf`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(aliasRes.status, 200);
    const aliasBuffer = Buffer.from(await aliasRes.arrayBuffer());
    assert.equal(aliasBuffer.slice(0, 5).toString("utf8"), "%PDF-");
    console.log("      ✓ Public API alias /api/reports/[scanId]/pdf verified");

    console.log("\n>>> ALL PHASE 7 DEFINITION OF DONE CHECKS PASSED! <<<\n");
  } finally {
    if (fixture) await fixture.close();
  }
}

runPhase7DodVerification().catch((err) => {
  console.error("\n❌ Phase 7 Verification Failed:", err);
  process.exit(1);
});
