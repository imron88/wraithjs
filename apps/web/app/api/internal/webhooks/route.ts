import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { generateWebhookSecret, encryptData } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

/**
 * GET /api/internal/webhooks — List all webhook subscriptions.
 * Strictly omits encryptedSecret per Hard Gate Rule #7.
 */
export async function GET() {
  try {
    const webhooks = await prisma.webhook.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        url: true,
        events: true,
        isActive: true,
        lastDeliveryStatus: true,
        lastDeliveredAt: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { deliveries: true },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data: webhooks.map((w) => ({
        ...w,
        deliveryCount: w._count.deliveries,
        _count: undefined,
      })),
    });
  } catch (err: any) {
    console.error("[WebhooksAPI] Error listing webhooks:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/internal/webhooks — Create a new webhook subscription.
 * Returns the plaintext signing secret ONCE (Rule #7); secret is stored encrypted.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { name, url, events } = body;

    if (!url || typeof url !== "string") {
      return NextResponse.json(
        { success: false, error: "Endpoint URL is required" },
        { status: 400 }
      );
    }

    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("Invalid protocol");
      }
    } catch {
      return NextResponse.json(
        { success: false, error: "Valid HTTP or HTTPS URL required" },
        { status: 400 }
      );
    }

    // Generate 32-byte (64 hex characters) cryptographic secret
    const rawSecret = generateWebhookSecret();
    const encryptedSecret = encryptData(rawSecret);

    const validEvents = events && typeof events === "string"
      ? events.trim()
      : "scan.completed,scan.failed";

    const webhook = await prisma.webhook.create({
      data: {
        name: (name && typeof name === "string" ? name.trim() : "Webhook Subscription"),
        url: url.trim(),
        encryptedSecret,
        events: validEvents,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        url: true,
        events: true,
        isActive: true,
        createdAt: true,
      },
    });

    // Rule #7: Return rawSecret ONCE at creation.
    return NextResponse.json(
      {
        success: true,
        data: webhook,
        secret: rawSecret, // Plaintext shown once
        message: "Webhook created successfully. Save the signing secret now; it will never be displayed again.",
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[WebhooksAPI] Error creating webhook:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
