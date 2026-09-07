import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id: scanId } = await props.params;

    const scan = await prisma.scan.findUnique({
      where: { id: scanId },
      include: {
        target: true,
        hosts: true,
        findings: {
          orderBy: { createdAt: "desc" },
          take: 100,
        },
        events: {
          orderBy: { ts: "asc" },
        },
      },
    });

    if (!scan) {
      return NextResponse.json({ error: "Scan not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, scan });
  } catch (err) {
    console.error("[API internal/scans/[id]] GET error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
