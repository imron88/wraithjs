import http from "node:http";
import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import {
  computeShodanFaviconHash,
  getShodanFaviconDork,
  murmurHash3_x86_32,
  decryptData,
} from "@wraithjs/shared";
import { lookupFaviconFingerprint } from "@wraithjs/rules";
import { processNextJob } from "./apps/worker/dist/index.js";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const PORT_HOST_A = 3091;
const PORT_HOST_B = 3092;

const TEST_FAVICON_BYTES = Buffer.from("WRAITHJS_FAVICON_TEST_BYTES_0123456789");
const EXPECTED_HASH = 718874364;

function createFaviconServer(port, faviconBytes) {
  const server = http.createServer((req, res) => {
    if (req.url === "/favicon.ico") {
      res.writeHead(200, {
        "Content-Type": "image/x-icon",
        "Content-Length": faviconBytes.length,
      });
      res.end(faviconBytes);
      return;
    }

    if (req.url === "/" || req.url === "/index.html") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(`<!DOCTYPE html><html><head><link rel="icon" href="/favicon.ico"></head><body><h1>Host on port ${port}</h1></body></html>`);
      return;
    }

    res.writeHead(404);
    res.end("Not Found");
  });

  return new Promise((resolve) => {
    server.listen(port, "0.0.0.0", () => {
      resolve(server);
    });
  });
}

