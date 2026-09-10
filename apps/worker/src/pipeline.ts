import crypto from "node:crypto";
import { prisma } from "@wraithjs/db";
import { loadConfig, encryptData, decryptData, computeScanDiff, detectTechStack } from "@wraithjs/shared";
import { enumeratePassiveSubdomains } from "./enumerator/sources/index.js";
import { filterLiveHosts } from "./enumerator/liveFilter.js";
import { fingerprintWaf, getAdaptiveDelayMs } from "./waf/wafFingerprint.js";
import { crawlLiveHostJs } from "./crawler/staticCrawler.js";
import { deepCrawlLiveHostJs } from "./crawler/deepCrawler.js";
import { SourceMapResolver } from "./sourcemap/resolver.js";
import { detectSecretsInAsset } from "./detector/secretDetector.js";
import { extractEndpointsInAsset } from "./endpoints/extractor.js";
import { dispatchWebhooksForEvent, dispatchSlackAlert } from "./webhook/dispatcher.js";
import {
  probeHostFavicon,
  clusterHostsByFavicon,
  queryShodanFavicon,
  HostFaviconResult,
} from "./favicon/faviconCluster.js";
import { getDnsRecordInventory } from "./dns/dnsInventory.js";
import { checkDomainAxfr } from "./dns/axfrScanner.js";
import { checkSubdomainTakeover } from "./dns/takeoverDetector.js";
import { discoverTargetBuckets } from "./bucket/bucketProber.js";
import { scanHostExposures } from "./exposure/exposureScanner.js";
import {
  buildApplicationMap,
  decryptRoleCredentials,
  groupAppMapByRoute,
  RoleCredential,
} from "./appmap/appMapScanner.js";
import { CandidateHost, LiveHost } from "./enumerator/types.js";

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

async function finalizeScanCompletion(scanId: string, targetId: string): Promise<void> {
  try {
    const target = await prisma.target.findUnique({
      where: { id: targetId },
    });
    if (!target) return;

    // Find the immediately preceding completed scan for this target
    const prevScan = await prisma.scan.findFirst({
      where: {
        targetId,
        id: { not: scanId },
        status: "completed",
      },
      orderBy: { finishedAt: "desc" },
      include: { findings: true },
    });

    const currentScan = await prisma.scan.findUnique({
      where: { id: scanId },
      include: { findings: true },
    });

    if (!currentScan) return;

    if (prevScan) {
      const diff = computeScanDiff(currentScan.findings, prevScan.findings);
      await prisma.target.update({
        where: { id: targetId },
        data: {
          lastScannedAt: new Date(),
          lastDiffNewCount: diff.delta.newCount,
          lastDiffResolvedCount: diff.delta.resolvedCount,
        },
      });

      await logEvent(
        scanId,
        `Attack surface diff computed vs run ${prevScan.id.slice(-6)}: +${diff.delta.newCount} new, -${diff.delta.resolvedCount} resolved, ${diff.delta.unchangedCount} unchanged.`,
        "monitor"
      );

      if (diff.delta.newCount > 0) {
        await logEvent(
          scanId,
          `⚠️ NEW FINDINGS ALERT: ${diff.delta.newCount} newly exposed secret/endpoint finding(s) detected!`,
          "monitor",
          "warn"
        );

        // Dispatch Slack alert if configured (Phase 11)
        await dispatchSlackAlert(target.value, scanId, diff.delta, diff.newFindings);
      }
    } else {
      // First baseline scan
      await prisma.target.update({
        where: { id: targetId },
        data: {
          lastScannedAt: new Date(),
          lastDiffNewCount: 0,
          lastDiffResolvedCount: 0,
        },
      });

      await logEvent(
        scanId,
        `Baseline established for target ${target.value} with ${currentScan.findings.length} initial finding(s).`,
        "monitor"
      );
    }

    // Optional Post-Scan Ghost AI Triage (Rules #11 & #12: strictly additive, non-blocking)
    try {
      const aiSetting = await prisma.setting.findUnique({ where: { key: "ai_config" } });
      if (aiSetting?.value) {
        const aiParsed = JSON.parse(aiSetting.value);
        if (aiParsed.enabled && aiParsed.ghostModeEnabled && currentScan.findings.length > 0) {
          const { getAIAdapter, decryptData } = await import("@wraithjs/shared");
          let apiKey: string | undefined;
          if (aiSetting.encryptedValue) {
            try {
              apiKey = decryptData(aiSetting.encryptedValue);
            } catch {}
          }
          const adapter = getAIAdapter(aiParsed.provider);
          const triage = await adapter.runGhostTriage(
            {
              provider: aiParsed.provider,
              model: aiParsed.model,
              endpoint: aiParsed.endpoint,
              enabled: true,
              apiKey,
            },
            {
              scanId: currentScan.id,
              targetValue: target.value,
              findings: currentScan.findings.map((f) => ({
                id: f.id,
                category: f.category,
                severity: f.severity,
                confidence: f.confidence,
                redactedValue: f.redactedValue,
                fileLine: f.fileLine,
                rawSnippet: f.rawSnippet,
              })),
            }
          );
          if (triage?.triageSummary) {
            await prisma.scan.update({
              where: { id: currentScan.id },
              data: { aiSummary: triage.triageSummary },
            });
            await logEvent(
              scanId,
              `Ghost AI triage completed. Summary synthesized across ${currentScan.findings.length} finding(s).`,
              "done"
            );
          }
        }
      }
    } catch (aiErr) {
      // Hard Gate Rule #12: AI failures must never fail or block a scan
      console.warn(`[Scan ${scanId}] Optional Ghost AI triage skipped/failed:`, aiErr);
    }

    // Dispatch scan.completed webhooks (Phase 11)
    await dispatchWebhooksForEvent("scan.completed", currentScan, currentScan.findings);
  } catch (err) {
    console.error(`[Scan ${scanId}] Error in finalizeScanCompletion:`, err);
  }
}

