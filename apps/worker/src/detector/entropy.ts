/**
 * Calculates Shannon entropy for a string:
 * H = - SUM(p_i * log2(p_i))
 */
export function calculateShannonEntropy(str: string): number {
  if (!str || str.length === 0) return 0;

  const charCounts: Record<string, number> = {};
  for (let i = 0; i < str.length; i++) {
    const c = str.charAt(i);
    charCounts[c] = (charCounts[c] || 0) + 1;
  }

  let entropy = 0;
  const len = str.length;

  for (const char in charCounts) {
    const count = charCounts[char];
    if (count !== undefined) {
      const p = count / len;
      entropy -= p * Math.log2(p);
    }
  }

  return entropy;
}

export interface EntropyCandidate {
  raw: string;
  entropy: number;
  line: number;
  col: number;
  contextVar?: string;
  confidence: "high" | "medium" | "low";
}

const CONTEXT_VAR_REGEX = /(?:(?:const|let|var|api|app|secret|key|token|auth|bearer|client|password|priv|cred)[a-zA-Z0-9_\-\.]*)\s*[:=]\s*['"`]([A-Za-z0-9+/=_\-]{20,})['"`]/gi;

export function scanHighEntropyStrings(content: string): EntropyCandidate[] {
  const candidates: EntropyCandidate[] = [];
  const lines = content.split("\n");

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx] || "";
    let match: RegExpExecArray | null;

    CONTEXT_VAR_REGEX.lastIndex = 0;
    while ((match = CONTEXT_VAR_REGEX.exec(line)) !== null) {
      const fullMatch = match[0];
      const token = match[1];

      if (token) {
        const entropy = calculateShannonEntropy(token);

        // Base64 threshold > 4.2 or Hex threshold > 3.0 for 24+ length
        if (token.length >= 24 && entropy >= 4.2) {
          candidates.push({
            raw: token,
            entropy,
            line: lineIdx + 1,
            col: match.index + 1,
            contextVar: fullMatch.split(/[:=]/)[0]?.trim(),
            confidence: entropy >= 4.5 ? "high" : "medium",
          });
        }
      }
    }
  }

  return candidates;
}
