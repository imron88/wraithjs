import crypto from "node:crypto";
import fs from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { LiveHost } from "../enumerator/types.js";
import { CrawledAsset, CrawlOptions, crawlLiveHostJs } from "./staticCrawler.js";

export interface DeepCrawlOptions extends CrawlOptions {
  onEvent?: (message: string) => Promise<void> | void;
}

/**
 * Playwright-based Deep Dynamic Crawler for WraithJS.
 * Navigates with headless Chromium, intercepts runtime network requests,
 * and simulates user interactions (scrolling, clicking dynamic triggers)
 * to discover lazily-loaded chunks and dynamic import() modules.
 */
export async function deepCrawlLiveHostJs(
  host: LiveHost,
  options: DeepCrawlOptions = {}
): Promise<CrawledAsset[]> {
  const maxUrls = options.maxJsUrls ?? 5000;
  const timeoutMs = options.timeoutMs ?? 20000;
  const onEvent = options.onEvent || (() => {});

  const hostForUrl = host.hostname.includes(":") && !host.hostname.startsWith("[")
    ? `[${host.hostname}]`
    : host.hostname;
  const baseUrl = `${host.protocol}://${hostForUrl}:${host.port}/`;

  const crawledAssets: CrawledAsset[] = [];
  const seenUrls = new Set<string>();
  const seenHashes = new Set<string>();

  let browser: Browser | null = null;
  let context: BrowserContext | null = null;

  try {
    await onEvent(`Launching headless Chromium for deep dynamic crawling...`);

    const executablePath =
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
      (process.platform === "linux" && fs.existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined);

    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
      ],
    });

    context = await browser.newContext({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 WraithJS/2.0",
      ignoreHTTPSErrors: true,
      viewport: { width: 1280, height: 800 },
    });

    const page: Page = await context.newPage();

    // 1. Intercept network responses to capture scripts and dynamic chunks
    page.on("response", async (response) => {
      if (crawledAssets.length >= maxUrls) return;
      try {
        const url = response.url();
        if (seenUrls.has(url)) return;

        const contentType = (response.headers()["content-type"] || "").toLowerCase();
        const requestType = response.request().resourceType();
        const isJs =
          requestType === "script" ||
          url.endsWith(".js") ||
          url.endsWith(".mjs") ||
          url.includes(".chunk.js") ||
          contentType.includes("javascript") ||
          contentType.includes("ecmascript");

        if (isJs && (response.status() === 200 || response.status() === 304)) {
          seenUrls.add(url);
          const body = await response.text().catch(() => "");
          if (!body || body.length < 10) return;

          const contentHash = crypto.createHash("sha256").update(body).digest("hex");
          if (seenHashes.has(contentHash)) return;
          seenHashes.add(contentHash);

          // Check for source map directive
          let hasSourceMap = false;
          let sourceMapUrl: string | undefined;
          let sourceMapContent: string | undefined;

          const smMatch = body.match(/\/\/[#@]\s*sourceMappingURL=([^\s'"]+)/);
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
                // ignore base64 decode failure
              }
            } else {
              try {
                sourceMapUrl = new URL(rawMapUrl, url).href;
                hasSourceMap = true;
              } catch {
                // invalid map URL
              }
            }
          }

          // Probe sibling .map if not found in code
          if (!hasSourceMap) {
            try {
              const candidateMapUrl = `${url}.map`;
              const mapRes = await fetch(candidateMapUrl, {
                method: "HEAD",
                signal: AbortSignal.timeout(3000),
              }).catch(() => null);

              if (mapRes && mapRes.ok && mapRes.status === 200) {
                const ct = mapRes.headers.get("content-type") || "";
                if (!ct.includes("html")) {
                  hasSourceMap = true;
                  sourceMapUrl = candidateMapUrl;
                }
              }
            } catch {
              // ignore
            }
          }

          // Fetch external source map if present
          if (hasSourceMap && sourceMapUrl && sourceMapUrl !== "inline" && !sourceMapContent) {
            try {
              const mapRes = await fetch(sourceMapUrl, {
                signal: AbortSignal.timeout(5000),
              });
              if (mapRes.ok) {
                sourceMapContent = await mapRes.text();
              }
            } catch {
              // ignore
            }
          }

          crawledAssets.push({
            url,
            content: body,
            contentHash,
            hasSourceMap,
            sourceMapUrl,
            sourceMapContent,
            isInline: false,
          });

          await onEvent(`[Deep Crawl] Discovered runtime JavaScript asset: ${url}`);
        }
      } catch (err) {
        // network response processing error
      }
    });

    const targetUrl = options.startPath ? new URL(options.startPath, baseUrl).href : baseUrl;

    // 2. Navigate to target URL
    await onEvent(`Navigating to ${targetUrl} with Playwright browser...`);
    await page.goto(targetUrl, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    }).catch(async () => {
      // Fallback load if timeout reached
      await onEvent(`DOM load timeout; continuing with captured content...`);
    });

    // Brief settling pause for initial scripts
    await page.waitForTimeout(600);

    // 3. Simulated Interactions to trigger dynamic imports and lazy chunks
    await onEvent(`Simulating user interactions (scroll & triggers) to load dynamic chunks...`);

    // (a) Scroll to bottom
    try {
      await page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
      });
      await page.waitForTimeout(400);
    } catch {
      // ignore
    }

    // (b) Click interactive elements to trigger dynamic imports / lazy chunk loading
    try {
      const clickableSelectors = [
        "button",
        "[role='button']",
        "a[href^='#']",
        "a[href^='javascript:']",
        "[data-trigger]",
        "[data-lazy]",
        "[data-action]",
        ".btn",
      ];
      const elements = await page.$$(clickableSelectors.join(", "));
      for (const el of elements.slice(0, 10)) {
        try {
          if (await el.isVisible()) {
            await el.click({ timeout: 1000 }).catch(() => {});
            await page.waitForTimeout(250);
          }
        } catch {
          // ignore click errors on non-actionable elements
        }
      }
    } catch {
      // ignore interaction query errors
    }

    // (c) Wait for any pending network requests to settle
    await page.waitForTimeout(600);

    // 4. Extract inline scripts from the rendered DOM
    try {
      const inlineScripts = await page.$$eval("script:not([src])", (scripts) => {
        return scripts.map((s) => s.textContent || "").filter((c) => c.trim().length > 20);
      });

      let inlineIndex = 0;
      for (const code of inlineScripts) {
        if (!code) continue;
        const hash = crypto.createHash("sha256").update(code).digest("hex");
        if (!seenHashes.has(hash)) {
          seenHashes.add(hash);
          crawledAssets.push({
            url: `${baseUrl}#inline-script-deep-${inlineIndex++}.js`,
            content: code,
            contentHash: hash,
            hasSourceMap: false,
            isInline: true,
          });
        }
      }
    } catch {
      // ignore DOM eval error
    }

    await onEvent(`Deep crawl captured ${crawledAssets.length} asset(s) via Playwright.`);
  } catch (err: any) {
    console.warn(`[DeepCrawler] Playwright execution failed (${err?.message}), falling back to static crawler:`, err);
    await onEvent(`Playwright dynamic crawler encountered an error (${err?.message || "browser error"}); falling back to static crawler.`);
    const fallbackAssets = await crawlLiveHostJs(host, options);
    return fallbackAssets;
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }

  // 5. Also run static crawler to guarantee union of all static and dynamic assets
  try {
    const staticAssets = await crawlLiveHostJs(host, options);
    for (const asset of staticAssets) {
      if (!seenUrls.has(asset.url) && !seenHashes.has(asset.contentHash) && crawledAssets.length < maxUrls) {
        seenUrls.add(asset.url);
        seenHashes.add(asset.contentHash);
        crawledAssets.push(asset);
      }
    }
  } catch {
    // ignore
  }

  return crawledAssets;
}
