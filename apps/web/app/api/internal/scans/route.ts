import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { encryptData } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(1, parseInt(searchParams.get("limit") || "50", 10)), 100);
    const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10));

    const [total, scans] = await Promise.all([
      prisma.scan.count(),
      prisma.scan.findMany({
        take: limit,
        skip: offset,
        orderBy: { createdAt: "desc" },
        include: {
          target: {
            select: { id: true, value: true, kind: true },
          },
        },
      }),
    ]);

    return NextResponse.json({
      scans,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + limit < total,
      },
    });
  } catch (err) {
    console.error("[API internal/scans] GET error:", err);
    return NextResponse.json({ error: "Failed to fetch scans" }, { status: 500 });
  }
}

function extractEncryptedRoleCredentials(body: any): any[] | undefined {
  if (Array.isArray(body.encryptedRoleCredentials)) {
    return body.encryptedRoleCredentials;
  }
  if (Array.isArray(body.roleCredentials) && body.roleCredentials.length > 0) {
    const encKey = process.env.APP_ENCRYPTION_KEY || "wraithjs_local_dev_encryption_key_32_bytes_long_ok";
    return body.roleCredentials.map((c: any) => ({
      roleName: String(c.roleName || "user"),
      headerName: String(c.headerName || "Authorization"),
      encryptedHeaderValue: encryptData(String(c.headerValue || ""), encKey),
    }));
  }
  return undefined;
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";

    let targetKind = "domain";
    let target = "";
    let targets: string[] = [];
    let mode = "domain";
    let ports: string | undefined;
    let ipv6Enabled = false;
    let fileContent = "";
    let fileName = "";
    let metadataStr: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file") as File | null;
      mode = (formData.get("mode") as string) || "domain";

      if (!file) {
        return NextResponse.json({ error: "No file uploaded in form data" }, { status: 400 });
      }

      fileName = file.name || "uploaded.js";
      target = fileName;
      targetKind = "file";
      fileContent = await file.text();
      metadataStr = JSON.stringify({ filename: fileName, content: fileContent });
    } else {
      const body = await request.json();
      targetKind = body.targetKind || "domain";
      mode = body.mode || "domain";
      ports = body.ports;
      ipv6Enabled = Boolean(body.ipv6Enabled);

      if (targetKind === "file") {
        fileName = body.filename || body.target || "uploaded.js";
        target = fileName;
        fileContent = body.content || "";
        if (!fileContent && body.target) {
          fileContent = body.target;
        }
        metadataStr = JSON.stringify({
          filename: fileName,
          content: fileContent,
          sourceMap: body.sourceMap,
        });
      } else if (targetKind === "url-list") {
        const rawUrls: string[] = Array.isArray(body.urls)
          ? body.urls
          : typeof body.target === "string"
          ? body.target.split(/[\r\n,]+/).map((u: string) => u.trim()).filter(Boolean)
          : [];

        if (rawUrls.length === 0) {
          return NextResponse.json({ error: "At least one valid URL is required" }, { status: 400 });
        }
        target = rawUrls[0] + (rawUrls.length > 1 ? ` (+${rawUrls.length - 1} more)` : "");
        metadataStr = JSON.stringify({ urls: rawUrls });
      } else if (targetKind === "subdomain-list") {
        const rawList: string[] = Array.isArray(body.subdomains)
          ? body.subdomains
          : typeof body.content === "string"
          ? body.content.split(/[\r\n,]+/).map((s: string) => s.trim()).filter(Boolean)
          : typeof body.target === "string"
          ? body.target.split(/[\r\n,]+/).map((s: string) => s.trim()).filter(Boolean)
          : [];

        if (rawList.length === 0) {
          return NextResponse.json({ error: "At least one subdomain is required" }, { status: 400 });
        }

        const rootDomain = (body.rootDomain || body.domain || rawList[0]).trim();
        target = rootDomain;
        metadataStr = JSON.stringify({
          subdomains: rawList,
          rootDomain,
          mockCnames: body.mockCnames,
          takeoverProbeUrl: body.takeoverProbeUrl,
          axfrNameservers: body.axfrNameservers,
          axfrPort: body.axfrPort,
        });
      } else if (targetKind === "bulk" || Array.isArray(body.targets)) {
        targetKind = "bulk";
        const rawList: string[] = Array.isArray(body.targets)
          ? body.targets
          : typeof body.target === "string"
          ? body.target.split(/[\r\n,]+/).map((t: string) => t.trim()).filter(Boolean)
          : [];

        // Cap bulk targets at 50
        targets = rawList.slice(0, 50);
        if (targets.length === 0) {
          return NextResponse.json({ error: "At least one target is required for bulk scanning" }, { status: 400 });
        }
      } else {
        target = (body.target || "").trim();
        if (!target) {
          return NextResponse.json({ error: "Target hostname or URL is required" }, { status: 400 });
        }
        const encryptedRoleCredentials = extractEncryptedRoleCredentials(body);
        const metaObj: Record<string, any> = {};
        if (body.mockCnames) metaObj.mockCnames = body.mockCnames;
        if (body.takeoverProbeUrl) metaObj.takeoverProbeUrl = body.takeoverProbeUrl;
        if (body.axfrNameservers) metaObj.axfrNameservers = body.axfrNameservers;
        if (body.axfrPort) metaObj.axfrPort = body.axfrPort;
        if (encryptedRoleCredentials) metaObj.encryptedRoleCredentials = encryptedRoleCredentials;
        if (body.appMapBaseUrl) metaObj.appMapBaseUrl = body.appMapBaseUrl;
        if (body.testEndpoints) metaObj.testEndpoints = body.testEndpoints;
        if (body.saveForMonitoring) metaObj.saveForMonitoring = true;

        if (Object.keys(metaObj).length > 0) {
          metadataStr = JSON.stringify(metaObj);
        }
      }
    }

    const validModes = ["domain", "deep", "smart"];
    const scanMode = validModes.includes(mode) ? mode : "domain";

    // =========================================================================
    // BULK SUBMISSION: Queue a scan per target in the list
    // =========================================================================
    if (targetKind === "bulk") {
      const createdScans = [];

      for (const t of targets) {
        const cleanT = t.trim();
        if (!cleanT) continue;

        let targetRecord = await prisma.target.findFirst({
          where: { value: cleanT },
        });

        if (!targetRecord) {
          targetRecord = await prisma.target.create({
            data: {
              value: cleanT,
              kind: "domain",
              ports: typeof ports === "string" ? ports.trim() : null,
              ipv6Enabled,
            },
          });
        }

        const scan = await prisma.scan.create({
          data: {
            targetId: targetRecord.id,
            mode: scanMode,
            status: "queued",
          },
        });

        await prisma.scanEvent.create({
          data: {
            scanId: scan.id,
            message: `Bulk scan queued for ${cleanT} (${scanMode} mode)`,
            level: "info",
            step: "init",
          },
        });

        await prisma.job.create({
          data: {
            type: "scan",
            payload: JSON.stringify({ scanId: scan.id }),
            status: "pending",
            scanId: scan.id,
          },
        });

        createdScans.push({
          scanId: scan.id,
          targetId: targetRecord.id,
          targetValue: cleanT,
        });
      }

      return NextResponse.json(
        {
          success: true,
          bulk: true,
          count: createdScans.length,
          scans: createdScans,
          scanId: createdScans[0]?.scanId,
        },
        { status: 201 }
      );
    }

    // =========================================================================
    // SINGLE / FILE / URL-LIST SUBMISSION
    // =========================================================================
    const cleanTarget = target.trim();

    // Create or find Target
    let targetRecord = await prisma.target.findFirst({
      where: { value: cleanTarget },
    });

    if (!targetRecord) {
      targetRecord = await prisma.target.create({
        data: {
          value: cleanTarget,
          kind: targetKind,
          ports: typeof ports === "string" ? ports.trim() : null,
          ipv6Enabled,
          metadata: metadataStr,
        },
      });
    } else {
      targetRecord = await prisma.target.update({
        where: { id: targetRecord.id },
        data: {
          kind: targetKind,
          ports: typeof ports === "string" ? ports.trim() : targetRecord.ports,
          ipv6Enabled: ipv6Enabled || targetRecord.ipv6Enabled,
          metadata: metadataStr || targetRecord.metadata,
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
        targetId: targetRecord.id,
        scan,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[API internal/scans] POST error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
