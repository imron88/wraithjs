import { prisma } from "@wraithjs/db";
import { loadConfig } from "@wraithjs/shared";
import { enumeratePassiveSubdomains } from "./enumerator/sources/index.js";
import { filterLiveHosts } from "./enumerator/liveFilter.js";
import { fingerprintWaf, getAdaptiveDelayMs } from "./waf/wafFingerprint.js";
import { crawlLiveHostJs } from "./crawler/staticCrawler.js";
import { SourceMapResolver } from "./sourcemap/resolver.js";
import { detectSecretsInAsset } from "./detector/secretDetector.js";
import { extractEndpointsInAsset } from "./endpoints/extractor.js";

export class ScanCancelledError extends Error {
  constructor(message = "Scan cancelled by user") {
    super(message);
    this.name = "ScanCancelledError";
  }
}

async function assertNotCancelled(scanId: string): Promise<void> {
  const current = await prisma.scan.findUnique({
    where: { id: scanId },
    select: { status: true },
  });
  if (current?.status === "cancelled") {
    throw new ScanCancelledError();
  }
}

async function logEvent(
  scanId: string,
  message: string,
  step?: string,
  level: "info" | "warn" | "error" = "info"
) {
  try {
    await prisma.scanEvent.create({
      data: {
        scanId,
        message,
        step,
        level,
      },
    });
    console.log(`[Scan ${scanId}][${step || "general"}] ${message}`);
  } catch (err) {
    console.error(`[Scan ${scanId}] Failed to log event:`, err);
  }
}

