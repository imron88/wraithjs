import http from "node:http";
import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import {
  extractOrgBaseName,
  generateBucketPermutations,
  extractSampleObjectNames,
  getRemediationForCategory,
} from "@wraithjs/shared";
import {
  probeBucket,
  discoverTargetBuckets,
  getBucketPublicUrl,
} from "./apps/worker/dist/bucket/bucketProber.js";
import { processNextJob } from "./apps/worker/dist/index.js";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const MOCK_STORAGE_PORT = 3085;

/**
 * Mock HTTP server simulating cloud storage endpoints (S3, GCS, Azure)
 * and tracking all incoming HTTP methods to verify Rule #23 (no write/delete).
 */
function createMockCloudStorageServer(port) {
  const recordedMethods = [];

  const publicS3Xml = `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <Name>target-assets</Name>
  <Prefix></Prefix>
  <MaxKeys>1000</MaxKeys>
  <IsTruncated>false</IsTruncated>
  <Contents>
    <Key>database-backup.sql.gz</Key>
    <LastModified>2026-01-01T12:00:00.000Z</LastModified>
    <Size>104857600</Size>
  </Contents>
  <Contents>
    <Key>employees.csv</Key>
    <LastModified>2026-01-02T14:30:00.000Z</LastModified>
    <Size>204800</Size>
  </Contents>
  <Contents>
    <Key>secrets-credentials.env</Key>
    <LastModified>2026-01-03T09:15:00.000Z</LastModified>
    <Size>1024</Size>
  </Contents>
</ListBucketResult>`;

  const privateS3Xml = `<?xml version="1.0" encoding="UTF-8"?>
<Error>
  <Code>AccessDenied</Code>
  <Message>Access Denied</Message>
</Error>`;

  const notFoundS3Xml = `<?xml version="1.0" encoding="UTF-8"?>
<Error>
  <Code>NoSuchBucket</Code>
  <Message>The specified bucket does not exist</Message>
</Error>`;

  const server = http.createServer((req, res) => {
    recordedMethods.push({
      method: req.method,
      url: req.url,
    });

    const url = req.url || "/";

    // 1. Public listable bucket
    if (url.includes("target-assets") || url.includes("public-bucket")) {
      res.writeHead(200, {
        "Content-Type": "application/xml",
        "Content-Length": Buffer.byteLength(publicS3Xml),
      });
      res.end(publicS3Xml);
      return;
    }

    // 2. Private protected bucket
    if (url.includes("private-bucket") || url.includes("target-backup")) {
      res.writeHead(403, {
        "Content-Type": "application/xml",
        "Content-Length": Buffer.byteLength(privateS3Xml),
      });
      res.end(privateS3Xml);
      return;
    }

    // 3. Non-existent bucket (404)
    res.writeHead(404, {
      "Content-Type": "application/xml",
      "Content-Length": Buffer.byteLength(notFoundS3Xml),
    });
    res.end(notFoundS3Xml);
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      resolve({ server, recordedMethods });
    });
  });
}

