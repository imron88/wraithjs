import path from "node:path";
import { SourceMapResolver } from "../sourcemap/resolver.js";
import { DetectedFinding } from "../detector/secretDetector.js";

const ENDPOINT_PATTERNS: Array<{ name: string; pattern: RegExp }> = [
  {
    name: "Internal/Admin API Route",
    pattern: /['"`](\/(?:api\/v[0-9]+|internal|admin|private|management)\/[a-zA-Z0-9_\-\./]+)['"`]/g,
  },
  {
    name: "GraphQL Endpoint",
    pattern: /['"`](\/(?:api\/)?graphql(?:\/[a-zA-Z0-9_\-\./]+)?)['"`]/g,
  },
  {
    name: "AWS S3 Storage Bucket",
    pattern: /(https?:\/\/[a-zA-Z0-9.\-_]+\.s3(?:\.[a-z0-9\-]+)?\.amazonaws\.com\/[a-zA-Z0-9.\-_/]*)/g,
  },
  {
    name: "Azure Blob Storage",
    pattern: /(https?:\/\/[a-zA-Z0-9.\-_]+\.blob\.core\.windows\.net\/[a-zA-Z0-9.\-_/]*)/g,
  },
  {
    name: "Google Cloud Storage",
    pattern: /(https?:\/\/storage\.googleapis\.com\/[a-zA-Z0-9.\-_/]*)/g,
  },
  {
    name: "Staging/Internal Host Reference",
    pattern: /(https?:\/\/[a-zA-Z0-9.\-]+(?:-dev|-stage|-staging|-internal|-qa|\.internal|\.corp)[a-zA-Z0-9.\-:/]*)/g,
  },
  {
    name: "HTTP Client Call Endpoint",
    pattern: /(?:fetch|axios\.(?:get|post|put|delete|patch))\s*\(\s*['"`](\/[a-zA-Z0-9_\-\./]{3,})['"`]/g,
  },
];

const IGNORED_PATHS = new Set([
  "/",
  "/index.html",
  "/favicon.ico",
  "/static",
  "/assets",
  "/robots.txt",
  "/manifest.json",
]);

export function extractEndpointsInAsset(
  content: string,
  assetUrl: string,
  sourceMapResolver?: SourceMapResolver | null
): DetectedFinding[] {
  const findings: DetectedFinding[] = [];
  const seenEndpoints = new Set<string>();

  const urlBasename = assetUrl.includes("#inline")
    ? (assetUrl.split("#")[1] || "inline.js")
    : path.basename(new URL(assetUrl.startsWith("http") ? assetUrl : `http://localhost/${assetUrl}`).pathname) || "bundle.js";

  const lines = content.split("\n");

  const lineOffsets: number[] = [0];
  for (let i = 0; i < content.length; i++) {
    if (content[i] === "\n") {
      lineOffsets.push(i + 1);
    }
  }

  function getLineCol(charIndex: number): { line: number; col: number } {
    let low = 0;
    let high = lineOffsets.length - 1;
    let bestLine = 0;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const offset = lineOffsets[mid] ?? 0;
      if (offset <= charIndex) {
        bestLine = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    const line = bestLine + 1;
    const lineOffset = lineOffsets[bestLine] ?? 0;
    const col = charIndex - lineOffset + 1;
    return { line, col };
  }

  for (const epConfig of ENDPOINT_PATTERNS) {
    epConfig.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = epConfig.pattern.exec(content)) !== null) {
      const endpoint = match[1]?.trim();
      if (!endpoint || IGNORED_PATHS.has(endpoint)) continue;

      if (/\.(png|jpe?g|gif|svg|css|woff2?|ico)$/i.test(endpoint)) {
        continue;
      }

      if (seenEndpoints.has(endpoint)) {
        continue;
      }
      seenEndpoints.add(endpoint);

      const matchIndex = match.index;
      const { line, col } = getLineCol(matchIndex);
      const lineContent = lines[line - 1] || "";
      const rawSnippet = lineContent.slice(Math.max(0, col - 20), Math.min(lineContent.length, col + endpoint.length + 20)).trim();

      let fileLine = `${urlBasename}:${line}`;
      let finalSnippet = rawSnippet;

      if (sourceMapResolver) {
        const orig = sourceMapResolver.resolveLocation(line, col);
        if (orig) {
          fileLine = `${orig.sourceFile}:${orig.originalLine}`;
          if (orig.snippet) finalSnippet = orig.snippet;
        }
      }

      findings.push({
        category: "Hidden Endpoint",
        severity: "info",
        confidence: "medium",
        redactedValue: endpoint,
        fileLine,
        rawSnippet: finalSnippet,
        ruleId: `endpoint-${epConfig.name.toLowerCase().replace(/\s+/g, "-")}`,
      });
    }
  }

  return findings;
}
