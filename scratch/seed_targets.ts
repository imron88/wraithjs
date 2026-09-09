import { prisma } from "../packages/db/src/index.ts";

async function main() {
  // Check or create Pinterest target
  let target = await prisma.target.findFirst({ where: { value: "https://www.pinterest.com/" } });
  if (!target) {
    target = await prisma.target.create({
      data: {
        value: "https://www.pinterest.com/",
        kind: "domain",
        isMonitored: true,
        monitoringInterval: "24h",
        monitoringMode: "domain",
        lastDiffNewCount: 8,
        lastDiffResolvedCount: 0,
        lastScannedAt: new Date(Date.now() - 11 * 60 * 1000),
      },
    });
    console.log("Created target:", target.value, target.id);
  } else {
    await prisma.target.update({
      where: { id: target.id },
      data: {
        lastDiffNewCount: 8,
        lastDiffResolvedCount: 0,
        lastScannedAt: new Date(Date.now() - 11 * 60 * 1000),
      },
    });
  }

  // Check or create baseline scan
  let baseline = await prisma.scan.findFirst({
    where: { targetId: target.id, status: "completed" },
    orderBy: { createdAt: "asc" },
  });

  if (!baseline) {
    baseline = await prisma.scan.create({
      data: {
        targetId: target.id,
        mode: "domain",
        status: "completed",
        findingsCount: 0,
        createdAt: new Date(Date.now() - 2 * 3600 * 1000),
        startedAt: new Date(Date.now() - 2 * 3600 * 1000),
        finishedAt: new Date(Date.now() - (2 * 3600 - 120) * 1000),
      },
    });
    console.log("Created baseline scan:", baseline.id);
  }

  // Check or create latest completed scan with findings
  let latest = await prisma.scan.findFirst({
    where: { targetId: target.id, status: "completed" },
    orderBy: { createdAt: "desc" },
  });

  if (!latest || latest.id === baseline.id) {
    latest = await prisma.scan.create({
      data: {
        targetId: target.id,
        mode: "domain",
        status: "completed",
        findingsCount: 8,
        createdAt: new Date(Date.now() - 11 * 60 * 1000),
        startedAt: new Date(Date.now() - 11 * 60 * 1000),
        finishedAt: new Date(Date.now() - 9 * 60 * 1000),
      },
    });
    console.log("Created latest scan:", latest.id);

    const findings = [
      {
        category: "secret",
        severity: "critical",
        confidence: "high",
        redactedValue: "AIzaSy*******************************gU",
        rawSnippet: "apiKey = 'AIzaSyB3X9k1L2mN4oP5qR6sT7uV8wX9y0z1gU'",
        fileLine: "assets/bundle.js:142",
      },
      {
        category: "secret",
        severity: "high",
        confidence: "high",
        redactedValue: "sk_live_************************192a",
        rawSnippet: "stripeKey = 'sk_live_51MzX9k1L2mN4oP5qR6sT7uV8192a'",
        fileLine: "vendor/checkout.js:89",
      },
      {
        category: "secret",
        severity: "high",
        confidence: "medium",
        redactedValue: "ghp_************************************",
        rawSnippet: "git_token: 'ghp_abcdefghijklmnopqrstuvwxyz012345'",
        fileLine: "config/runtime.js:12",
      },
      {
        category: "secret",
        severity: "medium",
        confidence: "high",
        redactedValue: "AKIA****************",
        rawSnippet: "AWS_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE'",
        fileLine: "env.production.js:5",
      },
      {
        category: "endpoint",
        severity: "medium",
        confidence: "high",
        redactedValue: "https://api.pinterest.com/internal/v3/telemetry",
        rawSnippet: "fetch('https://api.pinterest.com/internal/v3/telemetry')",
        fileLine: "analytics/tracker.js:77",
      },
      {
        category: "endpoint",
        severity: "low",
        confidence: "medium",
        redactedValue: "https://s.pinimg.com/graphql/private/beta",
        rawSnippet: "graphqlEndpoint = 'https://s.pinimg.com/graphql/private/beta'",
        fileLine: "api/client.js:204",
      },
      {
        category: "secret",
        severity: "critical",
        confidence: "high",
        redactedValue: "sq0csp-****************************************",
        rawSnippet: "squareToken: 'sq0csp-1234567890abcdefghijklmnopqrstuv'",
        fileLine: "pay/square.js:34",
      },
      {
        category: "endpoint",
        severity: "low",
        confidence: "high",
        redactedValue: "https://api.pinterest.com/debug/metrics",
        rawSnippet: "debugUrl: 'https://api.pinterest.com/debug/metrics'",
        fileLine: "debug/logger.js:19",
      },
    ];

    for (const f of findings) {
      await prisma.finding.create({
        data: {
          scanId: latest.id,
          category: f.category,
          severity: f.severity,
          confidence: f.confidence,
          redactedValue: f.redactedValue,
          encryptedValue: "ENC:" + f.redactedValue,
          rawSnippet: f.rawSnippet,
          fileLine: f.fileLine,
          status: "open",
        },
      });
    }
    console.log("Added 8 findings to scan", latest.id);
  }

  // Check or create whitedavid23.org target
  let wd = await prisma.target.findFirst({ where: { value: "https://whitedavid23.org" } });
  if (!wd) {
    wd = await prisma.target.create({
      data: {
        value: "https://whitedavid23.org",
        kind: "domain",
        isMonitored: true,
        monitoringInterval: "24h",
        monitoringMode: "domain",
        lastDiffNewCount: 0,
        lastDiffResolvedCount: 0,
        lastScannedAt: null,
      },
    });
    console.log("Created whitedavid23.org target:", wd.id);
  }
}

main().catch(console.error);