async function runPhase15DodVerification() {
  console.log("==========================================================");
  console.log("=== Phase 15 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  let mockStorage = null;

  try {
    // --------------------------------------------------------------------------
    // [1/6] Permutation Generator & Object Sample Extractor
    // --------------------------------------------------------------------------
    console.log("[1/6] Testing bucket permutation generator & sample parser...");
    assert.equal(extractOrgBaseName("target.local"), "target");
    assert.equal(extractOrgBaseName("https://api.acme-corp.com:8443"), "acme-corp");

    const perms = generateBucketPermutations("target.local", 25);
    assert.ok(perms.length <= 25, "Permutations must respect limit");
    assert.ok(perms.includes("target"), "Must include exact base");
    assert.ok(perms.includes("target-assets"), "Must include target-assets");
    assert.ok(perms.includes("target-backup"), "Must include target-backup");
    console.log(`       ✓ Generated ${perms.length} bounded permutations (e.g. ${perms.slice(0, 4).join(", ")})`);

    const remGuide = getRemediationForCategory("cloud-storage-exposure");
    assert.equal(remGuide.category, "cloud-storage-exposure");
    assert.ok(remGuide.steps.length >= 3);
    console.log("       ✓ Remediation guide for cloud-storage-exposure registered");

    // --------------------------------------------------------------------------
    // [2/6] Hard Gate Rule #23 Verification (Strictly Read-Only)
    // --------------------------------------------------------------------------
    console.log("[2/6] Verifying Hard Gate Rule #23: Strictly read-only GET/HEAD queries...");
    const fixtureBase = `http://127.0.0.1:${MOCK_STORAGE_PORT}`;
    mockStorage = await createMockCloudStorageServer(MOCK_STORAGE_PORT);
    console.log(`       ✓ Mock cloud storage server listening on port ${MOCK_STORAGE_PORT}`);

    // Verify canonical URL builders
    const s3Url = getBucketPublicUrl("test-bucket", "s3");
    assert.equal(s3Url, "https://test-bucket.s3.amazonaws.com/");
    const gcsUrl = getBucketPublicUrl("test-bucket", "gcs");
    assert.equal(gcsUrl, "https://storage.googleapis.com/test-bucket/");
    const azureUrl = getBucketPublicUrl("test-bucket", "azure");
    assert.ok(azureUrl.includes("blob.core.windows.net"));

    // --------------------------------------------------------------------------
    // [3/6] Fixture Public Listable S3 Bucket Detection
    // --------------------------------------------------------------------------
    console.log("[3/6] Probing fixture public listable S3 bucket...");
    const publicResult = await probeBucket("public-bucket", "s3", {
      mockBaseUrls: { s3: fixtureBase },
    });

    assert.ok(publicResult, "Public bucket must be identified as discovered");
    assert.equal(publicResult.listable, true, "Bucket must be flagged as listable");
    assert.equal(publicResult.readable, true, "Bucket must be flagged as readable");
    assert.equal(publicResult.provider, "s3");
    assert.ok(publicResult.sampleObjects.length >= 2, "Must extract sample objects");
    assert.ok(publicResult.sampleObjects.includes("database-backup.sql.gz"));
    assert.ok(publicResult.sampleObjects.includes("employees.csv"));
    console.log(`       ✓ Publicly listable bucket detected: ${publicResult.bucketName}`);
    console.log(`       ✓ Discovered sample objects: ${publicResult.sampleObjects.join(", ")}`);

    // --------------------------------------------------------------------------
    // [4/6] Fixture Private & Non-Existent Buckets Produce Zero Findings
    // --------------------------------------------------------------------------
    console.log("[4/6] Probing private (403) and non-existent (404) buckets...");
    const privateResult = await probeBucket("private-bucket", "s3", {
      mockBaseUrls: { s3: fixtureBase },
    });
    assert.equal(privateResult, null, "Private bucket (403) must produce null finding");

    const notFoundResult = await probeBucket("non-existent-bucket-xyz", "s3", {
      mockBaseUrls: { s3: fixtureBase },
    });
    assert.equal(notFoundResult, null, "Non-existent bucket (404) must produce null finding");
    console.log("       ✓ Private (403) and non-existent (404) buckets produce zero findings");

    // Assert that ALL requests recorded by mock server were GET or HEAD
    for (const req of mockStorage.recordedMethods) {
      assert.ok(
        req.method === "GET" || req.method === "HEAD",
        `[SECURITY ERROR] Method must be GET or HEAD, got: ${req.method}`
      );
    }
    console.log(`       ✓ Rule #23 Verified: 100% of ${mockStorage.recordedMethods.length} requests were read-only GET/HEAD`);

    // --------------------------------------------------------------------------
    // [5/6] Full Pipeline E2E with Cloud Storage Bucket Discovery
    // --------------------------------------------------------------------------
    console.log("[5/6] Running full scan pipeline with cloud storage bucket discovery...");

    // Clean up any stale pending jobs
    await prisma.job.updateMany({
      where: { status: "pending" },
      data: { status: "completed" },
    });

    const target = await prisma.target.create({
      data: {
        value: "target.local",
        kind: "domain",
        metadata: JSON.stringify({
          mockBucketBaseUrls: {
            s3: fixtureBase,
            gcs: fixtureBase,
            azure: fixtureBase,
          },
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

    const job = await prisma.job.create({
      data: {
        type: "scan",
        payload: JSON.stringify({ scanId: scan.id }),
        status: "pending",
        scanId: scan.id,
      },
    });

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
    console.log(`       Total Findings: ${completedScan.findings.length}`);

    // Verify cloud-storage-exposure finding in DB
    const bucketFinding = completedScan.findings.find((f) => f.category === "cloud-storage-exposure");
    assert.ok(bucketFinding, "cloud-storage-exposure finding must be created in DB");
    assert.equal(bucketFinding.severity, "high");
    assert.equal(bucketFinding.status, "active");
    assert.ok(bucketFinding.redactedValue.includes("target-assets"));
    assert.ok(bucketFinding.rawSnippet, "Finding must have rawSnippet");
    assert.ok(bucketFinding.rawSnippet.includes("database-backup.sql.gz"));

    console.log(`       ✓ Discovered finding: ${bucketFinding.redactedValue}`);
    console.log(`       ✓ Finding snippet contains sample object keys without bulk download`);

    // --------------------------------------------------------------------------
    // [6/6] Web UI & Finding Inspection Verification
    // --------------------------------------------------------------------------
    console.log("[6/6] Testing Web UI & Findings API...");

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

    // Fetch findings for scan
    const findingsRes = await fetch(`${BASE_URL}/api/internal/findings?scanId=${scan.id}`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(findingsRes.status, 200, "GET /api/internal/findings must return 200");
    const findingsData = await findingsRes.json();
    const apiBucketFinding = findingsData.findings?.find(
      (f) => f.category === "cloud-storage-exposure"
    );
    assert.ok(apiBucketFinding, "Findings API must return cloud-storage-exposure finding");
    console.log(`       ✓ Findings API returned: ${apiBucketFinding.redactedValue}`);

    console.log("\n==========================================================");
    console.log(">>> ALL PHASE 15 DEFINITION OF DONE CHECKS PASSED! <<<");
    console.log("==========================================================\n");
    process.exit(0);
  } catch (err) {
    console.error("\n❌ Phase 15 Verification Failed:", err);
    process.exit(1);
  } finally {
    if (mockStorage?.server) {
      mockStorage.server.close();
    }
  }
}

runPhase15DodVerification();
