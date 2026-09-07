import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/internal/webhooks/[id] — Update webhook name, url, events, or active state.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { name, url, events, isActive } = body;

    const data: any = {};
    if (typeof name === "string") data.name = name.trim();
    if (typeof url === "string") {
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          return NextResponse.json({ success: false, error: "Invalid URL protocol" }, { status: 400 });
        }
        data.url = url.trim();
      } catch {
        return NextResponse.json({ success: false, error: "Invalid URL" }, { status: 400 });
      }
    }
    if (typeof events === "string") data.events = events.trim();
    if (typeof isActive === "boolean") data.isActive = isActive;

    const updated = await prisma.webhook.update({
      where: { id },
      data,
      select: {
        id: true,
        name: true,
        url: true,
        events: true,
        isActive: true,
        lastDeliveryStatus: true,
        lastDeliveredAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (err: any) {
    console.error("[WebhooksAPI] Error updating webhook:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/internal/webhooks/[id] — Delete a webhook subscription.
 */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    await prisma.webhook.delete({
      where: { id },
    });

    return NextResponse.json({
      success: true,
      message: "Webhook deleted successfully",
    });
  } catch (err: any) {
    console.error("[WebhooksAPI] Error deleting webhook:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