export async function runScanPipeline(scanId: string): Promise<void> {
  const config = loadConfig();

  await assertNotCancelled(scanId);

  const scan = await prisma.scan.findUnique({
    where: { id: scanId },
    include: { target: true },
  });

  if (!scan || !scan.target) {
    throw new Error(`Scan ${scanId} or target not found`);
  }

  const targetValue = scan.target.value;
  const mode = (scan.mode || "domain") as "domain" | "deep" | "smart";
  const modeConfig = config.scanning.modes[mode] || config.scanning.modes.domain;

  await logEvent(scanId, `Initializing scan for target: ${targetValue} (mode: ${modeConfig.name})`, "init");

  // Parse target domain and optional port
  let domain = targetValue.trim();
  let explicitPort: number | undefined;

  // If targetValue has protocol e.g. http://localhost:3099
  if (domain.startsWith("http://") || domain.startsWith("https://")) {
    try {
      const u = new URL(domain);
      domain = u.hostname;
      if (u.port) explicitPort = parseInt(u.port, 10);
      else explicitPort = u.protocol === "https:" ? 443 : 80;
    } catch {
      // fallback
    }
  } else if (domain.includes(":")) {
    const parts = domain.split(":");
    domain = parts[0] || domain;
    if (parts[1]) {
      explicitPort = parseInt(parts[1], 10);
    }
  }

  // Collect ports
  const candidatePorts: number[] = [];
  if (explicitPort) {
    candidatePorts.push(explicitPort);
  }
  if (scan.target.ports) {
    for (const p of scan.target.ports.split(",")) {
      const num = parseInt(p.trim(), 10);
      if (!isNaN(num) && !candidatePorts.includes(num)) {
        candidatePorts.push(num);
      }
    }
  }
  if (candidatePorts.length === 0) {
    candidatePorts.push(80, 443);
  }

  // 1. Subdomain Enumeration
  await assertNotCancelled(scanId);
  await logEvent(scanId, `Enumerating passive subdomains for ${domain}...`, "enumerate");
  const candidates = await enumeratePassiveSubdomains(domain);
  await logEvent(scanId, `Discovered ${candidates.length} candidate hostname(s)`, "enumerate");

  // 2. Live Host Filtering
  await assertNotCancelled(scanId);
  await logEvent(scanId, `Filtering candidate hostnames for live and responsive hosts...`, "filter");
  const liveHosts = await filterLiveHosts(candidates, {
    ports: candidatePorts,
    ipv6Enabled: scan.target.ipv6Enabled,
    maxSubdomains: config.scanning.caps.maxSubdomains,
    timeoutMs: 5000,
  });

  await logEvent(
    scanId,
    `Identified ${liveHosts.length} live host(s) responding to HTTP/HTTPS`,
    "filter"
  );

  let detectedWafGlobal = "None Detected";
  let totalCrawledAssets = 0;
  let totalFindingsCount = 0;

  // 3. Process each live host
  for (const host of liveHosts) {
    await assertNotCancelled(scanId);
    // Probe WAF
    let hostWaf = "None Detected";
    try {
      const probeRes = await fetch(`${host.protocol}://${host.hostname}:${host.port}/`, {
        signal: AbortSignal.timeout(5000),
      });
      hostWaf = fingerprintWaf(probeRes.headers);
      if (hostWaf !== "None Detected") {
        detectedWafGlobal = hostWaf;
      }
    } catch {
      // continue
    }

    // Save Host record
    const hostRecord = await prisma.host.create({
      data: {
        scanId,
        hostname: host.hostname,
        alive: true,
        ip: host.ip,
        wafFingerprint: hostWaf,
      },
    });

    // 4. Crawl JavaScript Assets
    const delayMs = getAdaptiveDelayMs(hostWaf, config.scanning.waf.requestDelayMs);
    await logEvent(
      scanId,
      `Crawling JavaScript assets from ${host.hostname}:${host.port} (WAF: ${hostWaf}, delay: ${delayMs}ms)...`,
      "crawl"
    );

    const crawledAssets = await crawlLiveHostJs(host, {
      maxJsUrls: modeConfig.maxJsUrls,
      crawlDepth: config.scanning.caps.crawlDepth,
      requestDelayMs: delayMs,
      timeoutMs: config.scanning.caps.timeoutMs,
    });

    totalCrawledAssets += crawledAssets.length;
    await logEvent(
      scanId,
      `Retrieved ${crawledAssets.length} JavaScript asset(s) from ${host.hostname}`,
      "crawl"
    );

    // 5. Secret Detection & Endpoint Extraction
    await logEvent(
      scanId,
      `Running secret detection and endpoint extraction on assets from ${host.hostname}...`,
      "detect"
    );

    for (const asset of crawledAssets) {
      await assertNotCancelled(scanId);
      // Save Asset record
      const assetRecord = await prisma.asset.create({
        data: {
          hostId: hostRecord.id,
          url: asset.url,
          contentHash: asset.contentHash,
          hasSourceMap: asset.hasSourceMap,
        },
      });

      // Prepare source map resolver if available
      let resolver: SourceMapResolver | null = null;
      if (asset.hasSourceMap && asset.sourceMapContent) {
        resolver = new SourceMapResolver(asset.sourceMapContent);
      }

      // Run detectors
      const secretFindings = detectSecretsInAsset(asset.content, asset.url, resolver);
      const endpointFindings = extractEndpointsInAsset(asset.content, asset.url, resolver);
      const allFindings = [...secretFindings, ...endpointFindings];

      for (const finding of allFindings) {
        await prisma.finding.create({
          data: {
            scanId,
            assetId: assetRecord.id,
            category: finding.category,
            severity: finding.severity,
            confidence: finding.confidence,
            redactedValue: finding.redactedValue,
            fileLine: finding.fileLine,
            rawSnippet: finding.rawSnippet,
            status: "active",
          },
        });
        totalFindingsCount++;
      }
    }
  }

  // 6. Update Scan metrics and status
  await assertNotCancelled(scanId);
  await prisma.scan.update({
    where: { id: scanId },
    data: {
      status: "completed",
      finishedAt: new Date(),
      totalSubdomains: candidates.length,
      aliveSubdomains: liveHosts.length,
      jsFilesCrawled: totalCrawledAssets,
      findingsCount: totalFindingsCount,
      wafFingerprint: detectedWafGlobal,
    },
  });

  await logEvent(
    scanId,
    `Scan finished successfully! ${totalFindingsCount} finding(s) discovered across ${totalCrawledAssets} asset(s).`,
    "done"
  );
}
