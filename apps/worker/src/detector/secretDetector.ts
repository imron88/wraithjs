import path from "node:path";
import { loadDetectionRules, DetectionRule } from "@wraithjs/rules";
import { redactSecret } from "@wraithjs/shared";
import { isFalsePositive } from "./falsePositive.js";
import { scanHighEntropyStrings } from "./entropy.js";
import { SourceMapResolver } from "../sourcemap/resolver.js";

export interface DetectedFinding {
  category: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  confidence: "high" | "medium" | "low";
  redactedValue: string;
  rawValue?: string;
  fileLine: string;
  rawSnippet: string;
  ruleId?: string;
}

export function detectSecretsInAsset(
  content: string,
  assetUrl: string,
  sourceMapResolver?: SourceMapResolver | null,
  customRules?: DetectionRule[]
): DetectedFinding[] {
  const rules = customRules || loadDetectionRules();
  const findings: DetectedFinding[] = [];
  const seenKeys = new Set<string>();

  const urlBasename = assetUrl.includes("#inline")
    ? (assetUrl.split("#")[1] || "inline.js")
    : path.basename(new URL(assetUrl.startsWith("http") ? assetUrl : `http://localhost/${assetUrl}`).pathname) || "bundle.js";

  const lines = content.split("\n");

  // Pre-calculate line start offsets for fast index-to-line/col lookup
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

  const seenRawSecrets = new Set<string>();

  // 1. Evaluate YAML Rule Pack
  for (const rule of rules) {
    if (!rule.compiledRegex) continue;

    rule.compiledRegex.lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = rule.compiledRegex.exec(content)) !== null) {
      const secret = (match[1] || match[0]).trim();
      const matchIndex = match.index;
      const { line, col } = getLineCol(matchIndex);

      const lineContent = lines[line - 1] || "";
      const snippetStart = Math.max(0, col - 30);
      const snippetEnd = Math.min(lineContent.length, col + secret.length + 30);
      const rawSnippet = lineContent.slice(snippetStart, snippetEnd).trim();

      if (isFalsePositive(secret, rule.category, rawSnippet)) {
        continue;
      }

      let fileLine = `${urlBasename}:${line}`;
      let finalSnippet = rawSnippet;

      if (sourceMapResolver) {
        const orig = sourceMapResolver.resolveLocation(line, col);
        if (orig) {
          fileLine = `${orig.sourceFile}:${orig.originalLine}`;
          if (orig.snippet) {
            finalSnippet = orig.snippet;
          }
        }
      }

      const redacted = redactSecret(secret);
      const safeSnippet = finalSnippet.includes(secret)
        ? finalSnippet.split(secret).join(redacted)
        : finalSnippet;
      const dedupeKey = `${redacted}@@${fileLine}`;

      if (!seenKeys.has(dedupeKey)) {
        seenKeys.add(dedupeKey);
        seenRawSecrets.add(secret);
        findings.push({
          category: rule.category,
          severity: rule.severity,
          confidence: rule.confidence,
          redactedValue: redacted,
          rawValue: secret,
          fileLine,
          rawSnippet: safeSnippet,
          ruleId: rule.id,
        });
      }
    }
  }

  // 2. High-Entropy Scan
  const entropyCandidates = scanHighEntropyStrings(content);
  for (const cand of entropyCandidates) {
    // Skip if this token was already identified by a specific rule pattern
    const isAlreadyCovered = Array.from(seenRawSecrets).some(
      (s) => cand.raw === s || cand.raw.includes(s) || s.includes(cand.raw)
    );
    if (isAlreadyCovered) {
      continue;
    }

    const lineContent = lines[cand.line - 1] || "";
    const rawSnippet = lineContent.slice(Math.max(0, cand.col - 30), Math.min(lineContent.length, cand.col + cand.raw.length + 30)).trim();

    if (isFalsePositive(cand.raw, "High-Entropy Secret", rawSnippet)) {
      continue;
    }

    let fileLine = `${urlBasename}:${cand.line}`;
    let finalSnippet = rawSnippet;

    if (sourceMapResolver) {
      const orig = sourceMapResolver.resolveLocation(cand.line, cand.col);
      if (orig) {
        fileLine = `${orig.sourceFile}:${orig.originalLine}`;
        if (orig.snippet) finalSnippet = orig.snippet;
      }
    }

    const redacted = redactSecret(cand.raw);
    const safeSnippet = finalSnippet.includes(cand.raw)
      ? finalSnippet.split(cand.raw).join(redacted)
      : finalSnippet;
    const dedupeKey = `${redacted}@@${fileLine}`;

    if (!seenKeys.has(dedupeKey)) {
      seenKeys.add(dedupeKey);
      findings.push({
        category: "High Entropy String",
        severity: "medium",
        confidence: "medium",
        redactedValue: redacted,
        rawValue: cand.raw,
        fileLine,
        rawSnippet: safeSnippet,
      });
    }
  }

  return findings;
}
