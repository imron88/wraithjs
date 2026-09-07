import fs from "node:fs";
import path from "node:path";
import yaml from "yaml";
import type { WraithConfig } from "./types.js";

export const DEFAULT_CONFIG: WraithConfig = {
  app: {
    name: "WraithJS",
    version: "2.0.0",
    port: 3000,
    host: "0.0.0.0",
  },
  scanning: {
    caps: {
      maxSubdomains: 200,
      maxJsUrls: 5000,
      maxBulkTargets: 50,
      crawlDepth: 3,
      timeoutMs: 30000,
    },
    modes: {
      domain: {
        name: "Domain Scan",
        description: "Fast sweep of passive sources, live subdomains, and root JS assets",
        maxJsUrls: 500,
        deepCrawl: false,
      },
      smart: {
        name: "Smart Target",
        description: "Balanced sweep with prioritized endpoints and selective chunk analysis",
        maxJsUrls: 2000,
        deepCrawl: false,
      },
      deep: {
        name: "Deep Scan",
        description: "Exhaustive recursive crawl + JS analysis + dynamic imports + hidden endpoint mapping",
        maxJsUrls: 5000,
        deepCrawl: true,
      },
    },
    waf: {
      requestDelayMs: 250,
      headerRotation: true,
    },
  },
  rateLimits: {
    apiV1: {
      requestsPerMinute: 60,
      requestsPerDay: 1000,
    },
  },
};

/**
 * Loads wraithjs.config.yaml from the project root or specified path.
 */
export function loadConfig(configPath?: string): WraithConfig {
  const candidatePaths = [
    configPath,
    path.resolve(process.cwd(), "wraithjs.config.yaml"),
    path.resolve(process.cwd(), "../../wraithjs.config.yaml"),
    path.resolve(process.cwd(), "../wraithjs.config.yaml"),
  ].filter(Boolean) as string[];

  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      try {
        const fileContent = fs.readFileSync(p, "utf8");
        const parsed = yaml.parse(fileContent);
        return {
          app: { ...DEFAULT_CONFIG.app, ...(parsed?.app || {}) },
          scanning: {
            caps: { ...DEFAULT_CONFIG.scanning.caps, ...(parsed?.scanning?.caps || {}) },
            modes: { ...DEFAULT_CONFIG.scanning.modes, ...(parsed?.scanning?.modes || {}) },
            waf: { ...DEFAULT_CONFIG.scanning.waf, ...(parsed?.scanning?.waf || {}) },
          },
          rateLimits: {
            apiV1: {
              ...DEFAULT_CONFIG.rateLimits.apiV1,
              ...(parsed?.rateLimits?.apiV1 || {}),
            },
          },
          ai: parsed?.ai || DEFAULT_CONFIG.ai,
        };
      } catch (err) {
        console.warn(`[Config] Failed to parse config file at ${p}, using defaults:`, err);
        return DEFAULT_CONFIG;
      }
    }
  }

  return DEFAULT_CONFIG;
}

/**
 * Parses an interval string (e.g. "1h", "6h", "12h", "24h", "7d", "30m") into a future Date.
 */
export function calculateNextRun(intervalStr?: string | null, baseDate: Date = new Date()): Date {
  const defaultMs = 24 * 60 * 60 * 1000; // 24 hours
  if (!intervalStr) {
    return new Date(baseDate.getTime() + defaultMs);
  }

  const trimmed = intervalStr.trim().toLowerCase();
  const match = trimmed.match(/^(\d+)\s*([mhd])$/);
  if (!match) {
    return new Date(baseDate.getTime() + defaultMs);
  }

  const value = parseInt(match[1]!, 10);
  const unit = match[2]!;

  let multiplier = 1000;
  if (unit === "m") {
    multiplier = 60 * 1000;
  } else if (unit === "h") {
    multiplier = 60 * 60 * 1000;
  } else if (unit === "d") {
    multiplier = 24 * 60 * 60 * 1000;
  }

  return new Date(baseDate.getTime() + value * multiplier);
}
