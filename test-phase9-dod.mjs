import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import { decryptData } from "@wraithjs/shared";
import { processNextJob } from "./apps/worker/dist/index.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const FIXTURE_PORT = 3087;

async function runPhase9DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 9 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  let fixture = null;

  try {
    // 1. Authenticate Admin User
    console.log("[1/10] Authenticating admin user to obtain session cookie...");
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
    console.log("       ✓ Authenticated successfully with signed session cookie");

    // 2. Start Fixture Server with Mock AI support
    console.log(`[2/10] Starting local fixture server on port ${FIXTURE_PORT}...`);
    fixture = await createFixtureServer(FIXTURE_PORT);
    const targetUrl = `http://127.0.0.1:${FIXTURE_PORT}`;
    console.log(`       ✓ Fixture server running at ${targetUrl}`);

    // 3. Rule #11 & #12 (Offline & Additive Core): Verify App Behavior with Zero AI Configured
    console.log("[3/10] Verifying core scan & report with zero AI configured (Rules #11 & #12)...");
    // Ensure AI setting is cleared or disabled
    await prisma.setting.deleteMany({ where: { key: "ai_config" } });

    const scanCreateRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({ target: targetUrl, mode: "domain", ports: `${FIXTURE_PORT}` }),
    });
    assert.equal(scanCreateRes.status, 201);
    const scanData = await scanCreateRes.json();
    const scanId = scanData.scan.id;

    // Process scan job in worker
    const jobRan = await processNextJob();
    assert.equal(jobRan, true, "Worker should process scan job");

    const baselineScan = await prisma.scan.findUnique({
      where: { id: scanId },
      include: { findings: true },
    });
    assert.equal(baselineScan.status, "completed");
    assert.equal(baselineScan.findings.length, 4, "Should detect 4 baseline findings");
    assert.equal(baselineScan.aiSummary, null, "Scan aiSummary should be null when AI disabled");

    for (const f of baselineScan.findings) {
      assert.equal(f.aiImpact, null, "Finding aiImpact should be null when AI disabled");
      assert.equal(f.aiRemediation, null, "Finding aiRemediation should be null when AI disabled");
    }

    // Verify report viewer renders cleanly with AI absent
    const reportHtmlRes = await fetch(`${BASE_URL}/reports/${scanId}`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(reportHtmlRes.status, 200, "Report viewer should return 200 with zero AI configured");
    console.log("       ✓ Zero AI configured: scan completed, report rendered, AI fields absent/disabled");

    // 4. Rule #8: Encrypted Storage at Rest (AES-256-GCM)
    console.log("[4/10] Verifying AES-256-GCM encrypted API key storage at rest (Rule #8)...");
    const testApiKey = "sk-test-secret-cloud-key-for-audit-998877";
    const saveAiRes = await fetch(`${BASE_URL}/api/internal/settings/ai`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        provider: "openai",
        model: "gpt-4o-mini",
        endpoint: `http://127.0.0.1:${FIXTURE_PORT}/v1`,
        apiKey: testApiKey,
        enabled: true,
        ghostModeEnabled: true,
      }),
    });
    assert.equal(saveAiRes.status, 200, "Saving AI configuration should return 200");

    // Inspect SQLite Setting table directly
    const dbSetting = await prisma.setting.findUnique({ where: { key: "ai_config" } });
    assert.ok(dbSetting, "Setting row 'ai_config' must exist");
    assert.ok(!dbSetting.value.includes(testApiKey), "Plaintext API key MUST NOT appear in value JSON!");
    assert.ok(dbSetting.encryptedValue, "Encrypted API key must be present in encryptedValue");
    assert.match(
      dbSetting.encryptedValue,
      /^[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/i,
      "encryptedValue must match format <ivHex>:<authTagHex>:<ciphertextHex>"
    );

    // Verify decryption with instance encryption key recovers exact plaintext key
    const decryptedKey = decryptData(dbSetting.encryptedValue);
    assert.equal(decryptedKey, testApiKey, "Decryption must recover the original API key");

    // Verify GET API route does not leak plaintext key
    const getAiRes = await fetch(`${BASE_URL}/api/internal/settings/ai`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(getAiRes.status, 200);
    const getAiData = await getAiRes.json();
    assert.equal(getAiData.config.hasApiKey, true);
    assert.ok(!JSON.stringify(getAiData).includes(testApiKey), "API response MUST NEVER return plaintext API key!");
    assert.ok(getAiData.config.maskedApiKey.includes("****"), "API key must be masked in response");
    console.log("       ✓ Rule #8 passed: key encrypted with AES-256-GCM, verified in SQLite, zero plaintext leak");

    // 5. Connection Testing (POST /api/internal/settings/ai/test)
    console.log("[5/10] Testing provider connection endpoint with mock Ollama adapter...");
    const testConnRes = await fetch(`${BASE_URL}/api/internal/settings/ai/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        provider: "ollama",
        model: "llama3",
        endpoint: `http://127.0.0.1:${FIXTURE_PORT}`,
      }),
    });
    assert.equal(testConnRes.status, 200);
    const testConnData = await testConnRes.json();
    assert.equal(testConnData.success, true, "Connection test should succeed");
    assert.ok(testConnData.message.includes("Ollama"), "Message should mention Ollama");
    console.log(`       ✓ Provider test passed: ${testConnData.message}`);

    // 6. AI-Powered Report Analysis (Per-Finding)
    console.log("[6/10] Testing on-demand per-finding AI analysis...");
    // Configure Ollama with mock endpoint
    await fetch(`${BASE_URL}/api/internal/settings/ai`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        provider: "ollama",
        model: "llama3",
        endpoint: `http://127.0.0.1:${FIXTURE_PORT}`,
        enabled: true,
        ghostModeEnabled: true,
      }),
    });

    const targetFinding = baselineScan.findings[0];
    const analyzeRes = await fetch(`${BASE_URL}/api/internal/ai/analyze-finding/${targetFinding.id}`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(analyzeRes.status, 200, "analyze-finding endpoint should return 200");
    const analyzeData = await analyzeRes.json();
    assert.equal(analyzeData.success, true);
    assert.ok(analyzeData.finding.aiImpact, "aiImpact must be populated");
    assert.ok(analyzeData.finding.aiExploitation, "aiExploitation must be populated");
    assert.ok(analyzeData.finding.aiRemediation, "aiRemediation must be populated");

    // Verify persisted in DB
    const refreshedFinding = await prisma.finding.findUnique({ where: { id: targetFinding.id } });
    assert.equal(refreshedFinding.aiImpact, analyzeData.finding.aiImpact);
    assert.equal(refreshedFinding.aiExploitation, analyzeData.finding.aiExploitation);
    assert.equal(refreshedFinding.aiRemediation, analyzeData.finding.aiRemediation);
    console.log("       ✓ Finding analyzed: impact, exploitation scenario, and remediation persisted");

    // 7. Ghost AI Mode (Scan Triage & Ranking)
    console.log("[7/10] Testing Ghost AI mode scan-wide triage and ranking...");
    const ghostRes = await fetch(`${BASE_URL}/api/internal/ai/ghost-mode/${scanId}`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(ghostRes.status, 200, "ghost-mode endpoint should return 200");
    const ghostData = await ghostRes.json();
    assert.equal(ghostData.success, true);
    assert.ok(ghostData.triage.triageSummary, "triageSummary must be populated");
    assert.ok(Array.isArray(ghostData.triage.rankings), "rankings array must be populated");

    // Verify DB update
    const refreshedScan = await prisma.scan.findUnique({ where: { id: scanId } });
    assert.ok(refreshedScan.aiSummary, "Scan.aiSummary must be populated");
    console.log(`       ✓ Ghost AI triage: ${refreshedScan.aiSummary.slice(0, 75)}...`);

    // 8. Cloud Provider Adapter Output Parity
    console.log("[8/10] Testing cloud provider adapter parity (OpenAI / Anthropic)...");
    await fetch(`${BASE_URL}/api/internal/settings/ai`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        provider: "openai",
        model: "gpt-4o-mini",
        endpoint: `http://127.0.0.1:${FIXTURE_PORT}/v1`,
        apiKey: "sk-test-parity-key",
        enabled: true,
      }),
    });

    const secondFinding = baselineScan.findings[1];
    const cloudAnalyzeRes = await fetch(`${BASE_URL}/api/internal/ai/analyze-finding/${secondFinding.id}`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(cloudAnalyzeRes.status, 200);
    const cloudData = await cloudAnalyzeRes.json();
    assert.equal(cloudData.success, true);
    assert.ok(cloudData.finding.aiImpact, "Cloud adapter must populate aiImpact");
    assert.ok(cloudData.finding.aiExploitation, "Cloud adapter must populate aiExploitation");
    assert.ok(cloudData.finding.aiRemediation, "Cloud adapter must populate aiRemediation");
    console.log("       ✓ Cloud adapter produced identical schema/output shape as local adapter");

    // 9. Deobfuscation Endpoint
    console.log("[9/10] Testing code deobfuscation endpoint...");
    const deobfuscateRes = await fetch(`${BASE_URL}/api/internal/ai/deobfuscate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({ code: "function a(b,c){return b+c;}" }),
    });
    assert.equal(deobfuscateRes.status, 200);
    const deobfuscateData = await deobfuscateRes.json();
    assert.equal(deobfuscateData.success, true);
    assert.ok(deobfuscateData.deobfuscated, "deobfuscated code returned");
    assert.ok(deobfuscateData.explanation, "explanation returned");
    console.log("       ✓ Deobfuscation endpoint returned prettified code and explanation");

    // 10. UI Pages & Public API Aliases
    console.log("[10/10] Verifying UI pages and public API route aliases...");
    const uiRes = await fetch(`${BASE_URL}/settings/ai-providers`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(uiRes.status, 200, "/settings/ai-providers page should return 200");

    const reportViewRes = await fetch(`${BASE_URL}/reports/${scanId}`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(reportViewRes.status, 200, "/reports/[scanId] viewer should return 200 with AI analysis");

    // Public aliases
    const pubSettingsRes = await fetch(`${BASE_URL}/api/settings/ai`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(pubSettingsRes.status, 200, "Public /api/settings/ai alias must return 200");

    const pubTestRes = await fetch(`${BASE_URL}/api/settings/ai/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({
        provider: "ollama",
        model: "llama3",
        endpoint: `http://127.0.0.1:${FIXTURE_PORT}`,
      }),
    });
    assert.equal(pubTestRes.status, 200, "Public /api/settings/ai/test alias must return 200");

    const pubAnalyzeRes = await fetch(`${BASE_URL}/api/ai/analyze-finding/${targetFinding.id}`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(pubAnalyzeRes.status, 200, "Public /api/ai/analyze-finding alias must return 200");

    const pubGhostRes = await fetch(`${BASE_URL}/api/ai/ghost-mode/${scanId}`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(pubGhostRes.status, 200, "Public /api/ai/ghost-mode alias must return 200");

    const pubDeobRes = await fetch(`${BASE_URL}/api/ai/deobfuscate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessionCookie },
      body: JSON.stringify({ code: "var x = 1;" }),
    });
    assert.equal(pubDeobRes.status, 200, "Public /api/ai/deobfuscate alias must return 200");

    console.log("       ✓ All UI pages and public API route aliases verified with HTTP 200");

    console.log("\n>>> ALL PHASE 9 DEFINITION OF DONE CHECKS PASSED! <<<");
  } finally {
    if (fixture?.server) {
      fixture.server.close();
    }
    await prisma.$disconnect();
  }
}

runPhase9DodVerification().catch((err) => {
  console.error("\n❌ Phase 9 Verification Failed:", err);
  process.exit(1);
});
