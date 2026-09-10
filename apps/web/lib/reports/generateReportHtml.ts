import { getRemediationForCategory } from "@wraithjs/shared";

export interface ReportFinding {
  id: string;
  category: string;
  severity: string;
  confidence: string;
  redactedValue: string;
  fileLine?: string | null;
  rawSnippet?: string | null;
  status: string;
  aiImpact?: string | null;
  aiExploitation?: string | null;
  aiRemediation?: string | null;
  aiRank?: number | null;
}

export interface ReportHost {
  id: string;
  hostname: string;
  ip: string;
  wafFingerprint: string;
  assets?: Array<{ id: string; url: string }>;
}

export interface ReportScan {
  id: string;
  targetValue: string;
  mode: string;
  status: string;
  wafFingerprint: string;
  aiSummary?: string | null;
  createdAt: Date | string;
  startedAt?: Date | string | null;
  finishedAt?: Date | string | null;
  totalSubdomains: number;
  aliveSubdomains: number;
  jsFilesCrawled: number;
  findingsCount: number;
}

export interface ReportData {
  scan: ReportScan;
  hosts: ReportHost[];
  findings: ReportFinding[];
}

export function generateReportHtml(data: ReportData): string {
  const { scan, hosts, findings } = data;

  // Filter out any ignored findings per Phase 3 rules
  const activeFindings = findings.filter((f) => f.status !== "ignored");

  const criticalCount = activeFindings.filter((f) => f.severity.toLowerCase() === "critical").length;
  const highCount = activeFindings.filter((f) => f.severity.toLowerCase() === "high").length;
  const mediumCount = activeFindings.filter((f) => f.severity.toLowerCase() === "medium").length;
  const infoCount = activeFindings.filter(
    (f) => f.severity.toLowerCase() === "info" || f.severity.toLowerCase() === "low"
  ).length;

  let overallRisk = "Clean";
  let overallColor = "#10b981"; // Emerald
  if (criticalCount > 0) {
    overallRisk = "Critical Risk";
    overallColor = "#f43f5e"; // Rose
  } else if (highCount > 0) {
    overallRisk = "High Risk";
    overallColor = "#f97316"; // Orange
  } else if (mediumCount > 0) {
    overallRisk = "Medium Risk";
    overallColor = "#f59e0b"; // Amber
  } else if (infoCount > 0) {
    overallRisk = "Informational";
    overallColor = "#06b6d4"; // Cyan
  }

  // Unique categories for remediation section
  const uniqueCategories = Array.from(new Set(activeFindings.map((f) => f.category)));
  const remediations = uniqueCategories.map((cat) => getRemediationForCategory(cat));

  const scanDate = new Date(scan.createdAt).toUTCString();
  const duration =
    scan.startedAt && scan.finishedAt
      ? `${Math.max(1, Math.round((new Date(scan.finishedAt).getTime() - new Date(scan.startedAt).getTime()) / 1000))}s`
      : "N/A";

  const totalAssets = hosts.reduce((acc, h) => acc + (h.assets?.length || 0), 0) || scan.jsFilesCrawled;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>WraithJS Security Audit Report - ${scan.targetValue}</title>
  <style>
    @page {
      size: A4;
      margin: 14mm 12mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background-color: #0b0f19;
      color: #e2e8f0;
      margin: 0;
      padding: 0;
      font-size: 11pt;
      line-height: 1.5;
    }
    .container {
      max-width: 100%;
      margin: 0 auto;
    }
    .header {
      border-bottom: 2px solid #1e293b;
      padding-bottom: 16px;
      margin-bottom: 24px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }
    .brand {
      font-family: 'Courier New', Courier, monospace;
      font-size: 20pt;
      font-weight: 800;
      color: #06b6d4;
      letter-spacing: -0.5px;
    }
    .brand-sub {
      font-size: 9pt;
      color: #94a3b8;
      text-transform: uppercase;
      letter-spacing: 1px;
    }
    .meta-box {
      text-align: right;
      font-size: 9pt;
      color: #94a3b8;
    }
    .confidential-tag {
      display: inline-block;
      background-color: rgba(244, 63, 94, 0.15);
      border: 1px solid rgba(244, 63, 94, 0.4);
      color: #fb7185;
      font-weight: 700;
      font-size: 8pt;
      padding: 2px 8px;
      border-radius: 4px;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-bottom: 4px;
    }
    .target-bar {
      background-color: #111827;
      border: 1px solid #1e293b;
      border-radius: 8px;
      padding: 16px 20px;
      margin-bottom: 24px;
    }
    .target-title {
      font-size: 9pt;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #94a3b8;
      margin-bottom: 4px;
    }
    .target-url {
      font-family: 'Courier New', Courier, monospace;
      font-size: 14pt;
      font-weight: 700;
      color: #38bdf8;
      word-break: break-all;
    }
    .target-details {
      display: flex;
      gap: 24px;
      margin-top: 12px;
      font-size: 9.5pt;
      color: #cbd5e1;
    }
    .target-detail-item strong {
      color: #94a3b8;
      font-weight: 500;
    }
    /* Executive Summary Cards */
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 12px;
      margin-bottom: 28px;
    }
    .card {
      background-color: #111827;
      border: 1px solid #1e293b;
      border-radius: 6px;
      padding: 12px;
      text-align: center;
    }
    .card-val {
      font-size: 18pt;
      font-weight: 800;
      font-family: 'Courier New', Courier, monospace;
    }
    .card-lbl {
      font-size: 8pt;
      text-transform: uppercase;
      color: #94a3b8;
      margin-top: 2px;
    }
    h2 {
      font-size: 13pt;
      font-weight: 700;
      color: #f1f5f9;
      border-left: 4px solid #06b6d4;
      padding-left: 10px;
      margin: 28px 0 16px 0;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    /* Findings Table */
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 24px;
      font-size: 9pt;
    }
    th {
      background-color: #1e293b;
      color: #cbd5e1;
      text-align: left;
      padding: 8px 10px;
      font-weight: 600;
      text-transform: uppercase;
      font-size: 8pt;
      letter-spacing: 0.5px;
      border-bottom: 1px solid #334155;
    }
    td {
      padding: 10px 10px;
      border-bottom: 1px solid #1e293b;
      vertical-align: top;
    }
    tr:nth-child(even) {
      background-color: rgba(30, 41, 59, 0.3);
    }
    .sev-badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 4px;
      font-weight: 700;
      font-size: 7.5pt;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .sev-critical {
      background-color: rgba(244, 63, 94, 0.2);
      color: #fb7185;
      border: 1px solid rgba(244, 63, 94, 0.4);
    }
    .sev-high {
      background-color: rgba(249, 115, 22, 0.2);
      color: #fb923c;
      border: 1px solid rgba(249, 115, 22, 0.4);
    }
    .sev-medium {
      background-color: rgba(245, 158, 11, 0.2);
      color: #fcd34d;
      border: 1px solid rgba(245, 158, 11, 0.4);
    }
    .sev-info {
      background-color: rgba(6, 182, 212, 0.2);
      color: #67e8f9;
      border: 1px solid rgba(6, 182, 212, 0.4);
    }
    .secret-code {
      font-family: 'Courier New', Courier, monospace;
      font-size: 8.5pt;
      background-color: #030712;
      border: 1px solid #1f2937;
      padding: 2px 6px;
      border-radius: 4px;
      color: #f87171;
      display: inline-block;
      word-break: break-all;
    }
    .snippet-box {
      font-family: 'Courier New', Courier, monospace;
      font-size: 8pt;
      background-color: #030712;
      border: 1px solid #1f2937;
      border-left: 3px solid #06b6d4;
      padding: 6px 10px;
      border-radius: 4px;
      color: #38bdf8;
      margin-top: 6px;
      white-space: pre-wrap;
      word-break: break-all;
    }
    /* Remediation Cards */
    .remediation-card {
      background-color: #111827;
      border: 1px solid #1e293b;
      border-radius: 6px;
      padding: 14px 16px;
      margin-bottom: 14px;
      page-break-inside: avoid;
    }
    .rem-title {
      font-size: 10.5pt;
      font-weight: 700;
      color: #38bdf8;
      margin-bottom: 6px;
    }
    .rem-impact {
      font-size: 9pt;
      color: #cbd5e1;
      margin-bottom: 10px;
    }
    .rem-steps {
      margin: 0;
      padding-left: 18px;
      font-size: 8.5pt;
      color: #94a3b8;
    }
    .rem-steps li {
      margin-bottom: 4px;
    }
    /* Recon List */
    .recon-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      page-break-inside: avoid;
    }
    .recon-box {
      background-color: #111827;
      border: 1px solid #1e293b;
      border-radius: 6px;
      padding: 12px;
      font-size: 8.5pt;
    }
    .footer {
      border-top: 1px solid #1e293b;
      margin-top: 32px;
      padding-top: 12px;
      font-size: 8pt;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
    .avoid-break {
      page-break-inside: avoid;
    }
  </style>
</head>
<body>
  <div class="container">
    <!-- Header -->
    <div class="header">
      <div>
        <div class="brand">WRAITHJS</div>
        <div class="brand-sub">Client-Side Attack Surface & Secret Recon</div>
      </div>
      <div class="meta-box">
        <div class="confidential-tag">Confidential Security Audit</div>
        <div>Report ID: ${scan.id}</div>
        <div>Generated: ${new Date().toUTCString()}</div>
      </div>
    </div>

    <!-- Target Overview Bar -->
    <div class="target-bar">
      <div class="target-title">Audit Target Assessment</div>
      <div class="target-url">${scan.targetValue}</div>
      <div class="target-details">
        <div class="target-detail-item"><strong>Status:</strong> ${scan.status.toUpperCase()}</div>
        <div class="target-detail-item"><strong>Mode:</strong> ${scan.mode.toUpperCase()}</div>
        <div class="target-detail-item"><strong>WAF/CDN:</strong> ${scan.wafFingerprint}</div>
        <div class="target-detail-item"><strong>Duration:</strong> ${duration}</div>
        <div class="target-detail-item"><strong>Date:</strong> ${scanDate}</div>
      </div>
    </div>

    <!-- Executive Summary -->
    <div class="summary-grid">
      <div class="card" style="border-top: 3px solid ${overallColor};">
        <div class="card-val" style="color: ${overallColor};">${overallRisk}</div>
        <div class="card-lbl">Overall Rating</div>
      </div>
      <div class="card" style="border-top: 3px solid #f43f5e;">
        <div class="card-val" style="color: #f43f5e;">${criticalCount}</div>
        <div class="card-lbl">Critical</div>
      </div>
      <div class="card" style="border-top: 3px solid #f97316;">
        <div class="card-val" style="color: #f97316;">${highCount}</div>
        <div class="card-lbl">High</div>
      </div>
      <div class="card" style="border-top: 3px solid #f59e0b;">
        <div class="card-val" style="color: #f59e0b;">${mediumCount}</div>
        <div class="card-lbl">Medium</div>
      </div>
      <div class="card" style="border-top: 3px solid #06b6d4;">
        <div class="card-val" style="color: #06b6d4;">${infoCount}</div>
        <div class="card-lbl">Low / Info</div>
      </div>
    </div>

    <!-- Findings Section -->
    <h2>Client-Side Security Findings (${activeFindings.length})</h2>
    ${
      activeFindings.length === 0
        ? `<div class="card" style="text-align: left; padding: 16px; color: #10b981;">
            ✓ No security findings or exposed secrets discovered during this assessment.
          </div>`
        : `<table>
            <thead>
              <tr>
                <th style="width: 12%;">Severity</th>
                <th style="width: 22%;">Category</th>
                <th style="width: 38%;">Secret / Evidence (Masked per Rule 4)</th>
                <th style="width: 28%;">Source Location</th>
              </tr>
            </thead>
            <tbody>
              ${activeFindings
                .map((f) => {
                  const sevClass =
                    f.severity.toLowerCase() === "critical"
                      ? "sev-critical"
                      : f.severity.toLowerCase() === "high"
                      ? "sev-high"
                      : f.severity.toLowerCase() === "medium"
                      ? "sev-medium"
                      : "sev-info";

                  return `<tr class="avoid-break">
                    <td><span class="sev-badge ${sevClass}">${f.severity}</span></td>
                    <td><strong>${f.category}</strong><br><span style="font-size: 7.5pt; color: #64748b;">Confidence: ${f.confidence}</span></td>
                    <td>
                      <span class="secret-code">${f.redactedValue}</span>
                      ${f.rawSnippet ? `<div class="snippet-box">${escapeHtml(f.rawSnippet)}</div>` : ""}
                    </td>
                    <td><span style="font-family: monospace; font-size: 8pt; color: #94a3b8;">${f.fileLine || "Root Asset"}</span></td>
                  </tr>`;
                })
                .join("")}
            </tbody>
          </table>`
    }

    ${
      activeFindings.some((f) => f.category === "application-map")
        ? `<!-- Application Map (Role-Based Access Inventory - Rule #22) -->
        <h2>Application Map (Role-Based Access Inventory)</h2>
        <div class="remediation-card avoid-break" style="border-left: 4px solid #06b6d4; margin-bottom: 16px;">
          <div class="rem-title" style="color: #38bdf8;">Hard Gate Rule #22 Compliance Notice</div>
          <div class="rem-impact" style="margin-bottom: 0;">
            This section provides a response-diff inventory of discovered endpoints replayed across supplied role credentials for manual authorization review. WraithJS strictly presents inventory data and does not issue automated vulnerability verdicts.
          </div>
        </div>
        <table class="findings-table">
          <thead>
            <tr>
              <th style="width: 15%;">Area</th>
              <th style="width: 35%;">Endpoint Route</th>
              <th style="width: 25%;">Reachable Roles</th>
              <th style="width: 25%;">Blocked Roles</th>
            </tr>
          </thead>
          <tbody>
            ${activeFindings
              .filter((f) => f.category === "application-map")
              .map((f) => {
                let meta: any = {};
                try {
                  meta = JSON.parse(f.rawSnippet || "{}");
                } catch {}
                const area = meta.area || "root";
                const ep = meta.endpoint || f.fileLine || f.redactedValue;
                const reachable = (meta.rolesReachable || []).join(", ") || "None";
                const blocked = (meta.rolesBlocked || []).join(", ") || "None";
                return `<tr class="avoid-break">
                  <td><span class="sev-badge sev-info">${escapeHtml(area)}</span></td>
                  <td><strong style="font-family: monospace; color: #38bdf8;">${escapeHtml(ep)}</strong></td>
                  <td><span style="color: #10b981; font-weight: 600;">${escapeHtml(reachable)}</span></td>
                  <td><span style="color: #94a3b8;">${escapeHtml(blocked)}</span></td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>`
        : ""
    }

    ${
      scan.aiSummary || activeFindings.some((f) => f.aiImpact)
        ? `<!-- AI Security Intelligence & Ghost Triage Section -->
        <h2>AI Security Intelligence &amp; Ghost Triage</h2>
        ${
          scan.aiSummary
            ? `<div class="remediation-card avoid-break" style="border-left: 4px solid #a855f7;">
                <div class="rem-title" style="color: #c084fc;">Ghost AI Executive Triage Summary</div>
                <div class="rem-impact" style="margin-bottom: 0; line-height: 1.5;">${escapeHtml(scan.aiSummary)}</div>
              </div>`
            : ""
        }
        ${activeFindings
          .filter((f) => f.aiImpact)
          .map(
            (f) => `
          <div class="remediation-card avoid-break" style="border-left: 4px solid #06b6d4;">
            <div class="rem-title" style="display: flex; justify-content: space-between;">
              <span>${f.category} [${f.fileLine || "Root Asset"}]</span>
              ${f.aiRank ? `<span style="color: #c084fc; font-size: 8.5pt;">Rank #${f.aiRank}</span>` : ""}
            </div>
            <div class="rem-impact" style="margin-bottom: 6px;"><strong>Plain-Language Impact:</strong> ${escapeHtml(f.aiImpact || "")}</div>
            ${f.aiExploitation ? `<div class="rem-impact" style="margin-bottom: 6px;"><strong>Plausible Exploitation Path:</strong> ${escapeHtml(f.aiExploitation)}</div>` : ""}
            ${f.aiRemediation ? `<div class="rem-impact" style="margin-bottom: 0;"><strong>Remediation Steps:</strong><br><span style="white-space: pre-wrap;">${escapeHtml(f.aiRemediation)}</span></div>` : ""}
          </div>`
          )
          .join("")}`
        : ""
    }

    <!-- Remediation Guidance Section -->
    <h2>Remediation Roadmap</h2>
    ${
      remediations.length === 0
        ? `<div class="remediation-card">
            <div class="rem-title">Clean State Baseline</div>
            <div class="rem-impact">No action items required. Continue automated scanning in CI/CD pipeline.</div>
          </div>`
        : remediations
            .map(
              (rem) => `
          <div class="remediation-card avoid-break">
            <div class="rem-title">${rem.title} [${rem.category}]</div>
            <div class="rem-impact"><strong>Security Impact:</strong> ${rem.impact}</div>
            <ol class="rem-steps">
              ${rem.steps.map((step) => `<li>${step}</li>`).join("")}
            </ol>
          </div>`
            )
            .join("")
    }

    <!-- Attack Surface Recon Summary -->
    <h2>Attack Surface & Asset Reconnaissance</h2>
    <div class="recon-grid avoid-break">
      <div class="recon-box">
        <div style="font-weight: 700; color: #38bdf8; margin-bottom: 6px;">Target Infrastructure</div>
        <div><strong>Total Subdomains:</strong> ${scan.totalSubdomains}</div>
        <div><strong>Alive Hosts:</strong> ${scan.aliveSubdomains}</div>
        <div><strong>WAF/CDN Signature:</strong> ${scan.wafFingerprint}</div>
        <div><strong>Crawled JS Bundles:</strong> ${totalAssets}</div>
      </div>
      <div class="recon-box">
        <div style="font-weight: 700; color: #38bdf8; margin-bottom: 6px;">Live Hosts (${hosts.length})</div>
        <ul style="margin: 0; padding-left: 16px; font-family: monospace; font-size: 8pt; color: #cbd5e1;">
          ${hosts.slice(0, 8).map((h) => `<li>${h.hostname} (${h.ip}) - WAF: ${h.wafFingerprint}</li>`).join("")}
          ${hosts.length > 8 ? `<li>...and ${hosts.length - 8} more host(s)</li>` : ""}
        </ul>
      </div>
    </div>

    <!-- Confidential Footer -->
    <div class="footer">
      <div>WraithJS Security Scanner v2.0.0 &bull; Single-User Edition</div>
      <div>Strictly Confidential &bull; Hard Gate Rule #4 Redaction Compliant</div>
    </div>
  </div>
</body>
</html>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
