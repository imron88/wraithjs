import http from "node:http";
import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import {
  encryptData,
  decryptData,
  getRemediationForCategory,
} from "@wraithjs/shared";
import {
  encryptRoleCredentials,
  decryptRoleCredentials,
  computeResponseShapeHash,
  probeEndpointWithRole,
  buildApplicationMap,
  groupAppMapByRoute,
  getRouteArea,
} from "./apps/worker/dist/appmap/appMapScanner.js";
import fs from "node:fs";
import { processNextJob } from "./apps/worker/dist/index.js";

const FIXTURE_PORT = 3099;
const FIXTURE_BASE_URL = `http://127.0.0.1:${FIXTURE_PORT}`;
const ADMIN_TOKEN = "admin-secret-token-xyz-987";
const USER_TOKEN = "user-secret-token-abc-123";
const ENCRYPTION_KEY = process.env.APP_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

/**
 * Creates the fixture web application with authenticated routes:
 * - /api/public/info    -> reachable by all (anonymous, user, admin)
 * - /api/user/profile   -> reachable by user and admin (requires valid auth)
 * - /admin/settings     -> reachable ONLY by admin (admin-only route)
 */
function createFixtureServer(port) {
  const server = http.createServer((req, res) => {
    const url = req.url || "/";
    const authHeader = req.headers["authorization"] || "";

    if (url === "/api/public/info") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", service: "Fixture API", version: "1.0.0" }));
      return;
    }

    if (url === "/api/user/profile") {
      if (authHeader === `Bearer ${USER_TOKEN}` || authHeader === `Bearer ${ADMIN_TOKEN}`) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ id: 42, role: authHeader.includes("admin") ? "admin" : "user", email: "user@example.com" }));
        return;
      }
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    if (url === "/admin/settings") {
      if (authHeader === `Bearer ${ADMIN_TOKEN}`) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ privileged: true, maintenanceMode: false, maxConns: 500 }));
        return;
      }
      if (authHeader === `Bearer ${USER_TOKEN}`) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Forbidden: Admin role required" }));
        return;
      }
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("404 Not Found");
  });

  return new Promise((resolve) => {
    server.listen(port, () => resolve(server));
  });
}

