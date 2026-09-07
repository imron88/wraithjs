import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import { loadConfig } from "@wraithjs/shared";
import { processNextJob } from "./apps/worker/dist/index.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";
import { getAdaptiveDelayMs } from "./apps/worker/dist/waf/wafFingerprint.js";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;

async function runPhase6DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 6 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  let fixtureInteractive = null;
  let fixtureCloudflare = null;
  let fixtureBlockPage = null;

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

    // 2. Test Configuration: Max JS URL Cap in Deep Mode (5,000 default)
    console.log("[2/6] Verifying Configurable Max-JS-URL Cap (Default 5,000 for Deep Scan)...");
    const config = loadConfig();
    assert.equal(config.scanning.modes.deep.maxJsUrls, 5000, "Deep scan mode maxJsUrls should be 5,000");
    assert.equal(config.scanning.modes.deep.deepCrawl, true, "Deep scan mode deepCrawl must be true");
    console.log("      ✓ Config verified: deepCrawl=true, maxJsUrls=5000");

    // 3. Test Adaptive Request Pacing per Hard Gate Rule #2
    console.log("[3/6] Verifying Adaptive Request Pacing (Rule #2 Conformance)...");
    const normalDelay = getAdaptiveDelayMs("None Detected", 250);
    const wafDelay = getAdaptiveDelayMs("Cloudflare", 250);
    assert.equal(normalDelay, 250, "Normal host should use base delay (250ms)");
    assert.ok(wafDelay >= 500, `WAF host should adaptively double delay (${wafDelay}ms >= 500ms)`);
    console.log(`      ✓ Adaptive pacing confirmed: ${normalDelay}ms (normal) -> ${wafDelay}ms (behind WAF)`);

    // 4. Test Dynamic Lazy-Chunk Detection via Playwright
    console.log("[4/6] Testing Dynamic Chunk Crawling (Playwright Deep Scan vs Static Domain Scan)...");
    fixtureInteractive = await createFixtureServer(3097, "127.0.0.1");

    // 4a. Domain Scan: Static sweep should NOT find the lazy-loaded auth chunk
    console.log("      (a) Launching Static Domain Scan against /deep-interactive...");
    const domainScanRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        target: "http://127.0.0.1:3097/deep-interactive",
        mode: "domain",
        ports: "3097",
      }),
    });
    assert.equal(domainScanRes.status, 201);
    const { scanId: domainScanId } = await domainScanRes.json();
    const jobDomainProcessed = await processNextJob();
    assert.equal(jobDomainProcessed, true);

    const domainScanRecord = await prisma.scan.findUnique({
      where: { id: domainScanId },
      include: { findings: true },
    });
    const foundInDomain = domainScanRecord.findings.some(
      (f) => f.rawSnippet?.includes("LAZY_STRIPE_SECRET") || f.redactedValue?.includes("776655")
    );
    assert.equal(foundInDomain, false, "Static domain scan must NOT detect lazy chunk unlinked in HTML");
    console.log("          ✓ Confirmed: Static crawler correctly did not trigger dynamic lazy chunk");

    // 4b. Deep Scan: Playwright interacts with page, triggers dynamic import, catches chunk
    console.log("      (b) Launching Playwright Deep Scan against /deep-interactive...");
    const deepScanRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        target: "http://127.0.0.1:3097/deep-interactive",
        mode: "deep",
        ports: "3097",
      }),
    });
    assert.equal(deepScanRes.status, 201);
    const { scanId: deepScanId } = await deepScanRes.json();
    const jobDeepProcessed = await processNextJob();
    assert.equal(jobDeepProcessed, true);

    const deepScanRecord = await prisma.scan.findUnique({
      where: { id: deepScanId },
      include: { hosts: { include: { assets: true } }, findings: true },
    });
    assert.equal(deepScanRecord.status, "completed");

    // Check that lazy chunk was discovered and planted secret detected
    const lazyFinding = deepScanRecord.findings.find(
      (f) => f.rawSnippet?.includes("LAZY_STRIPE_SECRET") || f.category === "Payment SaaS"
    );
    assert.ok(lazyFinding, "Playwright deep crawler must catch lazy chunk requested after simulated interaction");
    assert.ok(lazyFinding.redactedValue.includes("*"), "Planted secret must be redacted by default");
    assert.ok(lazyFinding.encryptedValue, "Planted secret must be encrypted at rest");

    // Test deliberate reveal of the lazy chunk secret via Rule #4 endpoint
    const revealRes = await fetch(`${BASE_URL}/api/internal/findings/${lazyFinding.id}/reveal`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(revealRes.status, 200);
    const { revealed } = await revealRes.json();
    assert.equal(revealed, "sk_live_51MLazyChunkStripeKeySecretLive776655");
    console.log(`          ✓ Deep scan caught dynamic chunk: secret revealed successfully (${revealed})`);

    // 5. Test WAF Fingerprint Detection (Response Headers)
    console.log("[5/6] Testing WAF Fingerprint Detection (Response Headers)...");
    fixtureCloudflare = await createFixtureServer(3096, "127.0.0.1", "Cloudflare");

    const wafScanRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        target: "http://127.0.0.1:3096",
        mode: "domain",
        ports: "3096",
      }),
    });
    assert.equal(wafScanRes.status, 201);
    const { scanId: wafScanId } = await wafScanRes.json();
    const jobWafProcessed = await processNextJob();
    assert.equal(jobWafProcessed, true);

    const wafScanRecord = await prisma.scan.findUnique({
      where: { id: wafScanId },
      include: { hosts: true },
    });
    assert.equal(wafScanRecord.status, "completed");
    assert.equal(wafScanRecord.wafFingerprint, "Cloudflare", "Scan wafFingerprint must detect Cloudflare");
    assert.equal(wafScanRecord.hosts[0].wafFingerprint, "Cloudflare", "Host wafFingerprint must detect Cloudflare");
    console.log(`      ✓ WAF header fingerprint verified: ${wafScanRecord.wafFingerprint}`);

    // 6. Test WAF Fingerprint Detection (Block Page Signature)
    console.log("[6/6] Testing WAF Fingerprint Detection (Block-Page HTML Signature)...");
    fixtureBlockPage = await createFixtureServer(3094, "127.0.0.1", "BlockPage");

    const blockScanRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        target: "http://127.0.0.1:3094",
        mode: "domain",
        ports: "3094",
      }),
    });
    assert.equal(blockScanRes.status, 201);
    const { scanId: blockScanId } = await blockScanRes.json();
    const jobBlockProcessed = await processNextJob();
    assert.equal(jobBlockProcessed, true);

    const blockScanRecord = await prisma.scan.findUnique({
      where: { id: blockScanId },
      include: { hosts: true },
    });
    assert.equal(blockScanRecord.wafFingerprint, "Cloudflare", "Block-page HTML must identify Cloudflare signature");
    console.log(`      ✓ Block-page WAF signature verified: ${blockScanRecord.wafFingerprint}`);

    console.log("\n>>> ALL PHASE 6 DEFINITION OF DONE CHECKS PASSED! <<<\n");
  } finally {
    if (fixtureInteractive) await fixtureInteractive.close();
    if (fixtureCloudflare) await fixtureCloudflare.close();
    if (fixtureBlockPage) await fixtureBlockPage.close();
  }
}

runPhase6DodVerification().catch((err) => {
  console.error("\n❌ Phase 6 Verification Failed:", err);
  process.exit(1);
});
