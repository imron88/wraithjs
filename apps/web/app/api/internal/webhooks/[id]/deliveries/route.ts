import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/internal/webhooks/[id]/deliveries — List delivery logs for a webhook.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const webhook = await prisma.webhook.findUnique({
      where: { id },
      select: { id: true, name: true, url: true },
    });

    if (!webhook) {
      return NextResponse.json(
        { success: false, error: "Webhook not found" },
        { status: 404 }
      );
    }

    const deliveries = await prisma.webhookDelivery.findMany({
      where: { webhookId: id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        event: true,
        statusCode: true,
        durationMs: true,
        success: true,
        attempts: true,
        error: true,
        requestPayload: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        webhook,
        deliveries,
      },
    });
  } catch (err: any) {
    console.error("[WebhooksAPI] Error fetching webhook deliveries:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
