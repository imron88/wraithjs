import { NextResponse } from "next/server";
import { authenticateApiKey, apiResponse } from "@/lib/apiKeyAuth";
import {
  checkDependencyConfusion,
  checkDependencyConfusionBatch,
} from "@wraithjs/shared";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/depcheck — Check packages for Dependency Confusion risk.
 *
 * Body: { packageName: "my-internal-pkg" }
 *   or: { packages: ["pkg-a", "pkg-b", ...] }
 */
export async function POST(request: Request) {
  const auth = await authenticateApiKey(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await request.json();

    // Single package check
    if (body.packageName && typeof body.packageName === "string") {
      const result = await checkDependencyConfusion(body.packageName);
      return apiResponse(
        { success: true, data: result },
        auth.headers
      );
    }

    // Batch check
    if (Array.isArray(body.packages)) {
      const names: string[] = body.packages.filter(
        (p: unknown) => typeof p === "string" && p.trim().length > 0
      );

      if (names.length === 0) {
        return apiResponse(
          { success: false, error: "At least one package name is required" },
          auth.headers,
          400
        );
      }

      if (names.length > 50) {
        return apiResponse(
          { success: false, error: "Maximum 50 packages per batch check" },
          auth.headers,
          400
        );
      }

      const results = await checkDependencyConfusionBatch(names);
      const vulnerable = results.filter((r) => r.isVulnerable);

      return apiResponse(
        {
          success: true,
          data: {
            total: results.length,
            vulnerable: vulnerable.length,
            results,
          },
        },
        auth.headers
      );
    }

    return apiResponse(
      { success: false, error: "Provide 'packageName' (string) or 'packages' (array)" },
      auth.headers,
      400
    );
  } catch (err) {
    console.error("[API v1/depcheck] POST error:", err);
    return apiResponse(
      { success: false, error: "Internal server error" },
      auth.headers,
      500
    );
  }
}
