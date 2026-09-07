import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10), 100);
    const status = searchParams.get("status");

    const whereClause: Record<string, unknown> = {};
    if (status) {
      whereClause.status = status;
    }

    const scans = await prisma.scan.findMany({
      where: whereClause,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        target: true,
      },
    });

    return NextResponse.json({ success: true, scans });
  } catch (err) {
    console.error("[API internal/scans] GET error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { target, mode = "domain", ports, ipv6Enabled = false } = body;

    if (!target || typeof target !== "string" || target.trim().length === 0) {
      return NextResponse.json(
        { error: "Target hostname or URL is required" },
        { status: 400 }
      );
    }

    const cleanTarget = target.trim();
    const validModes = ["domain", "deep", "smart"];
    const scanMode = validModes.includes(mode) ? mode : "domain";

    // Create or find Target
    let targetRecord = await prisma.target.findFirst({
      where: { value: cleanTarget },
    });

    if (!targetRecord) {
      targetRecord = await prisma.target.create({
        data: {
          value: cleanTarget,
          kind: "domain",
          ports: typeof ports === "string" ? ports.trim() : null,
          ipv6Enabled: Boolean(ipv6Enabled),
        },
      });
    } else if (ports || typeof ipv6Enabled === "boolean") {
      // Update target preferences if provided
      targetRecord = await prisma.target.update({
        where: { id: targetRecord.id },
        data: {
          ports: typeof ports === "string" ? ports.trim() : targetRecord.ports,
          ipv6Enabled: Boolean(ipv6Enabled),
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

    // Create initial ScanEvent
    await prisma.scanEvent.create({
      data: {
        scanId: scan.id,
        message: `Scan queued for target: ${cleanTarget} (${scanMode} mode)`,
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

    return NextResponse.json(
      {
        success: true,
        scanId: scan.id,
        scan,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[API internal/scans] POST error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
