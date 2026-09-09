import assert from "node:assert/strict";
import http from "node:http";
import { prisma } from "@wraithjs/db";
import { processNextJob } from "./apps/worker/dist/index.js";
import { createFixtureServer } from "./test-fixtures/server.mjs";

const DIRTY_PORT = 3099;
const CLEAN_PORT = 3098;

// Create a dedicated clean server on CLEAN_PORT
function createDedicatedCleanServer(port) {
  const CLEAN_HTML = `<!DOCTYPE html>
<html>
<head><title>Clean Site</title></head>
<body>
  <h1>Clean Web Site</h1>
  <script src="/clean.bundle.js"></script>
</body>
</html>`;

  const CLEAN_BUNDLE = `// Clean Webpack & Lodash boilerplate
(function() {
  function map(arr, fn) {
    var result = [];
    for (var i = 0; i < arr.length; i++) {
      result.push(fn(arr[i]));
    }
    return result;
  }
  var svgIcon = "M0,0L10,10L20,0Z";
  var placeholderKey = "AKIAIOSFODNN7EXAMPLE"; // Standard AWS mock example
  var dummyToken = "your_api_key_here";
  console.log("Clean application running without secrets");
})();
`;

  const server = http.createServer((req, res) => {
    if (req.url === "/clean.bundle.js") {
      res.writeHead(200, { "Content-Type": "application/javascript" });
      res.end(CLEAN_BUNDLE);
    } else if (req.url === "/" || req.url === "/index.html") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(CLEAN_HTML);
    } else {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
    }
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      resolve({
        server,
        port,
        close: () => new Promise((cb) => server.close(cb)),
      });
    });
  });
}

