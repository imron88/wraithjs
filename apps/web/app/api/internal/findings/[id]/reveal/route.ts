import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { decryptData } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id: findingId } = await props.params;

    const finding = await prisma.finding.findUnique({
      where: { id: findingId },
    });

    if (!finding) {
      return NextResponse.json({ error: "Finding not found" }, { status: 404 });
    }

    let revealed = finding.redactedValue;

    if (finding.encryptedValue) {
      try {
        const encKey = process.env.APP_ENCRYPTION_KEY || "wraithjs_local_dev_encryption_key_32_bytes_long_ok";
        revealed = decryptData(finding.encryptedValue, encKey);
      } catch (err) {
        console.error(`[Reveal API] Decryption failed for finding ${findingId}:`, err);
        return NextResponse.json(
          { error: "Failed to decrypt secret value" },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      id: finding.id,
      revealed,
    });
  } catch (err) {
    console.error("[API internal/findings/[id]/reveal] POST error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
