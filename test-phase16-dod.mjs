import http from "node:http";
import assert from "node:assert/strict";
import { prisma } from "@wraithjs/db";
import {
  detectTechStack,
  extractGeneratorMeta,
  getRemediationForCategory,
} from "@wraithjs/shared";
import {
  loadExposureTemplates,
  matchExposure,
} from "./packages/rules/dist/index.js";
import {
  scanHostExposures,
  sanitizeExposureSnippet,
} from "./apps/worker/dist/exposure/exposureScanner.js";
import { processNextJob } from "./apps/worker/dist/index.js";

const WEB_PORT = 3007;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const VULN_FIXTURE_PORT = 3087;
const CLEAN_FIXTURE_PORT = 3088;

/**
 * Creates the vulnerable fixture server with exposed .git, debug pprof, and .env
 */
function createVulnerableServer(port) {
  const server = http.createServer((req, res) => {
    const url = req.url || "/";

    if (url === "/") {
      res.writeHead(200, {
        "Content-Type": "text/html",
        "Server": "nginx/1.24.0",
        "X-Powered-By": "Next.js",
      });
      res.end(`<!DOCTYPE html><html><head><meta name="generator" content="Next.js 15"><title>Vulnerable App</title></head><body><div id="__next" data-reactroot=""><script id="__NEXT_DATA__">{}</script></div></body></html>`);
      return;
    }

    if (url === "/.git/HEAD") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("ref: refs/heads/main\n");
      return;
    }

    if (url === "/debug/pprof/") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("Types of profiles available:\ngoroutine\nheap\nthreadcreate\n");
      return;
    }

    if (url === "/.env") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("DB_PASSWORD=super_secret_production_password_xyz\nAWS_SECRET_ACCESS_KEY=AKIAIOSFODNN7EXAMPLE\n");
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("404 Not Found");
  });

  return new Promise((resolve) => {
    server.listen(port, () => resolve(server));
  });
}

/**
 * Creates a clean fixture server returning 404 for all exposed paths
 */
