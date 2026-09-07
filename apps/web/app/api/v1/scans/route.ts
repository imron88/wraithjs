import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { authenticateApiKey, apiResponse } from "@/lib/apiKeyAuth";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/scans — Create a new scan via API key auth.
 */
export async function POST(request: Request) {
  const auth = await authenticateApiKey(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await request.json();
    const target = (body.target || "").trim();
    const mode = body.mode || "domain";
    const ports = body.ports;

    if (!target) {
      return apiResponse(
        { success: false, error: "Target hostname or URL is required" },
        auth.headers,
        400
      );
    }

    const validModes = ["domain", "deep", "smart"];
    const scanMode = validModes.includes(mode) ? mode : "domain";

    // Create or find Target
    let targetRecord = await prisma.target.findFirst({
      where: { value: target },
    });

    if (!targetRecord) {
      targetRecord = await prisma.target.create({
        data: {
          value: target,
          kind: "domain",
          ports: typeof ports === "string" ? ports.trim() : null,
        },
      });
    }

    // Create Scan
    const scan = await prisma.scan.create({
      data: {
        targetId: targetRecord.id,
        mode: scanMode,
        status: "queued",
      },
    });

    // Create ScanEvent
    await prisma.scanEvent.create({
      data: {
        scanId: scan.id,
        message: `API scan queued for target: ${target} (${scanMode} mode) via key "${auth.apiKeyName}"`,
        level: "info",
        step: "init",
      },
    });

    // Create Job for worker
    await prisma.job.create({
      data: {
        type: "scan",
        payload: JSON.stringify({ scanId: scan.id }),
        status: "pending",
        scanId: scan.id,
      },
    });

    return apiResponse(
      {
        success: true,
        data: {
          scanId: scan.id,
          targetId: targetRecord.id,
          target: targetRecord.value,
          mode: scanMode,
          status: "queued",
          createdAt: scan.createdAt,
        },
      },
      auth.headers,
      201
    );
  } catch (err) {
    console.error("[API v1/scans] POST error:", err);
    return apiResponse(
      { success: false, error: "Internal server error" },
      auth.headers,
      500
    );
  }
}

/**
 * GET /api/v1/scans — List scans with pagination.
 */
export async function GET(request: Request) {
  const auth = await authenticateApiKey(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(1, parseInt(searchParams.get("limit") || "20", 10)), 100);
    const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10));
    const status = searchParams.get("status");

    const where: Record<string, unknown> = {};
    if (status && ["queued", "running", "completed", "failed"].includes(status)) {
      where.status = status;
    }

    const [total, scans] = await Promise.all([
      prisma.scan.count({ where }),
      prisma.scan.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          mode: true,
          status: true,
          startedAt: true,
          finishedAt: true,
          findingsCount: true,
          totalSubdomains: true,
          aliveSubdomains: true,
          jsFilesCrawled: true,
          wafFingerprint: true,
          createdAt: true,
          target: {
            select: { id: true, value: true, kind: true },
          },
        },
      }),
    ]);

    return apiResponse(
      {
        success: true,
        data: scans,
        pagination: { total, limit, offset, hasMore: offset + limit < total },
      },
      auth.headers
    );
  } catch (err) {
    console.error("[API v1/scans] GET error:", err);
    return apiResponse(
      { success: false, error: "Internal server error" },
      auth.headers,
      500
    );
  }
}