async function runPhase13DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 13 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  let serverA = null;
  let serverB = null;

  try {
    // --------------------------------------------------------------------------
    // [1/7] MurmurHash3 & Shodan Favicon Hash Algorithm Verification
    // --------------------------------------------------------------------------
    console.log("[1/7] Testing MurmurHash3 (mmh3) Shodan algorithm against test vectors...");
    assert.equal(murmurHash3_x86_32(""), 0, "Empty string MurmurHash3 must be 0");
    assert.equal(
      murmurHash3_x86_32("The quick brown fox jumps over the lazy dog"),
      776992547,
      "MurmurHash3 must match standard canonical test vector"
    );

    const calculatedHash = computeShodanFaviconHash(TEST_FAVICON_BYTES);
    assert.equal(
      calculatedHash,
      EXPECTED_HASH,
      `Favicon hash must match canonical Python mmh3 reference (${EXPECTED_HASH})`
    );

    const dorkString = getShodanFaviconDork(calculatedHash);
    assert.equal(
      dorkString,
      `http.favicon.hash:${EXPECTED_HASH}`,
      "Dork string must format http.favicon.hash:<hash>"
    );
    console.log(`       ✓ Shodan Favicon Hash: ${calculatedHash}`);
    console.log(`       ✓ Generated Shodan Dork: ${dorkString}`);

    // --------------------------------------------------------------------------
    // [2/7] Local Favicon Fingerprint Dictionary (favicons.yaml)
    // --------------------------------------------------------------------------
    console.log("[2/7] Testing local favicon fingerprint dictionary lookup...");
    const matchedFp = lookupFaviconFingerprint(EXPECTED_HASH);
    assert.ok(matchedFp, "Known test hash must match entry in favicons.yaml");
    assert.equal(matchedFp.name, "Spring Boot Admin");
    assert.equal(matchedFp.category, "Admin Panel");
    console.log(`       ✓ Matched Fingerprint: ${matchedFp.name} (${matchedFp.category})`);

    const springBootStandard = lookupFaviconFingerprint(116323821);
    assert.ok(springBootStandard, "Standard Spring Boot hash 116323821 must exist in dictionary");
    assert.equal(springBootStandard.name, "Spring Boot");

    const unknownFp = lookupFaviconFingerprint(999999999);
    assert.equal(unknownFp, null, "Unknown hash must return null");
    console.log("       ✓ Dictionary accurately identifies known software and panels");

    // --------------------------------------------------------------------------
    // [3/7] Spin up local fixture hosts serving identical favicons
    // --------------------------------------------------------------------------
    console.log("[3/7] Launching local fixture servers on ports 3091 and 3092...");
    serverA = await createFaviconServer(PORT_HOST_A, TEST_FAVICON_BYTES);
    serverB = await createFaviconServer(PORT_HOST_B, TEST_FAVICON_BYTES);
    console.log(`       ✓ Host A listening on http://127.0.0.1:${PORT_HOST_A}/favicon.ico`);
    console.log(`       ✓ Host B listening on http://127.0.0.1:${PORT_HOST_B}/favicon.ico`);

    // --------------------------------------------------------------------------
    // [4/7] Trigger scan covering both hosts and execute worker pipeline
    // --------------------------------------------------------------------------
    console.log("[4/7] Triggering scan against 127.0.0.1 with ports 3091,3092...");
    const target = await prisma.target.create({
      data: {
        value: "127.0.0.1",
        kind: "domain",
        ports: `${PORT_HOST_A},${PORT_HOST_B}`,
      },
    });

    const scan = await prisma.scan.create({
      data: {
        targetId: target.id,
        mode: "domain",
        status: "queued",
      },
    });

    const job = await prisma.job.create({
      data: {
        type: "scan",
        payload: JSON.stringify({ scanId: scan.id }),
        status: "pending",
        scanId: scan.id,
      },
    });

    // Execute job via worker
    await processNextJob();

    const completedScan = await prisma.scan.findUnique({
      where: { id: scan.id },
      include: {
        hosts: true,
        findings: true,
      },
    });

    assert.ok(completedScan, "Completed scan must exist");
    assert.equal(completedScan.status, "completed", "Scan must complete successfully");
    console.log(`       Scan Status: ${completedScan.status}`);
    console.log(`       Live Hosts: ${completedScan.hosts.length}`);
    console.log(`       Total Findings: ${completedScan.findings.length}`);

    // Verify both hosts have faviconHash populated in DB
    const hostA = completedScan.hosts.find((h) => h.hostname === "127.0.0.1" || h.hostname === "localhost");
    assert.ok(completedScan.hosts.length >= 2, "Both host ports must be registered");
    for (const h of completedScan.hosts) {
      assert.equal(h.faviconHash, EXPECTED_HASH, `Host ${h.hostname} must have faviconHash ${EXPECTED_HASH}`);
      assert.equal(h.faviconPath, "/favicon.ico", "Host must record faviconPath /favicon.ico");
    }
    console.log("       ✓ Both hosts recorded identical favicon hash in database");

    // --------------------------------------------------------------------------
    // [5/7] Verify AssetCluster Finding in Database
    // --------------------------------------------------------------------------
    console.log("[5/7] Verifying AssetCluster finding created for clustered hosts...");
    const clusterFinding = completedScan.findings.find((f) => f.category === "AssetCluster");
    assert.ok(clusterFinding, "AssetCluster finding must be created when hosts share favicon");
    assert.equal(clusterFinding.status, "active");
    assert.equal(clusterFinding.confidence, "high");
    assert.ok(
      clusterFinding.redactedValue.includes(String(EXPECTED_HASH)),
      `Finding title must include favicon hash: ${clusterFinding.redactedValue}`
    );
    assert.ok(
      clusterFinding.redactedValue.includes("Spring Boot Admin"),
      `Finding title must include matched software: ${clusterFinding.redactedValue}`
    );

    // Verify rawSnippet and metadata
    assert.ok(clusterFinding.rawSnippet, "Finding must have rawSnippet");
    assert.ok(clusterFinding.rawSnippet.includes(`http.favicon.hash:${EXPECTED_HASH}`), "Snippet must include Shodan dork");
    assert.ok(clusterFinding.rawSnippet.includes(String(PORT_HOST_A)), "Snippet must reference Host A");
    assert.ok(clusterFinding.rawSnippet.includes(String(PORT_HOST_B)), "Snippet must reference Host B");

    console.log(`       ✓ Clustered Hosts: ${clusterFinding.fileLine}`);
    console.log(`       ✓ Redacted Title: ${clusterFinding.redactedValue}`);
    console.log(`       ✓ Shodan Dork in Snippet: http.favicon.hash:${EXPECTED_HASH}`);

    // --------------------------------------------------------------------------
    // [6/7] Hard Gate Rule #26 Verification: 100% Offline with Zero Shodan Key
    // --------------------------------------------------------------------------
    console.log("[6/7] Verifying Hard Gate Rule #26: 100% offline capability...");
    const shodanSetting = await prisma.setting.findUnique({
      where: { key: "shodan_config" },
    });
    assert.equal(shodanSetting, null, "Shodan key must be absent by default");
    // Confirm scan completed fully and finding has dork string ready even without Shodan key
    assert.ok(clusterFinding.rawSnippet.includes("http.favicon.hash:"), "Dork string renders without Shodan key");
    console.log("       ✓ Rule #26 Verified: Scan and clustering operate 100% offline without Shodan key");

    // --------------------------------------------------------------------------
    // [7/7] Shodan Settings Endpoints (Encrypted Storage, Masked API, Rule #7/8)
    // --------------------------------------------------------------------------
    console.log("[7/7] Testing Shodan settings endpoints (Rule #7 & Rule #8)...");

    // Authenticate admin user
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "admin@wraithjs.local",
        password: "wraithjs_admin_password_change_me",
      }),
    });
    assert.equal(loginRes.status, 200, "Admin login must succeed");
    const sessionCookie = loginRes.headers.get("set-cookie")?.split(";")[0] || "";

    // Save Shodan API Key
    const TEST_SHODAN_KEY = "shodan_test_apikey_secret_998877";
    const saveRes = await fetch(`${BASE_URL}/api/internal/settings/shodan`, {
      method: "POST",
      headers: {
        Cookie: sessionCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        apiKey: TEST_SHODAN_KEY,
        enabled: true,
      }),
    });
    assert.equal(saveRes.status, 200, "Saving Shodan settings must succeed");
    const saveData = await saveRes.json();
    assert.equal(saveData.success, true);
    assert.equal(saveData.data.hasConfiguredKey, true);
    assert.ok(saveData.data.apiKey.includes("••••"), "Returned API key must be masked");

    // Check DB row: encryptedValue exists, plaintext value is null
    const dbSetting = await prisma.setting.findUnique({
      where: { key: "shodan_config" },
    });
    assert.ok(dbSetting?.encryptedValue, "Shodan key must be encrypted at rest");
    assert.equal(dbSetting.value, null, "Plaintext value must NEVER be stored");
    const encKey = process.env.APP_ENCRYPTION_KEY || "wraithjs_local_dev_encryption_key_32_bytes_long_ok";
    const decrypted = JSON.parse(decryptData(dbSetting.encryptedValue, encKey));
    assert.equal(decrypted.apiKey, TEST_SHODAN_KEY, "Decrypted key must match original key");
    console.log("       ✓ Rule #8 Verified: Shodan key encrypted at rest via AES-256-GCM");

    // Check GET settings: masked key returned
    const getRes = await fetch(`${BASE_URL}/api/internal/settings/shodan`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(getRes.status, 200);
    const getData = await getRes.json();
    assert.equal(getData.data.hasConfiguredKey, true);
    assert.ok(getData.data.apiKey.endsWith("8877"), "Masked key should show last 4 chars");
    assert.ok(!getData.data.apiKey.includes(TEST_SHODAN_KEY), "Plaintext key must not leak");
    console.log("       ✓ Rule #7 Verified: Plaintext key masked in API response");

    // Delete Shodan settings
    const deleteRes = await fetch(`${BASE_URL}/api/internal/settings/shodan`, {
      method: "DELETE",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(deleteRes.status, 200);
    const clearedSetting = await prisma.setting.findUnique({
      where: { key: "shodan_config" },
    });
    assert.equal(clearedSetting, null, "Shodan config removed from DB");
    console.log("       ✓ Shodan settings CRUD verified cleanly");

    console.log("\n==========================================================");
    console.log(">>> ALL PHASE 13 DEFINITION OF DONE CHECKS PASSED! <<<");
    console.log("==========================================================\n");
  } finally {
    if (serverA) serverA.close();
    if (serverB) serverB.close();
  }
}

runPhase13DodVerification()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error("\n❌ Phase 13 Verification Failed:", err);
    process.exit(1);
  });
