import crypto from "node:crypto";
import { LiveHost } from "../enumerator/types.js";

export interface CrawledAsset {
  url: string;
  content: string;
  contentHash: string;
  hasSourceMap: boolean;
  sourceMapUrl?: string;
  sourceMapContent?: string;
  isInline?: boolean;
}

export interface CrawlOptions {
  maxJsUrls?: number;
  crawlDepth?: number;
  requestDelayMs?: number;
  timeoutMs?: number;
  startPath?: string;
}

export async function crawlLiveHostJs(
  host: LiveHost,
  options: CrawlOptions = {}
): Promise<CrawledAsset[]> {
  const maxUrls = options.maxJsUrls ?? 500;
  const delayMs = options.requestDelayMs ?? 50;
  const timeoutMs = Math.min(options.timeoutMs ?? 3500, 3500);
  const hostForUrl =
    host.ip === "127.0.0.1" &&
    (host.hostname.endsWith(".local") ||
      host.hostname.endsWith(".test") ||
      host.hostname.endsWith(".localhost"))
      ? "127.0.0.1"
      : host.hostname.includes(":") && !host.hostname.startsWith("[")
      ? `[${host.hostname}]`
      : host.hostname;
  const baseUrl = `${host.protocol}://${hostForUrl}:${host.port}/`;
  const targetUrl = options.startPath ? new URL(options.startPath, baseUrl).href : baseUrl;

  const crawledAssets: CrawledAsset[] = [];
  const visitedUrls = new Set<string>();
  const discoveredJsUrls = new Set<string>();

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  // 1. Fetch root page HTML
  let rootHtml = "";
  try {
    const res = await fetch(targetUrl, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) WraithJS/2.0",
        Host: host.hostname,
      },
    });
    if (res.ok) {
      rootHtml = await res.text();
    }
  } catch (err) {
    console.warn(`[Crawler] Failed to fetch root HTML for ${baseUrl}:`, err);
    return [];
  }

  // 2. Extract script tags from HTML
  const scriptSrcRegex = /<script\b[^>]*?\bsrc=["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptSrcRegex.exec(rootHtml)) !== null) {
    const rawSrc = match[1];
    if (rawSrc && !rawSrc.startsWith("data:")) {
      try {
        const resolved = new URL(rawSrc, baseUrl).href;
        discoveredJsUrls.add(resolved);
      } catch {
        // invalid URL, ignore
      }
    }
  }

  // <link rel="preload" as="script" href="..."> / modulepreload
  const linkRegex = /<link\b[^>]*?\bhref=["']([^"']+)["'][^>]*>/gi;
  while ((match = linkRegex.exec(rootHtml)) !== null) {
    const tag = match[0];
    const rawHref = match[1];
    if (rawHref && tag.includes("preload") && (tag.includes("script") || rawHref.endsWith(".js"))) {
      try {
        const resolved = new URL(rawHref, baseUrl).href;
        discoveredJsUrls.add(resolved);
      } catch {
        // ignore
      }
    }
  }

  // Inline scripts: <script>...</script> (without src)
  const inlineScriptRegex = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let inlineIndex = 0;
  while ((match = inlineScriptRegex.exec(rootHtml)) !== null) {
    const code = match[1]?.trim();
    if (code && code.length > 20) {
      const hash = crypto.createHash("sha256").update(code).digest("hex");
      crawledAssets.push({
        url: `${baseUrl}#inline-script-${inlineIndex++}.js`,
        content: code,
        contentHash: hash,
        hasSourceMap: false,
        isInline: true,
      });
    }
  }

  // 3. Crawl discovered JS URLs up to maxUrls with concurrency & circuit breaker
  const queue = Array.from(discoveredJsUrls);
  let consecutiveFailures = 0;
  const MAX_CONSECUTIVE_FAILURES = 4;
  const CONCURRENCY = 4;

  async function fetchSingleAsset(jsUrl: string): Promise<CrawledAsset | null> {
    if (delayMs > 0) {
      await sleep(delayMs);
    }

    try {
      const res = await fetch(jsUrl, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) WraithJS/2.0",
        },
      });

      if (!res.ok) {
        consecutiveFailures++;
        return null;
      }

      consecutiveFailures = 0;
      const jsCode = await res.text();
      const contentHash = crypto.createHash("sha256").update(jsCode).digest("hex");

      // Check for source map directive
      let hasSourceMap = false;
      let sourceMapUrl: string | undefined;
      let sourceMapContent: string | undefined;

      const smMatch = jsCode.match(/\/\/[#@]\s*sourceMappingURL=([^\s'"]+)/);
      if (smMatch && smMatch[1]) {
        const rawMapUrl = smMatch[1];
        if (rawMapUrl.startsWith("data:application/json;base64,")) {
          hasSourceMap = true;
          sourceMapUrl = "inline";
          try {
            const base64Data = rawMapUrl.split(",")[1];
            if (base64Data) {
              sourceMapContent = Buffer.from(base64Data, "base64").toString("utf8");
            }
          } catch {
            // failed to decode inline sourcemap
          }
        } else {
          try {
            sourceMapUrl = new URL(rawMapUrl, jsUrl).href;
            hasSourceMap = true;
          } catch {
            // invalid map url
          }
        }
      } else {
        // Proactively probe for sibling .map file
        try {
          const candidateMapUrl = `${jsUrl}.map`;
          const mapRes = await fetch(candidateMapUrl, {
            method: "HEAD",
            signal: AbortSignal.timeout(1200),
          });
          const contentType = mapRes.headers.get("content-type") || "";
          if (
            mapRes.ok &&
            mapRes.status === 200 &&
            !contentType.includes("html")
          ) {
            hasSourceMap = true;
            sourceMapUrl = candidateMapUrl;
          }
        } catch {
          // No sibling map found
        }
      }

      // If we found an external source map URL, fetch it
      if (hasSourceMap && sourceMapUrl && sourceMapUrl !== "inline" && !sourceMapContent) {
        try {
          const mapRes = await fetch(sourceMapUrl, {
            signal: AbortSignal.timeout(3000),
          });
          if (mapRes.ok) {
            sourceMapContent = await mapRes.text();
          }
        } catch {
          // Source map fetch failed, not fatal
        }
      }

      // Look for dynamic chunk imports inside this JS file to add to queue
      const dynamicChunkRegex = /(?:import\s*\(\s*["']([^"']+\.js)["']\s*\)|["']([a-zA-Z0-9_\-\/]+\.chunk\.js)["'])/g;
      let chunkMatch: RegExpExecArray | null;
      while ((chunkMatch = dynamicChunkRegex.exec(jsCode)) !== null) {
        const chunkPath = chunkMatch[1] || chunkMatch[2];
        if (chunkPath) {
          try {
            const resolvedChunk = new URL(chunkPath, jsUrl).href;
            if (!visitedUrls.has(resolvedChunk) && !queue.includes(resolvedChunk)) {
              queue.push(resolvedChunk);
            }
          } catch {
            // ignore
          }
        }
      }

      return {
        url: jsUrl,
        content: jsCode,
        contentHash,
        hasSourceMap,
        sourceMapUrl,
        sourceMapContent,
      };
    } catch {
      consecutiveFailures++;
      return null;
    }
  }

  while (queue.length > 0 && crawledAssets.length < maxUrls) {
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      console.warn(`[Crawler] Aborting remaining JS crawl for ${baseUrl} after ${MAX_CONSECUTIVE_FAILURES} consecutive timeouts/failures.`);
      break;
    }

    const batch: string[] = [];
    while (queue.length > 0 && batch.length < CONCURRENCY && crawledAssets.length + batch.length < maxUrls) {
      const u = queue.shift()!;
      if (!visitedUrls.has(u)) {
        visitedUrls.add(u);
        batch.push(u);
      }
    }

    if (batch.length === 0) break;

    const results = await Promise.all(batch.map((u) => fetchSingleAsset(u)));
    for (const res of results) {
      if (res && crawledAssets.length < maxUrls) {
        crawledAssets.push(res);
      }
    }
  }

  return crawledAssets;
}