async function persistFinding(finding: any, assetId: string, scanId: string) {
  let encryptedValue: string | null = null;
  const rawToEncrypt = finding.rawValue;
  if (rawToEncrypt) {
    try {
      const encKey = process.env.APP_ENCRYPTION_KEY || "wraithjs_local_dev_encryption_key_32_bytes_long_ok";
      encryptedValue = encryptData(rawToEncrypt, encKey);
    } catch (err) {
      console.error(`[Scan ${scanId}] Failed to encrypt finding value:`, err);
    }
  }

  await prisma.finding.create({
    data: {
      scanId,
      assetId,
      category: finding.category,
      severity: finding.severity,
      confidence: finding.confidence,
      redactedValue: finding.redactedValue,
      encryptedValue,
      fileLine: finding.fileLine,
      rawSnippet: finding.rawSnippet,
      metadata: finding.metadata || null,
      status: "active",
    },
  });
}

/**
 * Executes Authenticated Application/API Surface Mapping (Phase 17).
 * Strictly Rule #22 compliant: Produces inventory only, severity is ALWAYS "info",
 * NO automated vulnerability claims are made.
 * All credentials are held transiently in memory, never logged in plaintext,
 * and discarded post-scan per Rule #8 & #22.
 */
async function executeApplicationMapping(
  scanId: string,
  targetId: string,
  targetValue: string,
  targetMeta: Record<string, any>,
  endpoints: Set<string>,
  liveHosts: LiveHost[] = []
): Promise<number> {
  let activeRoleCredentials: RoleCredential[] = [];
  const encKey =
    process.env.APP_ENCRYPTION_KEY || "wraithjs_local_dev_encryption_key_32_bytes_long_ok";

  if (
    Array.isArray(targetMeta.encryptedRoleCredentials) &&
    targetMeta.encryptedRoleCredentials.length > 0
  ) {
    try {
      activeRoleCredentials = decryptRoleCredentials(
        targetMeta.encryptedRoleCredentials,
        encKey
      );
    } catch (err) {
      console.error(`[Scan ${scanId}] Failed to decrypt role credentials:`, err);
    }
  } else if (
    Array.isArray(targetMeta.roleCredentials) &&
    targetMeta.roleCredentials.length > 0
  ) {
    activeRoleCredentials = targetMeta.roleCredentials;
  }

  // Also query DB for any existing Hidden Endpoint findings
  try {
    const existingEndpoints = await prisma.finding.findMany({
      where: { scanId, category: "Hidden Endpoint" },
      select: { redactedValue: true },
    });
    for (const ep of existingEndpoints) {
      if (ep.redactedValue && ep.redactedValue.startsWith("/")) {
        endpoints.add(ep.redactedValue);
      }
    }
  } catch {}

  if (activeRoleCredentials.length === 0 || endpoints.size === 0) {
    return 0;
  }

  let appMapBaseUrl = targetMeta.appMapBaseUrl;
  if (!appMapBaseUrl) {
    if (liveHosts.length > 0 && liveHosts[0]) {
      const firstHost = liveHosts[0];
      const proto = firstHost.port === 443 ? "https" : "http";
      appMapBaseUrl = `${proto}://${firstHost.hostname}:${firstHost.port}`;
    } else {
      appMapBaseUrl = targetValue.startsWith("http") ? targetValue : `http://${targetValue}`;
    }
  }

  await logEvent(
    scanId,
    `Mapping authenticated application surface across ${activeRoleCredentials.length} role(s) on ${endpoints.size} endpoint(s)...`,
    "detect"
  );

  const matrix = await buildApplicationMap(
    appMapBaseUrl,
    Array.from(endpoints),
    activeRoleCredentials,
    async (msg) => {
      await logEvent(scanId, msg, "detect");
    }
  );

  const summaries = groupAppMapByRoute(matrix);
  let addedCount = 0;

  for (const summary of summaries) {
    await assertNotCancelled(scanId);
    const snippetObj = {
      endpoint: summary.endpoint,
      method: summary.method,
      area: summary.area,
      rolesReachable: summary.rolesReachable,
      rolesBlocked: summary.rolesBlocked,
      shapeDiffers: summary.shapeDiffers,
      roleResults: summary.roleResults,
    };

    // Strictly Rule #22 compliant: inventory only, severity is ALWAYS "info", NO vulnerability verdict
    await prisma.finding.create({
      data: {
        scanId,
        category: "application-map",
        severity: "info",
        confidence: "high",
        redactedValue: `Route: ${summary.endpoint} [${summary.rolesReachable.join(", ") || "none"}]`,
        fileLine: summary.endpoint,
        rawSnippet: JSON.stringify(snippetObj, null, 2),
        metadata: JSON.stringify(snippetObj),
        status: "active",
      },
    });
    addedCount++;
  }

  await logEvent(
    scanId,
    `Application Map generated: ${summaries.length} route(s) mapped across roles.`,
    "detect"
  );

  // Rule #22 / Rule #8: Session tokens/cookies are discarded post-scan unless saved for monitoring
  if (!targetMeta.saveForMonitoring && (targetMeta.roleCredentials || targetMeta.encryptedRoleCredentials)) {
    const sanitizedMeta = { ...targetMeta };
    delete sanitizedMeta.roleCredentials;
    delete sanitizedMeta.encryptedRoleCredentials;
    await prisma.target.update({
      where: { id: targetId },
      data: { metadata: JSON.stringify(sanitizedMeta) },
    }).catch(() => {});
  }

  return addedCount;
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
  const targetKind = scan.target.kind || "domain";
  const mode = (scan.mode || "domain") as "domain" | "deep" | "smart";
  const modeConfig = config.scanning.modes[mode] || config.scanning.modes.domain;

  // =========================================================================
  // Target Kind: FILE (Static Upload Analysis)
  // =========================================================================
  if (targetKind === "file") {
    await logEvent(scanId, `Initializing static analysis of uploaded file: ${targetValue}`, "init");

    let fileContent = "";
    let fileName = targetValue;
    let sourceMapContent: string | undefined;

    if (scan.target.metadata) {
      try {
        const meta = JSON.parse(scan.target.metadata);
        if (meta.content) fileContent = meta.content;
        if (meta.filename) fileName = meta.filename;
        if (meta.sourceMap) sourceMapContent = meta.sourceMap;
      } catch {
        fileContent = scan.target.metadata;
      }
    }

    if (!fileContent) {
      fileContent = targetValue;
    }

    const hostRecord = await prisma.host.create({
      data: {
        scanId,
        hostname: "uploaded-file",
        alive: true,
        ip: "127.0.0.1",
        wafFingerprint: "Local File",
      },
    });

    const assetRecord = await prisma.asset.create({
      data: {
        hostId: hostRecord.id,
        url: fileName,
        contentHash: crypto.createHash("sha256").update(fileContent).digest("hex"),
        hasSourceMap: Boolean(sourceMapContent),
      },
    });

    let resolver: SourceMapResolver | null = null;
    if (sourceMapContent) {
      resolver = new SourceMapResolver(sourceMapContent);
    }

    await logEvent(scanId, `Running secret detection and endpoint extraction on file ${fileName}...`, "detect");

    const secretFindings = detectSecretsInAsset(fileContent, fileName, resolver);
    const endpointFindings = extractEndpointsInAsset(fileContent, fileName, resolver);
    const allFindings = [...secretFindings, ...endpointFindings];

    for (const finding of allFindings) {
      await persistFinding(finding, assetRecord.id, scanId);
    }

    const fileEndpoints = new Set<string>();
    for (const ep of endpointFindings) {
      fileEndpoints.add(ep.redactedValue);
    }
    let targetMetaFile: Record<string, any> = {};
    if (scan.target.metadata) {
      try {
        targetMetaFile = JSON.parse(scan.target.metadata);
      } catch {}
    }
    if (Array.isArray(targetMetaFile.testEndpoints)) {
      for (const ep of targetMetaFile.testEndpoints) {
        fileEndpoints.add(String(ep));
      }
    }
    const appMapCount = await executeApplicationMapping(
      scanId,
      scan.targetId,
      targetValue,
      targetMetaFile,
      fileEndpoints,
      []
    );
    const totalFileFindings = allFindings.length + appMapCount;

    await prisma.scan.update({
      where: { id: scanId },
      data: {
        status: "completed",
        finishedAt: new Date(),
        totalSubdomains: 0,
        aliveSubdomains: 1,
        jsFilesCrawled: 1,
        findingsCount: totalFileFindings,
        wafFingerprint: "Local File",
      },
    });

    await logEvent(
      scanId,
      `Scan finished successfully! ${totalFileFindings} finding(s) discovered in uploaded file.`,
      "done"
    );
    await finalizeScanCompletion(scanId, scan.targetId);
    return;
  }

  // =========================================================================
  // Target Kind: URL-LIST
  // =========================================================================
  if (targetKind === "url-list") {
    await logEvent(scanId, `Initializing scan for URL list`, "init");

    let urls: string[] = [];
    if (scan.target.metadata) {
      try {
        const meta = JSON.parse(scan.target.metadata);
        if (Array.isArray(meta.urls)) urls = meta.urls;
      } catch {
        // fallback
      }
    }
    if (urls.length === 0) {
      urls = targetValue.split(/[\r\n,]+/).map((u) => u.trim()).filter(Boolean);
    }

    let totalCrawled = 0;
    let totalFindings = 0;

    for (const rawUrl of urls) {
      await assertNotCancelled(scanId);
      try {
        const u = new URL(rawUrl);
        const hostRecord = await prisma.host.create({
          data: {
            scanId,
            hostname: u.hostname,
            alive: true,
            ip: "127.0.0.1",
            wafFingerprint: "Direct URL",
          },
        });

        const res = await fetch(rawUrl, {
          headers: { "User-Agent": "Mozilla/5.0 WraithJS/2.0" },
          signal: AbortSignal.timeout(10000),
        });

        if (!res.ok) continue;

        const content = await res.text();
        const isJs = rawUrl.endsWith(".js") || res.headers.get("content-type")?.includes("javascript");

        if (isJs) {
          const assetRecord = await prisma.asset.create({
            data: {
              hostId: hostRecord.id,
              url: rawUrl,
              contentHash: crypto.createHash("sha256").update(content).digest("hex"),
              hasSourceMap: false,
            },
          });
          totalCrawled++;

          const secrets = detectSecretsInAsset(content, rawUrl, null);
          const endpoints = extractEndpointsInAsset(content, rawUrl, null);
          const combined = [...secrets, ...endpoints];

          for (const f of combined) {
            await persistFinding(f, assetRecord.id, scanId);
            totalFindings++;
          }
        }
      } catch (err) {
        console.warn(`[Scan ${scanId}] Error fetching URL ${rawUrl}:`, err);
      }
    }

    await prisma.scan.update({
      where: { id: scanId },
      data: {
        status: "completed",
        finishedAt: new Date(),
        totalSubdomains: 0,
        aliveSubdomains: urls.length,
        jsFilesCrawled: totalCrawled,
        findingsCount: totalFindings,
      },
    });

    await logEvent(scanId, `Scan completed! ${totalFindings} finding(s) discovered across URL list.`, "done");
    await finalizeScanCompletion(scanId, scan.targetId);
    return;
  }

  // =========================================================================
  // Target Kind: DOMAIN (Standard, Ports, IPv6)
  // =========================================================================
  await logEvent(scanId, `Initializing scan for target: ${targetValue} (mode: ${modeConfig.name})`, "init");

  // Parse target domain and optional port
  let domain = targetValue.trim();
  let explicitPort: number | undefined;
  let targetStartPath: string | undefined;

  // Handle IPv6 bracketed syntax e.g. [::1]:8080 or [::1] or http://[::1]:8080
  const ipv6BracketMatch = domain.match(/^\[([a-fA-F0-9:]+)\](?::(\d+))?$/);
  if (ipv6BracketMatch && ipv6BracketMatch[1]) {
    domain = ipv6BracketMatch[1];
    if (ipv6BracketMatch[2]) {
      explicitPort = parseInt(ipv6BracketMatch[2], 10);
    }
  } else if (domain.startsWith("http://") || domain.startsWith("https://")) {
    try {
      const u = new URL(domain);
      domain = u.hostname.replace(/^\[|\]$/g, "");
      if (u.port) explicitPort = parseInt(u.port, 10);
      else explicitPort = u.protocol === "https:" ? 443 : 80;
      if (u.pathname && u.pathname !== "/") {
        targetStartPath = u.pathname;
      }
    } catch {
      // fallback
    }
  } else if (domain.includes(":")) {
    // Check if it's raw IPv6 (multiple colons)
    if ((domain.match(/:/g) || []).length > 1) {
      domain = domain.replace(/^\[|\]$/g, "");
    } else {
      const parts = domain.split(":");
      domain = parts[0] || domain;
      if (parts[1]) {
        explicitPort = parseInt(parts[1], 10);
      }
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

  // 1. Subdomain Enumeration & External List Ingestion (Phase 14)
  await assertNotCancelled(scanId);
  let candidates: CandidateHost[] = [];

  if (scan.target.kind === "subdomain-list" && scan.target.metadata) {
    try {
      const parsed = JSON.parse(scan.target.metadata);
      if (Array.isArray(parsed.subdomains) && parsed.subdomains.length > 0) {
        await logEvent(
          scanId,
          `Ingesting ${parsed.subdomains.length} external subdomain(s) from imported list...`,
          "enumerate"
        );
        candidates = parsed.subdomains.map((sub: string) => {
          const raw = sub.trim().replace(/^https?:\/\//i, "");
          const hostPart = (raw.split("/")[0] || "").split(":")[0] || raw;
          return {
            hostname: hostPart,
            source: "external-import",
          };
        });
      }
    } catch {}
  }

  if (candidates.length === 0) {
    await logEvent(scanId, `Enumerating passive subdomains for ${domain}...`, "enumerate");
    candidates = await enumeratePassiveSubdomains(domain);
    await logEvent(scanId, `Discovered ${candidates.length} candidate hostname(s)`, "enumerate");
  }

  // 2. Live Host Filtering
  await assertNotCancelled(scanId);
  await logEvent(scanId, `Filtering candidate hostnames for live and responsive hosts...`, "filter");
  const liveHosts = await filterLiveHosts(candidates, {
    ports: candidatePorts,
    ipv6Enabled: scan.target.ipv6Enabled || domain.includes(":"),
    maxSubdomains: config.scanning.caps.maxSubdomains,
    timeoutMs: 5000,
  });

  await logEvent(
    scanId,
    `Identified ${liveHosts.length} live host(s) responding to HTTP/HTTPS`,
    "filter"
  );

  // Update candidate and live subdomain counters on scan record early so dashboard reflects status
  await prisma.scan.update({
    where: { id: scanId },
    data: {
      totalSubdomains: candidates.length,
      aliveSubdomains: liveHosts.length,
    },
  });

  let detectedWafGlobal = "None Detected";
  let totalCrawledAssets = 0;
  let totalFindingsCount = 0;
  const allFaviconResults: HostFaviconResult[] = [];
  const allDiscoveredEndpoints = new Set<string>();

  // Parse any test fixtures or overrides from target metadata
  let targetMeta: Record<string, any> = {};
  if (scan.target.metadata) {
    try {
      targetMeta = JSON.parse(scan.target.metadata);
    } catch {}
  }
  if (Array.isArray(targetMeta.testEndpoints)) {
    for (const ep of targetMeta.testEndpoints) {
      allDiscoveredEndpoints.add(String(ep));
    }
  }

  // Persist all discovered live hosts to DB immediately with full DNS inventory (Phase 14)
  const hostRecordIds = new Map<string, string>();
  for (const host of liveHosts) {
    const dnsInventory = await getDnsRecordInventory(host.hostname);
    // Allow mock CNAME from metadata for testing local fixtures
    let cnameVal: string | null = dnsInventory.cname.length > 0 ? (dnsInventory.cname[0] ?? null) : null;
    if (!cnameVal && targetMeta.mockCnames && targetMeta.mockCnames[host.hostname]) {
      cnameVal = String(targetMeta.mockCnames[host.hostname]);
      dnsInventory.cname = [cnameVal];
    }

    const record = await prisma.host.create({
      data: {
        scanId,
        hostname: host.hostname,
        alive: true,
        ip: host.ip,
        wafFingerprint: "None Detected",
        cname: cnameVal,
        dnsRecords: JSON.stringify(dnsInventory),
      },
    });
    hostRecordIds.set(`${host.hostname}:${host.port}`, record.id);

    // Dangling-CNAME / Subdomain-Takeover Detection (Phase 14)
    if (cnameVal) {
      const takeover = await checkSubdomainTakeover(host.hostname, cnameVal, {
        protocol: host.protocol,
        port: host.port,
        directProbeUrl: targetMeta.takeoverProbeUrl,
      });

      if (takeover && takeover.vulnerable) {
        await logEvent(
          scanId,
          `[CRITICAL] Dangling CNAME takeover detected on ${host.hostname} -> ${cnameVal} (${takeover.service})`,
          "detect"
        );
        await prisma.finding.create({
          data: {
            scanId,
            category: "SubdomainTakeover",
            severity: "critical",
            confidence: "high",
            redactedValue: `Dangling CNAME Takeover: ${host.hostname} -> ${cnameVal} (${takeover.service})`,
            fileLine: `${host.hostname} CNAME ${cnameVal}`,
            rawSnippet: JSON.stringify(takeover, null, 2),
            metadata: JSON.stringify(takeover),
            status: "active",
          },
        });
        totalFindingsCount++;
      }
    }
  }

  // AXFR Zone Transfer Misconfiguration Check (Phase 14)
  if (targetMeta.axfrNameservers || (domain && domain !== "localhost" && domain !== "127.0.0.1" && !domain.includes("::"))) {
    await logEvent(
      scanId,
      `Auditing authoritative nameservers for AXFR zone transfer misconfigurations...`,
      "detect"
    );
    const axfrResults = await checkDomainAxfr(
      domain,
      targetMeta.axfrNameservers,
      targetMeta.axfrPort || 53
    );
    for (const res of axfrResults) {
      if (res.allowed) {
        await logEvent(
          scanId,
          `[HIGH] Authoritative nameserver ${res.nameserver} allows unrestricted AXFR zone transfers!`,
          "detect"
        );
        await prisma.finding.create({
          data: {
            scanId,
            category: "DnsMisconfiguration",
            severity: "high",
            confidence: "high",
            redactedValue: `AXFR Zone Transfer Allowed on ${res.nameserver} (${domain})`,
            fileLine: `${res.nameserver}:${res.port}`,
            rawSnippet: JSON.stringify(res, null, 2),
            metadata: JSON.stringify(res),
            status: "active",
          },
        });
        totalFindingsCount++;
      }
    }
  }

  // Prioritize primary target host first, then subdomains
  const prioritizedHosts = [...liveHosts].sort((a, b) => {
    if (a.hostname === domain) return -1;
    if (b.hostname === domain) return 1;
    if (a.hostname === `www.${domain}` || a.hostname === domain.replace(/^www\./, "")) return -1;
    if (b.hostname === `www.${domain}` || b.hostname === domain.replace(/^www\./, "")) return 1;
    return 0;
  });

  // Limit how many hosts are crawled in domain/smart mode to avoid endless crawls on large enterprise domains
  const maxCrawlHosts = mode === "deep" ? 30 : 6;
  const hostsToProcess = prioritizedHosts.slice(0, maxCrawlHosts);

  // 3. Process each live host
  for (const host of hostsToProcess) {
    await assertNotCancelled(scanId);

    if (totalCrawledAssets >= modeConfig.maxJsUrls) {
      await logEvent(
        scanId,
        `Reached maximum configured JavaScript URL cap (${modeConfig.maxJsUrls}) for ${modeConfig.name}. Concluding asset crawl.`,
        "crawl"
      );
      break;
    }

    // Probe WAF & Tech Stack (Phase 16)
    let hostWaf = "None Detected";
    let hostTechStack = "Standard Web Server";
    const hostForUrl = host.hostname.includes(":") && !host.hostname.startsWith("[")
      ? `[${host.hostname}]`
      : host.hostname;

    try {
      const probeRes = await fetch(`${host.protocol}://${hostForUrl}:${host.port}/`, {
        signal: AbortSignal.timeout(4000),
      });
      const probeBody = await probeRes.text().catch(() => "");
      hostWaf = fingerprintWaf(probeRes.headers, probeBody);
      if (hostWaf !== "None Detected") {
        detectedWafGlobal = hostWaf;
      }
      const techInfo = detectTechStack(probeRes.headers, probeBody);
      hostTechStack = techInfo.summary;
    } catch {
      // continue
    }

    // Probe Favicon (Phase 13)
    const faviconRes = await probeHostFavicon(host);
    allFaviconResults.push(faviconRes);

    const hostRecordId = hostRecordIds.get(`${host.hostname}:${host.port}`);
    if (hostRecordId) {
      await prisma.host.update({
        where: { id: hostRecordId },
        data: {
          ...(hostWaf !== "None Detected" ? { wafFingerprint: hostWaf } : {}),
          ...(hostTechStack !== "Standard Web Server" ? { techStack: hostTechStack } : {}),
          ...(faviconRes.hash !== null
            ? { faviconHash: faviconRes.hash, faviconPath: faviconRes.path }
            : {}),
        },
      });
    }

    if (faviconRes.hash !== null) {
      await logEvent(
        scanId,
        `Discovered favicon for ${host.hostname}:${host.port} (mmh3: ${faviconRes.hash}${faviconRes.matchedSoftware ? `, matched: ${faviconRes.matchedSoftware.name}` : ""})`,
        "crawl"
      );
    }

    // 4. Crawl JavaScript Assets
    const delayMs = getAdaptiveDelayMs(hostWaf, config.scanning.waf.requestDelayMs);
    const isDeepCrawl = mode === "deep" || Boolean(modeConfig.deepCrawl);

    let crawledAssets: any[] = [];
    const perHostMax = mode === "deep" ? 250 : 40;
    const remainingBudget = Math.min(perHostMax, Math.max(1, modeConfig.maxJsUrls - totalCrawledAssets));

    if (isDeepCrawl) {
      await logEvent(
        scanId,
        `Running Playwright deep dynamic crawl on ${host.hostname}:${host.port} (WAF: ${hostWaf}, delay: ${delayMs}ms, max: ${remainingBudget} URLs)...`,
        "crawl"
      );

      crawledAssets = await deepCrawlLiveHostJs(host, {
        maxJsUrls: remainingBudget,
        crawlDepth: config.scanning.caps.crawlDepth,
        requestDelayMs: delayMs,
        timeoutMs: Math.min(config.scanning.caps.timeoutMs, 5000),
        startPath: targetStartPath,
        onEvent: async (msg) => {
          await logEvent(scanId, msg, "crawl");
        },
      });
    } else {
      await logEvent(
        scanId,
        `Crawling JavaScript assets from ${host.hostname}:${host.port} (WAF: ${hostWaf}, delay: ${delayMs}ms)...`,
        "crawl"
      );

      crawledAssets = await crawlLiveHostJs(host, {
        maxJsUrls: remainingBudget,
        crawlDepth: config.scanning.caps.crawlDepth,
        requestDelayMs: delayMs,
        timeoutMs: Math.min(config.scanning.caps.timeoutMs, 5000),
        startPath: targetStartPath,
      });
    }

    totalCrawledAssets += crawledAssets.length;
    await logEvent(
      scanId,
      `Retrieved ${crawledAssets.length} JavaScript asset(s) from ${host.hostname}`,
      "crawl"
    );

    // 5. Secret Detection & Endpoint Extraction
    if (crawledAssets.length > 0) {
      await logEvent(
        scanId,
        `Running secret detection and endpoint extraction on assets from ${host.hostname}...`,
        "detect"
      );
    }

    const currentHostId = hostRecordId || (await prisma.host.findFirst({ where: { scanId, hostname: host.hostname } }))!.id;

    for (const asset of crawledAssets) {
      await assertNotCancelled(scanId);
      // Save Asset record
      const assetRecord = await prisma.asset.create({
        data: {
          hostId: currentHostId,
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
      for (const ep of endpointFindings) {
        allDiscoveredEndpoints.add(ep.redactedValue);
      }
      const allFindings = [...secretFindings, ...endpointFindings];

      for (const finding of allFindings) {
        await persistFinding(finding, assetRecord.id, scanId);
        totalFindingsCount++;
      }
    }

    // 5.5. Scoped Exposure-Template Scanning (Phase 16)
    await logEvent(
      scanId,
      `Auditing scoped exposure templates on ${host.hostname}:${host.port} (tech: ${hostTechStack})...`,
      "detect"
    );

    const exposureFindings = await scanHostExposures(host, hostTechStack);
    for (const exp of exposureFindings) {
      await assertNotCancelled(scanId);
      await prisma.finding.create({
        data: {
          scanId,
          category: "exposure-misconfiguration",
          severity: exp.severity,
          confidence: "high",
          redactedValue: exp.redactedValue,
          fileLine: `${host.hostname}:${host.port}${exp.path}`,
          rawSnippet: exp.rawSnippet,
          metadata: JSON.stringify({
            templateId: exp.templateId,
            templateName: exp.templateName,
            path: exp.path,
            url: exp.url,
            statusCode: exp.statusCode,
            description: exp.description,
            remediation: exp.remediation,
            techStack: exp.techStack,
          }),
        },
      });
      totalFindingsCount++;
      await logEvent(
        scanId,
        `[${exp.severity.toUpperCase()}] Exposed misconfiguration on ${host.hostname}: ${exp.templateName} (${exp.path})`,
        "detect"
      );
    }

    // Update live counters in DB after processing each host
    await prisma.scan.update({
      where: { id: scanId },
      data: {
        jsFilesCrawled: totalCrawledAssets,
        findingsCount: totalFindingsCount,
      },
    }).catch(() => {});
  }

  // 6. Favicon Asset Clustering (Phase 13)
  const faviconClusters = clusterHostsByFavicon(allFaviconResults);
  if (faviconClusters.length > 0) {
    await logEvent(
      scanId,
      `Identified ${faviconClusters.length} favicon asset cluster(s)`,
      "detect"
    );

    let shodanKey: string | null = null;
    try {
      const shodanSetting = await prisma.setting.findUnique({
        where: { key: "shodan_config" },
      });
      if (shodanSetting?.encryptedValue) {
        const encKey =
          process.env.APP_ENCRYPTION_KEY || "wraithjs_local_dev_encryption_key_32_bytes_long_ok";
        const decrypted = decryptData(shodanSetting.encryptedValue, encKey);
        const parsed = JSON.parse(decrypted);
        if (parsed.apiKey) shodanKey = parsed.apiKey;
      }
    } catch {}

    for (const cluster of faviconClusters) {
      let shodanTotal: number | null = null;
      if (shodanKey) {
        shodanTotal = (await queryShodanFavicon(cluster.hash, shodanKey))?.total ?? null;
      }

      const clusterTitle = cluster.matchedSoftware
        ? `Favicon: ${cluster.hash} (${cluster.matchedSoftware.name})`
        : `Favicon: ${cluster.hash}`;

      const snippetObj = {
        hash: cluster.hash,
        dork: cluster.dork,
        hosts: cluster.hosts,
        matchedSoftware: cluster.matchedSoftware?.name || null,
        shodanTotal,
      };

      await prisma.finding.create({
        data: {
          scanId,
          category: "AssetCluster",
          severity: cluster.matchedSoftware ? "medium" : "info",
          confidence: "high",
          redactedValue: clusterTitle,
          fileLine: cluster.hosts.join(", "),
          rawSnippet: JSON.stringify(snippetObj, null, 2),
          metadata: JSON.stringify(snippetObj),
          status: "active",
        },
      });
      totalFindingsCount++;
    }
  }

  // 6.5 Cloud Storage Bucket Discovery (Phase 15)
  if (
    targetMeta.mockBucketBaseUrls ||
    (domain &&
      domain !== "localhost" &&
      domain !== "127.0.0.1" &&
      !domain.includes("::"))
  ) {
    await logEvent(
      scanId,
      `Auditing cloud storage bucket permutations (S3, GCS, Azure) for ${domain}...`,
      "detect"
    );

    const exposedBuckets = await discoverTargetBuckets(domain, {
      maxPermutations: 24,
      mockBaseUrls: targetMeta.mockBucketBaseUrls,
      onProgress: async (msg) => {
        await logEvent(scanId, msg, "detect");
      },
    });

    for (const bucket of exposedBuckets) {
      const title = `Publicly Listable ${bucket.provider.toUpperCase()} Bucket: ${bucket.bucketName}`;
      const snippetObj = {
        bucketName: bucket.bucketName,
        provider: bucket.provider,
        url: bucket.url,
        listable: bucket.listable,
        readable: bucket.readable,
        statusCode: bucket.statusCode,
        sampleObjects: bucket.sampleObjects,
      };

      await prisma.finding.create({
        data: {
          scanId,
          category: "cloud-storage-exposure",
          severity: "high",
          confidence: "high",
          redactedValue: title,
          fileLine: bucket.url,
          rawSnippet: JSON.stringify(snippetObj, null, 2),
          metadata: JSON.stringify(snippetObj),
          status: "active",
        },
      });
      totalFindingsCount++;
    }
  }

  // 6.6. Authenticated Application/API Surface Mapping (Phase 17)
  const appMapCount = await executeApplicationMapping(
    scanId,
    scan.targetId,
    targetValue,
    targetMeta,
    allDiscoveredEndpoints,
    liveHosts
  );
  totalFindingsCount += appMapCount;

  // 7. Update Scan metrics and status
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
  await finalizeScanCompletion(scanId, scan.targetId);
}