function createCleanServer(port) {
  const server = http.createServer((req, res) => {
    if (req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html", "Server": "Apache/2.4.52" });
      res.end("<html><body><h1>Clean Site</h1></body></html>");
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
  console.log("=== Phase 16 Definition of Done (DoD) Verification Suite ===");
  console.log("==========================================================");

  // [1/6] Tech Stack Fingerprinting
  console.log("[1/6] Testing tech stack fingerprinting & generator meta parser...");
  {
    const htmlMeta = `<html><head><meta name="generator" content="WordPress 6.4.2"></head><body></body></html>`;
    assert.equal(extractGeneratorMeta(htmlMeta), "WordPress 6.4.2");

    const headers = { "x-powered-by": "Next.js", server: "nginx/1.24.0" };
    const htmlNext = `<html><body><div id="__next" data-reactroot=""><script id="__NEXT_DATA__">{}</script></div></body></html>`;
    const tech = detectTechStack(headers, htmlNext);

    assert.ok(tech.technologies.includes("Next.js"), "Should detect Next.js");
    assert.ok(tech.technologies.includes("React"), "Should detect React");
    assert.ok(tech.technologies.includes("Nginx"), "Should detect Nginx");
    assert.ok(tech.summary.includes("Next.js"));
    console.log(`       ✓ Tech stack accurately detected: ${tech.summary}`);
  }

  // [2/6] Rule Pack Verification (Rule #21 & Rule #14)
  console.log("[2/6] Verifying Rule #21: Scoped exposure templates (no general CVEs/exploits)...");
  const templates = loadExposureTemplates();
  assert.ok(templates.length >= 10, `Expected at least 10 templates, found ${templates.length}`);

  for (const t of templates) {
    assert.equal(t.category, "exposure-misconfiguration");
    assert.ok(["critical", "high", "medium", "low", "info"].includes(t.severity));
    assert.ok(t.path.startsWith("/"), `Path must start with slash: ${t.path}`);
    const method = (t.method || "GET").toUpperCase();
    assert.ok(method === "GET" || method === "HEAD", `Method must be GET or HEAD: ${method}`);
    assert.ok(!t.id.toLowerCase().includes("cve-"), `Rule #21 violation: template ${t.id} contains CVE identifier`);
    assert.ok(!t.description.toLowerCase().includes("exploit payload"), `Rule #21 violation: ${t.id} mentions exploit payload`);
  }
  console.log(`       ✓ Verified ${templates.length} scoped exposure templates conforming to Rule #21.`);

  // [3/6] Starting Mock Servers
  console.log("[3/6] Starting mock fixture servers (port 3087: vulnerable, port 3088: clean)...");
  const vulnServer = await createVulnerableServer(VULN_FIXTURE_PORT);
  const cleanServer = await createCleanServer(CLEAN_FIXTURE_PORT);
  console.log(`       ✓ Vulnerable server listening on port ${VULN_FIXTURE_PORT}`);
  console.log(`       ✓ Clean server listening on port ${CLEAN_FIXTURE_PORT}`);

  try {
    // [4/6] Direct Exposure Probing (DoD requirement: .git and debug endpoint flagged; clean produces 0)
    console.log("[4/6] Testing direct exposure detection & Rule #4 redaction...");
    const vulnHost = { hostname: "127.0.0.1", port: VULN_FIXTURE_PORT, protocol: "http" };
    const vulnFindings = await scanHostExposures(vulnHost, "Next.js, React, Nginx");

    assert.ok(vulnFindings.length >= 3, `Expected at least 3 findings, found ${vulnFindings.length}`);

    const gitFinding = vulnFindings.find((f) => f.templateId === "exposed-git-repository");
    assert.ok(gitFinding, "Must detect exposed .git repository");
    assert.equal(gitFinding.severity, "high");
    assert.equal(gitFinding.statusCode, 200);
    console.log(`       ✓ Flagged exposed .git: ${gitFinding.redactedValue}`);

    const pprofFinding = vulnFindings.find((f) => f.templateId === "exposed-debug-pprof");
    assert.ok(pprofFinding, "Must detect exposed debug pprof endpoint");
    assert.equal(pprofFinding.severity, "medium");
    assert.equal(pprofFinding.statusCode, 200);
    console.log(`       ✓ Flagged debug endpoint: ${pprofFinding.redactedValue}`);

    const envFinding = vulnFindings.find((f) => f.templateId === "exposed-env-file");
    assert.ok(envFinding, "Must detect exposed .env file");
    assert.equal(envFinding.severity, "critical");
    // Verify Rule #4 redaction on evidence snippet
    assert.ok(!envFinding.rawSnippet.includes("super_secret_production_password_xyz"), "Raw password must be redacted");
    assert.ok(!envFinding.rawSnippet.includes("AKIAIOSFODNN7EXAMPLE"), "Raw AWS key must be redacted");
    console.log(`       ✓ Flagged .env with Rule #4 redaction: ${envFinding.rawSnippet.trim()}`);

    // Clean Host Probe
    const cleanHost = { hostname: "127.0.0.1", port: CLEAN_FIXTURE_PORT, protocol: "http" };
    const cleanFindings = await scanHostExposures(cleanHost, "Apache");
    assert.equal(cleanFindings.length, 0, `Clean host must produce exactly 0 findings, got ${cleanFindings.length}`);
    console.log("       ✓ Clean host produced 0 exposure findings as required by DoD.");

    // [5/6] Full End-to-End Scan Pipeline Integration
    console.log("[5/6] Running full scan pipeline with tech-stack & exposure scanning...");
    // Clear pending jobs
    await prisma.job.updateMany({ where: { status: "pending" }, data: { status: "completed" } });

    // Login to obtain session cookie
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "admin@wraithjs.local",
        password: "wraithjs_admin_password_change_me",
      }),
    });
    assert.equal(loginRes.status, 200, "Admin login must succeed");
    const cookieHeader = loginRes.headers.get("set-cookie")?.split(";")[0] || "";

    const target = await prisma.target.create({
      data: {
        value: `127.0.0.1:${VULN_FIXTURE_PORT}`,
        kind: "domain",
        ports: `${VULN_FIXTURE_PORT}`,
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
      include: { hosts: true, findings: true },
    });

    while (completedScan && completedScan.status !== "completed" && completedScan.status !== "failed") {
      await processNextJob();
      completedScan = await prisma.scan.findUnique({
        where: { id: scan.id },
        include: { hosts: true, findings: true },
      });
    }

    assert.equal(completedScan.status, "completed");
    console.log(`       Scan Status: ${completedScan.status}`);
    console.log(`       Total Findings: ${completedScan.findings.length}`);

    // Verify host record has techStack
    const hostRecord = completedScan.hosts.find((h) => h.hostname === "127.0.0.1");
    assert.ok(hostRecord, "Host record must exist");
    assert.ok(hostRecord.techStack, "Host record must have techStack populated");
    console.log(`       ✓ Host tech stack saved to DB: "${hostRecord.techStack}"`);

    // Verify exposure findings in database
    const dbExposure = completedScan.findings.find(
      (f) => f.category === "exposure-misconfiguration" && f.redactedValue.includes(".git")
    );
    assert.ok(dbExposure, "Database must store exposure-misconfiguration finding");
    const parsedMeta = JSON.parse(dbExposure.metadata || "{}");
    assert.equal(parsedMeta.templateId, "exposed-git-repository");
    assert.ok(parsedMeta.techStack, "Finding metadata must include host tech stack");
    console.log(`       ✓ Finding annotated with tech stack: "${parsedMeta.techStack}"`);

    // [6/6] Web UI & Findings API Verification
    console.log("[6/6] Testing Web UI Findings API & Remediation Guide...");
    const findingsRes = await fetch(`${BASE_URL}/api/internal/findings?scanId=${scan.id}`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(findingsRes.status, 200);
    const findingsData = await findingsRes.json();
    assert.ok(findingsData.success);

    const apiFinding = findingsData.findings.find((f) => f.category === "exposure-misconfiguration");
    assert.ok(apiFinding, "API must return exposure-misconfiguration finding");

    const remediation = getRemediationForCategory("exposure-misconfiguration");
    assert.equal(remediation.category, "exposure-misconfiguration");
    assert.ok(remediation.steps.length >= 3);
    console.log(`       ✓ Remediation guide verified: "${remediation.title}"`);
    console.log(`       ✓ API returned exposure finding: ${apiFinding.redactedValue}`);

    console.log("\n==========================================================");
    console.log(">>> ALL PHASE 16 DEFINITION OF DONE CHECKS PASSED! <<<");
    console.log("==========================================================\n");
  } finally {
    vulnServer.close();
    cleanServer.close();
  }
}

run().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