async function run() {
  console.log("==========================================================");
  console.log("=== Phase 17 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  // [1/6] Role Credential Encryption & Decryption at Rest (Hard Gate Rule #8 & Rule #22)
  console.log("[1/6] Testing AES-256-GCM encryption at rest for role credentials...");
  {
    const credentials = [
      { roleName: "admin", headerName: "Authorization", headerValue: `Bearer ${ADMIN_TOKEN}` },
      { roleName: "user", headerName: "Authorization", headerValue: `Bearer ${USER_TOKEN}` },
    ];

    const encrypted = encryptRoleCredentials(credentials, ENCRYPTION_KEY);
    assert.equal(encrypted.length, 2);
    assert.equal(encrypted[0].roleName, "admin");
    assert.ok(!encrypted[0].encryptedHeaderValue.includes(ADMIN_TOKEN), "Plaintext must never appear in encrypted ciphertext");
    assert.ok(encrypted[0].encryptedHeaderValue.includes(":"), "AES-256-GCM ciphertext must contain iv:tag:data structure");

    const decrypted = decryptRoleCredentials(encrypted, ENCRYPTION_KEY);
    assert.equal(decrypted.length, 2);
    assert.equal(decrypted[0].headerValue, `Bearer ${ADMIN_TOKEN}`);
    assert.equal(decrypted[1].headerValue, `Bearer ${USER_TOKEN}`);
    console.log("       ✓ AES-256-GCM token encryption and decryption verified");
    console.log("       ✓ Plaintext credentials strictly protected per Rule #8 & #22");
  }

  // [2/6] Response Shape Hash Computation (Keys/Types only, never full body)
  console.log("[2/6] Testing response shape hashing (Rule #22 privacy safeguard)...");
  {
    const jsonBody1 = JSON.stringify({ z: 1, a: "hello", m: [1, 2, 3] });
    const jsonBody2 = JSON.stringify({ a: "different", m: [4, 5, 6], z: 999 }); // same keys, different values
    const hash1 = computeResponseShapeHash("application/json", jsonBody1);
    const hash2 = computeResponseShapeHash("application/json", jsonBody2);
    assert.equal(hash1, hash2, "Identical JSON keys must yield identical response shape hash");

    const differentKeysJson = JSON.stringify({ b: 1, c: 2 });
    const hash3 = computeResponseShapeHash("application/json", differentKeysJson);
    assert.notEqual(hash1, hash3, "Different JSON keys must yield different shape hash");
    console.log(`       ✓ Response shape hash verified: "${hash1}" vs "${hash3}"`);
  }

  // [3/6] Starting Fixture Application Server
  console.log(`[3/6] Starting fixture application server on port ${FIXTURE_PORT}...`);
  const fixtureServer = await createFixtureServer(FIXTURE_PORT);
  console.log(`       ✓ Fixture app listening on ${FIXTURE_BASE_URL}`);

  try {
    // [4/6] Direct Application Map Scanner Probe
    console.log("[4/6] Testing role-replay matrix and route grouping...");
    {
      const endpoints = ["/api/public/info", "/api/user/profile", "/admin/settings"];
      const roles = [
        { roleName: "admin", headerName: "Authorization", headerValue: `Bearer ${ADMIN_TOKEN}` },
        { roleName: "user", headerName: "Authorization", headerValue: `Bearer ${USER_TOKEN}` },
      ];

      const matrix = await buildApplicationMap(FIXTURE_BASE_URL, endpoints, roles);
      assert.equal(matrix.endpoints.length, 3);
      assert.deepEqual(matrix.roles, ["anonymous", "admin", "user"]);
      assert.equal(matrix.results.length, 9); // 3 endpoints * 3 roles

      // Check admin-only route reachability
      const adminRouteAdminResult = matrix.results.find((r) => r.endpoint === "/admin/settings" && r.role === "admin");
      const adminRouteUserResult = matrix.results.find((r) => r.endpoint === "/admin/settings" && r.role === "user");
      const adminRouteAnonResult = matrix.results.find((r) => r.endpoint === "/admin/settings" && r.role === "anonymous");

      assert.ok(adminRouteAdminResult, "Admin result for /admin/settings must exist");
      assert.equal(adminRouteAdminResult.reachable, true);
      assert.equal(adminRouteAdminResult.statusCode, 200);

      assert.ok(adminRouteUserResult, "User result for /admin/settings must exist");
      assert.equal(adminRouteUserResult.reachable, false);
      assert.equal(adminRouteUserResult.statusCode, 403);

      assert.ok(adminRouteAnonResult, "Anonymous result for /admin/settings must exist");
      assert.equal(adminRouteAnonResult.reachable, false);
      assert.equal(adminRouteAnonResult.statusCode, 401);

      // Verify route grouping and area extraction
      const summaries = groupAppMapByRoute(matrix);
      assert.equal(summaries.length, 3);
      const adminSummary = summaries.find((s) => s.endpoint === "/admin/settings");
      assert.ok(adminSummary);
      assert.equal(adminSummary.area, "admin");
      assert.deepEqual(adminSummary.rolesReachable, ["admin"]);
      assert.ok(adminSummary.rolesBlocked.includes("user"));
      assert.ok(adminSummary.rolesBlocked.includes("anonymous"));

      console.log("       ✓ /admin/settings: reachable under admin (200), blocked under user (403), blocked under anon (401)");
      console.log(`       ✓ Route areas grouped correctly: ${summaries.map((s) => `${s.endpoint} (${s.area})`).join(", ")}`);
    }

    // [5/6] Full End-to-End Scan Pipeline Integration (DoD Criteria)
    console.log("[5/6] Running end-to-end scan pipeline with Application Map generation...");
    {
      // Clean any pending jobs
      await prisma.job.updateMany({
        where: { status: "pending" },
        data: { status: "completed" },
      });

      const encryptedCreds = encryptRoleCredentials(
        [
          { roleName: "admin", headerName: "Authorization", headerValue: `Bearer ${ADMIN_TOKEN}` },
          { roleName: "user", headerName: "Authorization", headerValue: `Bearer ${USER_TOKEN}` },
        ],
        ENCRYPTION_KEY
      );

      const target = await prisma.target.create({
        data: {
          value: `127.0.0.1:${FIXTURE_PORT}`,
          kind: "domain",
          ports: `${FIXTURE_PORT}`,
          metadata: JSON.stringify({
            appMapBaseUrl: FIXTURE_BASE_URL,
            encryptedRoleCredentials: encryptedCreds,
            testEndpoints: ["/api/public/info", "/api/user/profile", "/admin/settings"],
            saveForMonitoring: false, // Verify post-scan token cleanup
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

      await prisma.job.create({
        data: {
          type: "scan",
          payload: JSON.stringify({ scanId: scan.id }),
          status: "pending",
          scanId: scan.id,
        },
      });

      let completedScan = await prisma.scan.findUnique({
        where: { id: scan.id },
        include: { findings: true },
      });

      while (completedScan && completedScan.status !== "completed" && completedScan.status !== "failed") {
        await processNextJob();
        completedScan = await prisma.scan.findUnique({
          where: { id: scan.id },
          include: { findings: true },
        });
      }

      assert.equal(completedScan.status, "completed");
      console.log(`       Scan completed successfully. Total findings: ${completedScan.findings.length}`);

      // Verify Application Map findings in database
      const appMapFindings = completedScan.findings.filter((f) => f.category === "application-map");
      assert.ok(appMapFindings.length >= 3, "Must generate at least 3 application-map findings");

      // Verify Rule #22 compliance: Strictly inventory, severity is ALWAYS "info", ZERO vulnerability claims
      for (const f of appMapFindings) {
        assert.equal(f.severity, "info", `[Rule #22 VIOLATION] Application map finding severity must be 'info', got: ${f.severity}`);
        assert.ok(!f.redactedValue.toLowerCase().includes("vulnerability"), `[Rule #22 VIOLATION] Finding claims vulnerability: ${f.redactedValue}`);
      }
      console.log(`       ✓ Hard Gate Rule #22 Verified: All ${appMapFindings.length} Application Map findings are strictly 'info' inventory (no automated vulnerability claims)`);

      // Verify admin route finding
      const adminRouteFinding = appMapFindings.find((f) => f.fileLine === "/admin/settings");
      assert.ok(adminRouteFinding, "Application Map finding for /admin/settings must exist");
      const meta = JSON.parse(adminRouteFinding.metadata || "{}");
      assert.deepEqual(meta.rolesReachable, ["admin"]);
      assert.ok(meta.rolesBlocked.includes("user"));
      console.log(`       ✓ DoD Requirement Met: /admin/settings reachable under admin and not under user: ${adminRouteFinding.redactedValue}`);

      // Verify Post-Scan Token Disposal (Rule #22 / Rule #8)
      const updatedTarget = await prisma.target.findUnique({ where: { id: target.id } });
      const updatedMeta = JSON.parse(updatedTarget.metadata || "{}");
      assert.equal(updatedMeta.roleCredentials, undefined, "Plaintext tokens must not exist in target metadata");
      assert.equal(updatedMeta.encryptedRoleCredentials, undefined, "Tokens must be discarded post-scan when not saved for monitoring");
      console.log("       ✓ Hard Gate Rule #22 & #8 Verified: Role tokens discarded post-scan");
    }

    // [6/6] Report Generation & Remediation Guidance
    console.log("[6/6] Testing Application Map HTML report template & remediation...");
    {
      const reportSrc = fs.readFileSync("./apps/web/lib/reports/generateReportHtml.ts", "utf-8");
      assert.ok(reportSrc.includes("Application Map (Role-Based Access Inventory)"), "HTML report template must contain Application Map header");
      assert.ok(reportSrc.includes("Rule #22 Compliance Notice"), "HTML report template must contain Rule #22 notice");
      assert.ok(reportSrc.includes("rolesReachable"), "HTML report template must render rolesReachable");
      assert.ok(reportSrc.includes("rolesBlocked"), "HTML report template must render rolesBlocked");
      console.log("       ✓ Application Map report template verified with Rule #22 notice and route inventory table");

      const rem = getRemediationForCategory("application-map");
      assert.equal(rem.category, "application-map");
      assert.ok(rem.steps.length >= 4);
      console.log(`       ✓ Remediation guide verified: "${rem.title}"`);
    }

    console.log("\n==========================================================");
    console.log(">>> ALL PHASE 17 DEFINITION OF DONE CHECKS PASSED! <<<");
    console.log("==========================================================\n");
  } finally {
    fixtureServer.close();
  }
}

run().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
