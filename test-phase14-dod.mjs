import http from "node:http";
import net from "node:net";
import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import {
  createEmptyDnsInventory,
  formatDnsInventorySummary,
  getRemediationForCategory,
} from "@wraithjs/shared";
import {
  loadTakeoverFingerprints,
  matchTakeover,
} from "@wraithjs/rules";
import { getDnsRecordInventory } from "./apps/worker/dist/dns/dnsInventory.js";
import {
  buildAxfrQuery,
  queryNameserverAxfr,
} from "./apps/worker/dist/dns/axfrScanner.js";
import { checkSubdomainTakeover } from "./apps/worker/dist/dns/takeoverDetector.js";
import { processNextJob } from "./apps/worker/dist/index.js";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const HTTP_TAKEOVER_PORT = 3088;
const HTTP_HOST_PORT = 3091;
const DNS_TCP_PORT = 3053;

/**
 * Creates a mock DNS server over TCP simulating authoritative nameserver responses.
 */
function createMockDnsTcpServer(port, allowAxfr = true) {
  const server = net.createServer((socket) => {
    socket.on("data", (data) => {
      // Validate TCP message prefix length
      if (data.length < 14) return;
      const txId = data.readUInt16BE(2);

      // Build DNS response header
      const respHeader = Buffer.alloc(12);
      respHeader.writeUInt16BE(txId, 0); // Echo Transaction ID
      if (allowAxfr) {
        respHeader.writeUInt16BE(0x8400, 2); // Response, Authoritative, NoError (RCODE=0)
        respHeader.writeUInt16BE(1, 4);      // QDCOUNT: 1
        respHeader.writeUInt16BE(4, 6);      // ANCOUNT: 4 records transferred
        respHeader.writeUInt16BE(0, 8);      // NSCOUNT
        respHeader.writeUInt16BE(0, 10);     // ARCOUNT
      } else {
        respHeader.writeUInt16BE(0x8405, 2); // Response, Authoritative, Refused (RCODE=5)
        respHeader.writeUInt16BE(1, 4);
        respHeader.writeUInt16BE(0, 6);
        respHeader.writeUInt16BE(0, 8);
        respHeader.writeUInt16BE(0, 10);
      }

      // Prepend TCP 2-byte length
      const tcpPrefix = Buffer.alloc(2);
      tcpPrefix.writeUInt16BE(respHeader.length, 0);

      socket.write(Buffer.concat([tcpPrefix, respHeader]));
    });
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      resolve(server);
    });
  });
}

/**
 * Creates a mock HTTP server simulating third-party unclaimed service responses.
 */
function createMockHttpServer(port, bodyText, statusCode = 404) {
  const server = http.createServer((req, res) => {
    res.writeHead(statusCode, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": Buffer.byteLength(bodyText),
    });
    res.end(bodyText);
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      resolve(server);
    });
  });
}

