import fs from "node:fs";
import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { chromium } from "playwright";
import { generateReportHtml } from "@/lib/reports/generateReportHtml";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  props: { params: Promise<{ scanId: string }> }
) {
  try {
    const { scanId } = await props.params;

    const scan = await prisma.scan.findUnique({
      where: { id: scanId },
      include: {
        target: true,
        hosts: {
          include: {
            assets: true,
          },
        },
        findings: {
          orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
        },
      },
    });

    if (!scan) {
      return NextResponse.json({ error: "Scan not found" }, { status: 404 });
    }

    // Filter out ignored findings per Phase 3 rules
    const activeFindings = scan.findings.filter((f) => f.status !== "ignored");

    // Build report data
    const reportData = {
      scan: {
        id: scan.id,
        targetValue: scan.target?.value || "Unknown Target",
        mode: scan.mode,
        status: scan.status,
        wafFingerprint: scan.wafFingerprint || "None Detected",
        createdAt: scan.createdAt,
        startedAt: scan.startedAt,
        finishedAt: scan.finishedAt,
        totalSubdomains: scan.totalSubdomains,
        aliveSubdomains: scan.aliveSubdomains,
        jsFilesCrawled: scan.jsFilesCrawled,
        findingsCount: activeFindings.length,
        aiSummary: scan.aiSummary,
      },
      hosts: scan.hosts.map((h) => ({
        id: h.id,
        hostname: h.hostname,
        ip: h.ip || "127.0.0.1",
        wafFingerprint: h.wafFingerprint || "None Detected",
        assets: h.assets.map((a) => ({ id: a.id, url: a.url })),
      })),
      findings: activeFindings.map((f) => ({
        id: f.id,
        category: f.category,
        severity: f.severity,
        confidence: f.confidence,
        fileLine: f.fileLine,
        redactedValue: f.redactedValue,
        rawSnippet: f.rawSnippet,
        status: f.status,
        aiImpact: f.aiImpact,
        aiExploitation: f.aiExploitation,
        aiRemediation: f.aiRemediation,
        aiRank: f.aiRank,
      })),
    };

    const htmlContent = generateReportHtml(reportData);

    // Launch Playwright Chromium to generate PDF
    let browser = null;
    try {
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

      const page = await browser.newPage();
      await page.setContent(htmlContent, { waitUntil: "networkidle" });

      const pdfBuffer = await page.pdf({
        format: "A4",
        printBackground: true,
        margin: {
          top: "14mm",
          bottom: "14mm",
          left: "12mm",
          right: "12mm",
        },
      });

      await browser.close();

      const safeTargetName = (scan.target?.value || "target")
        .replace(/[^a-zA-Z0-9.\-_]/g, "_")
        .slice(0, 30);
      const filename = `wraithjs-security-report-${safeTargetName}-${scan.id.slice(-6)}.pdf`;

      return new Response(new Uint8Array(pdfBuffer), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-cache, no-store, must-revalidate",
        },
      });
    } catch (browserErr: any) {
      if (browser) await browser.close().catch(() => {});
      console.error("[Report PDF API] Playwright PDF generation failed:", browserErr);
      return NextResponse.json(
        { error: `PDF generation failed: ${browserErr?.message || "Browser error"}` },
        { status: 500 }
      );
    }
  } catch (err: any) {
    console.error("[Report PDF API] Unexpected error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
