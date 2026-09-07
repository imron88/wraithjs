#!/usr/bin/env node
import { Command } from "commander";

const VERSION = "2.0.0";

function getConfig() {
  const apiUrl = process.env.WRAITHJS_API_URL || "http://localhost:3000";
  const apiKey = process.env.WRAITHJS_API_KEY || "";
  return { apiUrl: apiUrl.replace(/\/$/, ""), apiKey };
}

function getHeaders(apiKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
}

async function apiRequest(
  method: string,
  path: string,
  body?: Record<string, unknown>
): Promise<{ status: number; data: Record<string, unknown> }> {
  const { apiUrl, apiKey } = getConfig();

  if (!apiKey) {
    console.error("❌ WRAITHJS_API_KEY environment variable is required.");
    console.error("   Set it to a valid API key created at /settings/api-keys");
    process.exit(1);
  }

  const url = `${apiUrl}${path}`;
  const options: RequestInit = {
    method,
    headers: getHeaders(apiKey),
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  try {
    const res = await fetch(url, options);
    const data = await res.json();

    // Show rate limit info on 429
    if (res.status === 429) {
      const retryAfter = res.headers.get("Retry-After");
      console.error(`❌ Rate limit exceeded. Retry after ${retryAfter || "?"}s.`);
      console.error(`   Remaining: ${res.headers.get("X-RateLimit-Remaining")}/${res.headers.get("X-RateLimit-Limit")}`);
      process.exit(1);
    }

    if (res.status === 401) {
      console.error(`❌ Authentication failed: ${data.error || "Invalid API key"}`);
      process.exit(1);
    }

    return { status: res.status, data };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`❌ Failed to connect to WraithJS at ${apiUrl}: ${msg}`);
    console.error("   Is the server running? Check WRAITHJS_API_URL.");
    process.exit(1);
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ===================== CLI Setup =====================

const program = new Command();

program
  .name("wraithjs")
  .description("WraithJS CLI — Client-side attack surface and secret scanner")
  .version(VERSION);

// --------------- wraithjs scan <target> ---------------
program
  .command("scan <target>")
  .description("Start a scan and poll until completion")
  .option("-m, --mode <mode>", "Scan mode: domain, deep, or smart", "domain")
  .option("-p, --ports <ports>", "Custom ports (e.g. 443,8080)")
  .option("--no-poll", "Don't wait for completion, just queue the scan")
  .action(async (target: string, options: { mode: string; ports?: string; poll: boolean }) => {
    console.log(`🔍 Starting scan: ${target} (mode: ${options.mode})`);

    const { data } = await apiRequest("POST", "/api/v1/scans", {
      target,
      mode: options.mode,
      ports: options.ports,
    });

    if (!data.success) {
      console.error(`❌ ${data.error}`);
      process.exit(1);
    }

    const scanData = data.data as Record<string, unknown>;
    const scanId = scanData.scanId as string;
    console.log(`✅ Scan queued: ${scanId}`);

    if (!options.poll) {
      console.log(`   Use 'wraithjs status ${scanId}' to check progress.`);
      return;
    }

    // Poll until completion
    console.log("⏳ Waiting for scan to complete...");
    let attempts = 0;
    const maxAttempts = 120; // 10 minutes at 5s intervals

    while (attempts < maxAttempts) {
      await sleep(5000);
      attempts++;

      const { data: statusData } = await apiRequest("GET", `/api/v1/scans/${scanId}`);
      const scanInfo = statusData.data as Record<string, unknown>;
      const status = scanInfo.status as string;

      if (status === "completed") {
        const findingsCount = scanInfo.findingsCount as number;
        const findings = (scanInfo.findings || []) as Array<Record<string, unknown>>;

        console.log(`\n✅ Scan completed!`);
        console.log(`   Target:     ${target}`);
        console.log(`   Findings:   ${findingsCount}`);
        console.log(`   Subdomains: ${scanInfo.totalSubdomains} total, ${scanInfo.aliveSubdomains} alive`);
        console.log(`   JS Files:   ${scanInfo.jsFilesCrawled}`);

        if (findings.length > 0) {
          console.log(`\n── Findings ──────────────────────────────────`);
          for (const f of findings) {
            const sevIcon =
              f.severity === "critical" ? "🔴" :
              f.severity === "high" ? "🟠" :
              f.severity === "medium" ? "🟡" : "🔵";
            console.log(
              `   ${sevIcon} [${(f.severity as string).toUpperCase()}] ${f.category} — ${f.redactedValue}`
            );
            if (f.fileLine) {
              console.log(`      📄 ${f.fileLine}`);
            }
          }
        }

        return;
      }

      if (status === "failed") {
        console.error(`\n❌ Scan failed.`);
        if (scanInfo.error) console.error(`   Error: ${scanInfo.error}`);
        process.exit(1);
      }

      // Still running — show a dot
      process.stdout.write(".");
    }

    console.log(`\n⚠️  Timeout: scan is still running after ${maxAttempts * 5}s.`);
    console.log(`   Check status: wraithjs status ${scanId}`);
  });

// --------------- wraithjs scans ---------------
program
  .command("scans")
  .description("List recent scans")
  .option("-l, --limit <n>", "Number of scans to show", "10")
  .option("-s, --status <status>", "Filter by status: queued, running, completed, failed")
  .action(async (options: { limit: string; status?: string }) => {
    let path = `/api/v1/scans?limit=${options.limit}`;
    if (options.status) {
      path += `&status=${options.status}`;
    }

    const { data } = await apiRequest("GET", path);

    if (!data.success) {
      console.error(`❌ ${data.error}`);
      process.exit(1);
    }

    const scans = data.data as Array<Record<string, unknown>>;

    if (scans.length === 0) {
      console.log("No scans found.");
      return;
    }

    console.log(`\n── Recent Scans (${scans.length}) ──────────────────────────`);
    for (const s of scans) {
      const target = s.target as Record<string, unknown>;
      const statusIcon =
        s.status === "completed" ? "✅" :
        s.status === "failed" ? "❌" :
        s.status === "running" ? "🔄" : "⏳";
      console.log(
        `   ${statusIcon} ${s.id} | ${target.value} | ${(s.mode as string).toUpperCase()} | ${s.findingsCount} findings | ${new Date(s.createdAt as string).toLocaleString()}`
      );
    }
  });

// --------------- wraithjs status <scanId> ---------------
program
  .command("status <scanId>")
  .description("Get scan details and findings")
  .action(async (scanId: string) => {
    const { data } = await apiRequest("GET", `/api/v1/scans/${scanId}`);

    if (!data.success) {
      console.error(`❌ ${data.error}`);
      process.exit(1);
    }

    const scan = data.data as Record<string, unknown>;
    const target = scan.target as Record<string, unknown>;
    const findings = (scan.findings || []) as Array<Record<string, unknown>>;

    console.log(`\n── Scan Details ──────────────────────────────`);
    console.log(`   ID:          ${scan.id}`);
    console.log(`   Target:      ${target.value}`);
    console.log(`   Mode:        ${scan.mode}`);
    console.log(`   Status:      ${scan.status}`);
    console.log(`   Findings:    ${scan.findingsCount}`);
    console.log(`   Created:     ${new Date(scan.createdAt as string).toLocaleString()}`);

    if (findings.length > 0) {
      console.log(`\n── Findings (${findings.length}) ──────────────────────────`);
      for (const f of findings) {
        const sevIcon =
          f.severity === "critical" ? "🔴" :
          f.severity === "high" ? "🟠" :
          f.severity === "medium" ? "🟡" : "🔵";
        console.log(
          `   ${sevIcon} [${(f.severity as string).toUpperCase()}] ${f.category} — ${f.redactedValue}`
        );
      }
    }
  });

// --------------- wraithjs findings <scanId> ---------------
program
  .command("findings <scanId>")
  .description("List findings for a specific scan")
  .option("-s, --severity <level>", "Filter by severity: critical, high, medium, low")
  .option("-l, --limit <n>", "Number of findings", "50")
  .action(async (scanId: string, options: { severity?: string; limit: string }) => {
    let path = `/api/v1/scans/${scanId}/findings?limit=${options.limit}`;
    if (options.severity) {
      path += `&severity=${options.severity}`;
    }

    const { data } = await apiRequest("GET", path);

    if (!data.success) {
      console.error(`❌ ${data.error}`);
      process.exit(1);
    }

    const findings = data.data as Array<Record<string, unknown>>;
    const pagination = data.pagination as Record<string, number>;

    if (findings.length === 0) {
      console.log("No findings found.");
      return;
    }

    console.log(`\n── Findings (${findings.length} of ${pagination.total}) ──────────────────────────`);
    for (const f of findings) {
      const sevIcon =
        f.severity === "critical" ? "🔴" :
        f.severity === "high" ? "🟠" :
        f.severity === "medium" ? "🟡" : "🔵";
      console.log(
        `   ${sevIcon} [${(f.severity as string).toUpperCase()}] ${f.category} — ${f.redactedValue}`
      );
      if (f.fileLine) {
        console.log(`      📄 ${f.fileLine}`);
      }
    }
  });

// --------------- wraithjs depcheck <package> ---------------
program
  .command("depcheck <packages...>")
  .description("Check packages for Dependency Confusion risk")
  .action(async (packages: string[]) => {
    console.log(`🔍 Checking ${packages.length} package(s) for Dependency Confusion risk...`);

    const { data } = await apiRequest("POST", "/api/v1/depcheck", {
      packages,
    });

    if (!data.success) {
      console.error(`❌ ${data.error}`);
      process.exit(1);
    }

    const results = data.data as Record<string, unknown>;
    const items = (results.results || []) as Array<Record<string, unknown>>;

    console.log(`\n── Dependency Confusion Results ──────────────────────────`);
    for (const item of items) {
      const icon = item.isVulnerable ? "🔴" : "✅";
      console.log(`   ${icon} ${item.packageName}`);
      console.log(`      ${item.details}`);
    }

    const vulnCount = results.vulnerable as number;
    if (vulnCount > 0) {
      console.log(`\n⚠️  ${vulnCount} package(s) vulnerable to Dependency Confusion!`);
    } else {
      console.log(`\n✅ No Dependency Confusion risks detected.`);
    }
  });

// --------------- wraithjs config ---------------
program
  .command("config")
  .description("Show current CLI configuration")
  .action(() => {
    const { apiUrl, apiKey } = getConfig();
    console.log(`\n── WraithJS CLI Configuration ──────────────────────────`);
    console.log(`   API URL:     ${apiUrl}`);
    console.log(`   API Key:     ${apiKey ? apiKey.slice(0, 10) + "•••••••" : "(not set)"}`);
    console.log(`\n   Set via environment variables:`);
    console.log(`     WRAITHJS_API_URL   (default: http://localhost:3000)`);
    console.log(`     WRAITHJS_API_KEY   (required for all commands)`);
  });

program.parse(process.argv);
