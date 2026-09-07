import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";

export const dynamic = "force-dynamic";

/**
 * DELETE /api/internal/api-keys/[id] — Revoke (soft-delete) an API key.
 */
export async function DELETE(
  _request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;

    const apiKey = await prisma.apiKey.findUnique({ where: { id } });

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "API key not found" },
        { status: 404 }
      );
    }

    if (apiKey.revokedAt) {
      return NextResponse.json(
        { success: false, error: "API key is already revoked" },
        { status: 400 }
      );
    }

    await prisma.apiKey.update({
      where: { id },
      data: { revokedAt: new Date() },
    });

    return NextResponse.json({ success: true, message: "API key revoked" });
  } catch (err) {
    console.error("[API api-keys/[id]] DELETE error:", err);
    return NextResponse.json({ error: "Failed to revoke API key" }, { status: 500 });
  }
}
