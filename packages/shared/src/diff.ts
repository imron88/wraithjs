/**
 * Diff calculation and fingerprinting utilities for WraithJS scans.
 * Compares findings between consecutive scans on the same target to identify:
 * - New findings (+N)
 * - Resolved findings (-M)
 * - Unchanged findings (K)
 */

export interface FindingDiffItem {
  id?: string;
  category: string;
  severity: string;
  confidence?: string | null;
  location?: string | null;
  fileLine?: string | null;
  redactedValue: string;
  ruleId?: string | null;
  rawSnippet?: string | null;
  status?: string;
  createdAt?: string | Date;
  target?: {
    id: string;
    value: string;
  } | null;
}

export interface ScanDiffSummary {
  newCount: number;
  resolvedCount: number;
  unchangedCount: number;
  totalCurrent: number;
  totalPrevious: number;
}

export interface ScanDiffResult<T extends FindingDiffItem = FindingDiffItem> {
  delta: ScanDiffSummary;
  newFindings: T[];
  resolvedFindings: T[];
  unchangedFindings: T[];
}

/**
 * Computes a stable deduplication fingerprint for finding identity.
 * Combines category, location/fileLine, and redacted value.
 */
export function computeFindingFingerprint(finding: {
  category: string;
  fileLine?: string | null;
  location?: string | null;
  redactedValue: string;
}): string {
  const loc = (finding.fileLine || finding.location || "").trim().toLowerCase();
  const cat = (finding.category || "").trim().toLowerCase();
  const val = (finding.redactedValue || "").trim();
  return `${cat}::${loc}::${val}`;
}

/**
 * Compares current scan findings with previous scan findings.
 * Accurately partitions findings into new, resolved, and unchanged sets.
 */
export function computeScanDiff<T extends FindingDiffItem>(
  currentFindings: T[],
  previousFindings: T[] = []
): ScanDiffResult<T> {
  const prevMap = new Map<string, T>();
  for (const prev of previousFindings) {
    prevMap.set(computeFindingFingerprint(prev), prev);
  }

  const currMap = new Map<string, T>();
  const newFindings: T[] = [];
  const unchangedFindings: T[] = [];

  for (const curr of currentFindings) {
    const fp = computeFindingFingerprint(curr);
    currMap.set(fp, curr);
    if (prevMap.has(fp)) {
      unchangedFindings.push(curr);
    } else {
      newFindings.push(curr);
    }
  }

  const resolvedFindings: T[] = [];
  for (const prev of previousFindings) {
    const fp = computeFindingFingerprint(prev);
    if (!currMap.has(fp)) {
      resolvedFindings.push(prev);
    }
  }

  return {
    delta: {
      newCount: newFindings.length,
      resolvedCount: resolvedFindings.length,
      unchangedCount: unchangedFindings.length,
      totalCurrent: currentFindings.length,
      totalPrevious: previousFindings.length,
    },
    newFindings,
    resolvedFindings,
    unchangedFindings,
  };
}
