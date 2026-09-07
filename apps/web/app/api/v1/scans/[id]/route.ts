import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { authenticateApiKey, apiResponse } from "@/lib/apiKeyAuth";
import { redactSecret } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/scans/[id] — Get scan details including findings.
 */
export async function GET(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateApiKey(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const { id: scanId } = await props.params;

    const scan = await prisma.scan.findUnique({
      where: { id: scanId },
      include: {
        target: {
          select: { id: true, value: true, kind: true },
        },
        hosts: {
          select: {
            id: true,
            hostname: true,
            alive: true,
            ip: true,
            wafFingerprint: true,
          },
        },
        findings: {
          where: { status: "active" },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            category: true,
            severity: true,
            confidence: true,
            redactedValue: true,
            fileLine: true,
            status: true,
            aiImpact: true,
            aiRemediation: true,
            aiRank: true,
            createdAt: true,
          },
        },
      },
    });

    if (!scan) {
      return apiResponse(
        { success: false, error: "Scan not found" },
        auth.headers,
        404
      );
    }

    // Redact finding values in API response (Rule #4)
    const redactedFindings = scan.findings.map((f) => ({
      ...f,
      redactedValue: redactSecret(f.redactedValue),
    }));

    return apiResponse(
      {
        success: true,
        data: {
          id: scan.id,
          mode: scan.mode,
          status: scan.status,
          startedAt: scan.startedAt,
          finishedAt: scan.finishedAt,
          findingsCount: scan.findingsCount,
          totalSubdomains: scan.totalSubdomains,
          aliveSubdomains: scan.aliveSubdomains,
          jsFilesCrawled: scan.jsFilesCrawled,
          wafFingerprint: scan.wafFingerprint,
          aiSummary: scan.aiSummary,
          createdAt: scan.createdAt,
          target: scan.target,
          hosts: scan.hosts,
          findings: redactedFindings,
        },
      },
      auth.headers
    );
  } catch (err) {
    console.error("[API v1/scans/[id]] GET error:", err);
    return apiResponse(
      { success: false, error: "Internal server error" },
      auth.headers,
      500
    );
  }
}