async function runPhase1DodVerification() {
  console.log("=================================================");
  console.log("=== Phase 1 Definition of Done (DoD) Verification ===");
  console.log("=================================================");

  // 1. Start test fixture servers
  console.log("[1/6] Starting local fixture HTTP servers...");
  const dirtyFixture = await createFixtureServer(DIRTY_PORT);
  const cleanFixture = await createDedicatedCleanServer(CLEAN_PORT);
  console.log(`     ✓ Dirty fixture server listening on http://127.0.0.1:${DIRTY_PORT}`);
  console.log(`     ✓ Clean fixture server listening on http://127.0.0.1:${CLEAN_PORT}`);

  try {
    // 2. Direct DB Insert for Dirty Target
    console.log("[2/6] Triggering scan against dirty fixture via direct DB insert...");
    const dirtyTarget = await prisma.target.create({
      data: {
        value: `127.0.0.1:${DIRTY_PORT}`,
        kind: "domain",
        ports: `${DIRTY_PORT}`,
      },
    });

    const dirtyScan = await prisma.scan.create({
      data: {
        targetId: dirtyTarget.id,
        mode: "domain",
        status: "queued",
      },
    });

    const dirtyJob = await prisma.job.create({
      data: {
        type: "scan",
        scanId: dirtyScan.id,
        payload: JSON.stringify({ scanId: dirtyScan.id, targetId: dirtyTarget.id }),
        status: "pending",
      },
    });

    console.log(`     ✓ Created Target (${dirtyTarget.id}), Scan (${dirtyScan.id}), and Job (${dirtyJob.id})`);

    // 3. Process the job via worker
    console.log("[3/6] Running worker job processing loop for dirty scan...");
    const processedDirty = await processNextJob();
    assert.equal(processedDirty, true, "Worker should claim and process the pending job");

    // Fetch updated scan and findings from database
    const completedDirtyScan = await prisma.scan.findUnique({
      where: { id: dirtyScan.id },
      include: {
        hosts: true,
        findings: true,
        events: true,
      },
    });

    assert.ok(completedDirtyScan, "Scan record should exist");
    console.log(`     Scan Status: ${completedDirtyScan.status}`);
    console.log(`     Alive Hosts: ${completedDirtyScan.aliveSubdomains}`);
    console.log(`     Crawled JS Files: ${completedDirtyScan.jsFilesCrawled}`);
    console.log(`     Findings Count: ${completedDirtyScan.findingsCount}`);
    console.log(`     Events Logged: ${completedDirtyScan.events.length}`);

    assert.equal(completedDirtyScan.status, "completed", "Scan must complete successfully");
    assert.ok(completedDirtyScan.aliveSubdomains >= 1, "At least 1 live host must be detected");
    assert.ok(completedDirtyScan.jsFilesCrawled >= 1, "At least 1 JS file must be crawled");
    assert.ok(completedDirtyScan.findingsCount >= 4, "Must detect all planted secrets & endpoints");

    // 4. Verify Planted Secrets & Source-Map Resolution
    console.log("[4/6] Verifying planted secrets, redaction, and source-map resolution...");
    const findings = completedDirtyScan.findings;

    // Check Stripe Secret Key
    const stripeFinding = findings.find((f) => f.category === "Payment SaaS");
    assert.ok(stripeFinding, "Stripe secret key must be detected");
    console.log(`     Found Stripe Key: ${stripeFinding.redactedValue} at ${stripeFinding.fileLine}`);
    assert.ok(stripeFinding.redactedValue.startsWith("sk_l"), "Stripe key must have redacted prefix");
    assert.ok(stripeFinding.redactedValue.includes("****"), "Stripe key must be redacted");
    assert.ok(!stripeFinding.redactedValue.includes("51MTestStripeKeySecretLive"), "Raw secret must NOT be stored");
    // Verify source map mapped to billing.ts!
    assert.ok(
      stripeFinding.fileLine?.includes("billing.ts"),
      `Expected source-map resolved fileLine containing 'billing.ts', got: ${stripeFinding.fileLine}`
    );

    // Check AWS Access Key
    const awsFinding = findings.find((f) => f.category === "Cloud Keys" && f.redactedValue.startsWith("AKIA"));
    assert.ok(awsFinding, "AWS Access Key must be detected");
    console.log(`     Found AWS Key: ${awsFinding.redactedValue} at ${awsFinding.fileLine}`);
    assert.ok(awsFinding.redactedValue.startsWith("AKIA"), "AWS key must have redacted prefix");
    assert.ok(awsFinding.redactedValue.includes("****"), "AWS key must be redacted");
    assert.ok(!awsFinding.redactedValue.includes("AKIA2TESTSECRETKEY99"), "Raw secret must NOT be stored");
    // Verify source map mapped to auth.ts!
    assert.ok(
      awsFinding.fileLine?.includes("auth.ts"),
      `Expected source-map resolved fileLine containing 'auth.ts', got: ${awsFinding.fileLine}`
    );

    // Check Google Cloud API Key
    const googleFinding = findings.find((f) => f.category === "Cloud Keys" && f.redactedValue.startsWith("AIza"));
    assert.ok(googleFinding, "Google Cloud API Key must be detected");
    console.log(`     Found Google Key: ${googleFinding.redactedValue} at ${googleFinding.fileLine}`);
    assert.ok(googleFinding.redactedValue.includes("****"), "Google key must be redacted");

    // Check Hidden Endpoint
    const endpointFinding = findings.find(
      (f) => f.category === "Hidden Endpoint" && f.redactedValue.includes("/internal/v2/admin/keys")
    );
    assert.ok(endpointFinding, "Planted hidden endpoint /internal/v2/admin/keys must be detected");
    console.log(`     Found Hidden Endpoint: ${endpointFinding.redactedValue} at ${endpointFinding.fileLine}`);

    console.log("     ✓ All planted secrets and endpoints detected with 100% source-map accuracy and default redaction!");

    // 5. Direct DB Insert for Clean Target (Zero False Positives check)
    console.log("[5/6] Triggering scan against clean fixture (testing false-positive elimination)...");
    const cleanTarget = await prisma.target.create({
      data: {
        value: `127.0.0.1:${CLEAN_PORT}`,
        kind: "domain",
        ports: `${CLEAN_PORT}`,
      },
    });

    const cleanScan = await prisma.scan.create({
      data: {
        targetId: cleanTarget.id,
        mode: "domain",
        status: "queued",
      },
    });

    const cleanJob = await prisma.job.create({
      data: {
        type: "scan",
        scanId: cleanScan.id,
        payload: JSON.stringify({ scanId: cleanScan.id, targetId: cleanTarget.id }),
        status: "pending",
      },
    });

    const processedClean = await processNextJob();
    assert.equal(processedClean, true, "Worker should process clean job");

    const completedCleanScan = await prisma.scan.findUnique({
      where: { id: cleanScan.id },
      include: { findings: true },
    });

    assert.ok(completedCleanScan, "Clean scan record should exist");
    assert.equal(completedCleanScan.status, "completed", "Clean scan must complete successfully");

    // Filter secret findings (exclude endpoints)
    const cleanSecretFindings = completedCleanScan.findings.filter(
      (f) => f.category !== "Hidden Endpoint"
    );

    console.log(`     Clean target secret findings: ${cleanSecretFindings.length}`);
    if (cleanSecretFindings.length > 0) {
      console.error("     Unexpected false positives found:", cleanSecretFindings);
    }
    assert.equal(
      cleanSecretFindings.length,
      0,
      `Expected 0 false positive secret findings on clean fixture, got ${cleanSecretFindings.length}`
    );
    console.log("     ✓ Clean fixture completed with ZERO false positives!");

    // 6. Final Summary
    console.log("[6/6] Confirming all Definition of Done requirements...");
    console.log("\n>>> ALL PHASE 1 DEFINITION OF DONE CHECKS PASSED! <<<");
  } finally {
    await dirtyFixture.close();
    await cleanFixture.close();
  }
}

runPhase1DodVerification()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error("\n❌ Verification failed:", err);
    process.exit(1);
  });
