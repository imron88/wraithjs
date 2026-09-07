import type { FindingInput, ScanTriageInput } from "./types.js";

export function buildFindingAnalysisPrompt(finding: FindingInput): { system: string; user: string } {
  const system = `You are WraithJS Security Intelligence, an automated application security triage assistant.
Your task is to analyze discovered secrets and client-side vulnerabilities to assist penetration testers and security engineers with defense and remediation.
Always format your response as valid JSON matching this exact structure:
{
  "impact": "Plain-language explanation of what an attacker could access or execute with this exposed asset",
  "exploitationPath": "Plausible, realistic scenario of how this finding could be leveraged in a cyberattack chain",
  "remediation": "Step-by-step technical guidance to rotate, revoke, invalidate, and secure this credential"
}
Do not include any text outside the JSON object.`;

  const user = `Analyze this security finding detected in client-side code:
Category: ${finding.category}
Severity: ${finding.severity}
Confidence: ${finding.confidence}
Redacted Evidence Token: ${finding.redactedValue}
Source Location: ${finding.fileLine || "Unknown file location"}
Code Snippet:
${finding.rawSnippet || "(No snippet available)"}`;

  return { system, user };
}

export function buildGhostTriagePrompt(scan: ScanTriageInput): { system: string; user: string } {
  const system = `You are WraithJS Ghost AI Mode, an elite client-side attack surface intelligence specialist.
Your task is to analyze all findings from a scan target, rank them by real-world exploitability, summarize the overall exposure risk, and highlight any obfuscation patterns.
Respond with strictly valid JSON matching this exact structure:
{
  "triageSummary": "Executive summary of the attack surface and critical exposures discovered in this scan",
  "rankings": [
    {
      "findingId": "string ID of finding",
      "rank": 1,
      "priority": "critical | high | medium | low",
      "reasoning": "Why this finding presents this level of risk"
    }
  ],
  "deobfuscationNotes": "Key patterns, bundle structure, or reverse engineering advice for this target"
}`;

  const findingsList = scan.findings
    .map(
      (f, idx) =>
        `[#${idx + 1}] ID: ${f.id} | Category: ${f.category} | Severity: ${f.severity} | Location: ${f.fileLine || "unknown"} | Evidence: ${f.redactedValue}`
    )
    .join("\n");

  const user = `Target: ${scan.targetValue} (Scan ID: ${scan.scanId})
Discovered Findings (${scan.findings.length} total):
${findingsList}

Please rank these findings from most critical to least critical and synthesize a comprehensive triage summary.`;

  return { system, user };
}

export function buildDeobfuscationPrompt(code: string): { system: string; user: string } {
  const system = `You are WraithJS Reverse Engineering Intelligence.
Your task is to deobfuscate, prettify, and explain minified JavaScript client-side code snippets.
Respond with strictly valid JSON matching this exact structure:
{
  "deobfuscated": "Prettified, formatted, and annotated JavaScript code with meaningful variable names where obvious",
  "explanation": "Brief explanation of what this code routine is doing, endpoints called, or secrets accessed"
}`;

  const user = `Deobfuscate this minified JavaScript snippet:
\`\`\`javascript
${code}
\`\`\``;

  return { system, user };
}

export function extractJsonFromText<T>(text: string, fallback: T): T {
  if (!text) return fallback;
  try {
    // 1. Direct JSON parse
    return JSON.parse(text.trim()) as T;
  } catch {
    // 2. Extract from markdown code blocks e.g. ```json ... ```
    const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (jsonMatch && jsonMatch[1]) {
      try {
        return JSON.parse(jsonMatch[1].trim()) as T;
      } catch {
        // continue
      }
    }

    // 3. Extract between first '{' and last '}'
    const startIdx = text.indexOf("{");
    const endIdx = text.lastIndexOf("}");
    if (startIdx !== -1 && endIdx > startIdx) {
      try {
        const sliced = text.slice(startIdx, endIdx + 1);
        return JSON.parse(sliced) as T;
      } catch {
        // continue
      }
    }
  }
  return fallback;
}