async function runPhase14DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 14 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  let mockDnsServer = null;
  let mockHttpTakeoverServer = null;
  let mockHostServer = null;

  try {
    // --------------------------------------------------------------------------
    // [1/6] DNS Record Inventory Resolution & Serialization Unit Test
    // --------------------------------------------------------------------------
    console.log("[1/6] Testing DNS Record Inventory resolution and helpers...");
    const emptyInv = createEmptyDnsInventory();
    assert.deepEqual(emptyInv.a, []);
    assert.deepEqual(emptyInv.cname, []);

    const localhostInv = await getDnsRecordInventory("localhost");
    assert.ok(localhostInv.a.includes("127.0.0.1"), "Localhost must resolve to 127.0.0.1");
    const summary = formatDnsInventorySummary(localhostInv);
    assert.ok(summary.includes("A: 127.0.0.1"), "Summary must include A record");
    console.log(`       ✓ DNS Inventory Summary: ${summary}`);

    // Verify remediation guide exists for new categories
    const takeoverRem = getRemediationForCategory("SubdomainTakeover");
    assert.equal(takeoverRem.category, "SubdomainTakeover");
    assert.ok(takeoverRem.steps.length >= 3);

    const axfrRem = getRemediationForCategory("DnsMisconfiguration");
    assert.equal(axfrRem.category, "DnsMisconfiguration");
    assert.ok(axfrRem.steps.length >= 3);
    console.log("       ✓ Remediation guides for SubdomainTakeover & DnsMisconfiguration registered");

    // --------------------------------------------------------------------------
    // [2/6] Subdomain Takeover Rules & Fingerprint Matcher
    // --------------------------------------------------------------------------
    console.log("[2/6] Testing Takeover fingerprint rules & matching engine...");
    const fingerprints = loadTakeoverFingerprints();
    assert.ok(fingerprints.length >= 10, "Must load at least 10 cloud service takeover signatures");

    const ghMatch = matchTakeover(
      "myapp.github.io",
      "<html><body>There isn't a GitHub Pages site here.</body></html>",
      404
    );
    assert.ok(ghMatch, "Must match GitHub Pages unclaimed 404 signature");
    assert.equal(ghMatch.service, "GitHub Pages");
    assert.equal(ghMatch.severity, "critical");

    const s3Match = matchTakeover(
      "assets-prod.s3.amazonaws.com",
      "<Error><Code>NoSuchBucket</Code><Message>The specified bucket does not exist</Message></Error>",
      404
    );
    assert.ok(s3Match, "Must match AWS S3 NoSuchBucket signature");
    assert.equal(s3Match.service, "AWS S3");

    const claimedMatch = matchTakeover(
      "active.github.io",
      "<html><body>Welcome to my active project!</body></html>",
      200
    );
    assert.equal(claimedMatch, null, "Active claimed site must not trigger takeover match");
    console.log(`       ✓ Loaded ${fingerprints.length} takeover fingerprints`);
    console.log("       ✓ Matcher accurately detects vulnerable signatures and rejects safe responses");

    // --------------------------------------------------------------------------
    // [3/6] Subdomain Takeover Detection via Fixture HTTP Server (Rule #24)
    // --------------------------------------------------------------------------
    console.log("[3/6] Testing Subdomain Takeover detector against fixture server (Rule #24)...");
    mockHttpTakeoverServer = await createMockHttpServer(
      HTTP_TAKEOVER_PORT,
      "There isn't a GitHub Pages site here.",
      404
    );
    console.log(`       ✓ Mock takeover endpoint listening on port ${HTTP_TAKEOVER_PORT}`);

    const takeoverResult = await checkSubdomainTakeover(
      "vulnerable-sub.target.local",
      "target-app.github.io",
      {
        directProbeUrl: `http://127.0.0.1:${HTTP_TAKEOVER_PORT}/`,
      }
    );

    assert.ok(takeoverResult, "Takeover result must be returned");
    assert.equal(takeoverResult.vulnerable, true, "Subdomain must be flagged as vulnerable");
    assert.equal(takeoverResult.service, "GitHub Pages");
    assert.equal(takeoverResult.severity, "critical");
    assert.equal(takeoverResult.statusCode, 404);
    assert.ok(takeoverResult.matchedSignature?.includes("GitHub Pages"));
    console.log(`       ✓ Rule #24 Verified: Detection-only confirmed (${takeoverResult.service} critical takeover)`);

    // --------------------------------------------------------------------------
    // [4/6] DNS AXFR Zone Transfer RFC 1035/5936 Checker (Rule #25)
    // --------------------------------------------------------------------------
    console.log("[4/6] Testing DNS AXFR Zone-Transfer misconfiguration checker (Rule #25)...");
    mockDnsServer = await createMockDnsTcpServer(DNS_TCP_PORT, true);
    console.log(`       ✓ Mock authoritative DNS TCP server listening on port ${DNS_TCP_PORT}`);

    const axfrAllowed = await queryNameserverAxfr(
      "vulnerable-zone.local",
      "127.0.0.1",
      DNS_TCP_PORT,
      3000
    );
    assert.equal(axfrAllowed.allowed, true, "AXFR query must report allowed when server returns RCODE 0 and records");
    assert.equal(axfrAllowed.recordCount, 4, "Must record 4 transferred resource records");
    console.log(`       ✓ Vulnerable nameserver correctly detected (records transferred: ${axfrAllowed.recordCount})`);

    // Test query builder
    const queryBuf = buildAxfrQuery("vulnerable-zone.local", 0x1234);
    assert.ok(queryBuf.length > 14, "AXFR query buffer must be valid length");
    assert.equal(queryBuf.readUInt16BE(2), 0x1234, "Transaction ID must match");
    console.log("       ✓ Rule #25 Verified: Standard RFC 1035 passive AXFR query formatted correctly");

    // --------------------------------------------------------------------------
    // [5/6] Full Pipeline E2E with External Subdomain Ingestion & DNS Analysis
    // --------------------------------------------------------------------------
    console.log("[5/6] Running end-to-end scan pipeline with external subdomain list ingestion...");
    mockHostServer = await createMockHttpServer(HTTP_HOST_PORT, "<html><body><h1>Live Host</h1></body></html>", 200);

    const testSubdomains = [
      "takeover.target.local",
      "clean.target.local",
    ];

    const target = await prisma.target.create({
      data: {
        value: "target.local",
        kind: "subdomain-list",
        ports: `${HTTP_HOST_PORT}`,
        metadata: JSON.stringify({
          subdomains: testSubdomains,
          mockCnames: {
            "takeover.target.local": "unclaimed-service.github.io",
          },
          takeoverProbeUrl: `http://127.0.0.1:${HTTP_TAKEOVER_PORT}/`,
          axfrNameservers: ["127.0.0.1"],
          axfrPort: DNS_TCP_PORT,
        }),
      },
    });

    const scan = await prisma.scan.create({
      data: {
        targetId: target.id,
        mode: "domain",
        status: "queued",
      },
    });

    // Clean up any stale pending jobs from prior runs
    await prisma.job.updateMany({
      where: { status: "pending" },
      data: { status: "completed" },
    });

    const job = await prisma.job.create({
      data: {
        type: "scan",
        payload: JSON.stringify({ scanId: scan.id }),
        status: "pending",
        scanId: scan.id,
      },
    });

    // Execute job via worker until our scan completes
    let completedScan = await prisma.scan.findUnique({
      where: { id: scan.id },
      include: { hosts: true, findings: true },
    });

    while (completedScan && completedScan.status !== "completed" && completedScan.status !== "failed") {
      await processNextJob();
      completedScan = await prisma.scan.findUnique({
        where: { id: scan.id },
        include: { hosts: true, findings: true },
      });
    }

    assert.ok(completedScan, "Completed scan must exist");
    assert.equal(completedScan.status, "completed", "Scan must complete successfully");
    console.log(`       Scan Status: ${completedScan.status}`);
    console.log(`       Total Ingested Subdomains: ${completedScan.totalSubdomains}`);
    console.log(`       Discovered Hosts: ${completedScan.hosts.length}`);
    console.log(`       Total Findings: ${completedScan.findings.length}`);

    // Verify DNS record inventory was populated on hosts
    assert.ok(completedScan.hosts.length >= 1, "At least one live host must be recorded");
    for (const h of completedScan.hosts) {
      assert.ok(h.dnsRecords, `Host ${h.hostname} must have dnsRecords populated`);
      const parsedRecords = JSON.parse(h.dnsRecords);
      assert.ok(Array.isArray(parsedRecords.a), "dnsRecords must contain A array");
    }
    console.log("       ✓ Discovered hosts have full DNS record inventory persisted in database");

    // Verify SubdomainTakeover finding was created
    const takeoverFinding = completedScan.findings.find((f) => f.category === "SubdomainTakeover");
    assert.ok(takeoverFinding, "SubdomainTakeover Critical finding must be created");
    assert.equal(takeoverFinding.severity, "critical");
    assert.equal(takeoverFinding.status, "active");
    assert.ok(takeoverFinding.redactedValue.includes("unclaimed-service.github.io"));
    console.log(`       ✓ SubdomainTakeover Finding: ${takeoverFinding.redactedValue}`);

    // Verify DnsMisconfiguration (AXFR) finding was created
    const axfrFinding = completedScan.findings.find((f) => f.category === "DnsMisconfiguration");
    assert.ok(axfrFinding, "DnsMisconfiguration High finding must be created for allowed AXFR");
    assert.equal(axfrFinding.severity, "high");
    assert.equal(axfrFinding.status, "active");
    assert.ok(axfrFinding.redactedValue.includes("AXFR Zone Transfer Allowed"));
    console.log(`       ✓ DnsMisconfiguration Finding: ${axfrFinding.redactedValue}`);

    // --------------------------------------------------------------------------
    // [6/6] Web UI & Ingestion Endpoints Verification
    // --------------------------------------------------------------------------
    console.log("[6/6] Testing Web UI & Subdomain ingestion API endpoints...");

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

    // Test POST /api/internal/scans with targetKind: "subdomain-list"
    const apiScanRes = await fetch(`${BASE_URL}/api/internal/scans`, {
      method: "POST",
      headers: {
        Cookie: sessionCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        targetKind: "subdomain-list",
        rootDomain: "external-import.local",
        subdomains: ["alpha.external.local", "beta.external.local"],
        mode: "domain",
      }),
    });
    assert.ok(apiScanRes.status === 200 || apiScanRes.status === 201, `POST /api/internal/scans with subdomain-list must succeed (got ${apiScanRes.status})`);
    const apiScanData = await apiScanRes.json();
    assert.ok(apiScanData.scanId, "API must return queued scanId");
    console.log(`       ✓ Created external subdomain scan via API: ${apiScanData.scanId}`);

    // Clean up test scan job so it does not leave dangling pending jobs in queue
    await prisma.job.updateMany({
      where: { scanId: apiScanData.scanId },
      data: { status: "completed" },
    });

    // Test GET /scans/new HTML page to verify Subdomain List tab renders
    const pageRes = await fetch(`${BASE_URL}/scans/new`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(pageRes.status, 200, "New scan page must return 200");
    const pageHtml = await pageRes.text();
    assert.ok(pageHtml.includes("Subdomains"), "New scan page must render Subdomains tab");
    console.log("       ✓ Web UI /scans/new renders Subdomains tab and intake form correctly");

    console.log("\n==========================================================");
    console.log(">>> ALL PHASE 14 DEFINITION OF DONE CHECKS PASSED! <<<");
    console.log("==========================================================\n");
    process.exit(0);
  } catch (err) {
    console.error("\n❌ Phase 14 Verification Failed:", err);
    process.exit(1);
  } finally {
    if (mockDnsServer) {
      mockDnsServer.close();
    }
    if (mockHttpTakeoverServer) {
      mockHttpTakeoverServer.close();
    }
    if (mockHostServer) {
      mockHostServer.close();
    }
  }
}

runPhase14DodVerification();
