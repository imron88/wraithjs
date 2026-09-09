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
  const delayMs = options.requestDelayMs ?? 100;
  const timeoutMs = Math.min(options.timeoutMs ?? 5000, 5000);
  const hostForUrl = host.hostname.includes(":") && !host.hostname.startsWith("[")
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
    if (rawSrc) {
      try {
        const resolved = new URL(rawSrc, baseUrl).href;
        discoveredJsUrls.add(resolved);
      } catch {
        // ignore invalid URL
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

  // 3. Crawl discovered JS URLs up to maxUrls
  const queue = Array.from(discoveredJsUrls);

  while (queue.length > 0 && crawledAssets.length < maxUrls) {
    const jsUrl = queue.shift()!;
    if (visitedUrls.has(jsUrl)) continue;
    visitedUrls.add(jsUrl);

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

      if (!res.ok) continue;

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
            signal: AbortSignal.timeout(1500),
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
            signal: AbortSignal.timeout(5000),
          });
          if (mapRes.ok) {
            sourceMapContent = await mapRes.text();
          }
        } catch {
          // Source map fetch failed, not fatal
        }
      }

      crawledAssets.push({
        url: jsUrl,
        content: jsCode,
        contentHash,
        hasSourceMap,
        sourceMapUrl,
        sourceMapContent,
      });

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
    } catch (err) {
      console.warn(`[Crawler] Failed to fetch script ${jsUrl}:`, err);
    }
  }

  return crawledAssets;
}
