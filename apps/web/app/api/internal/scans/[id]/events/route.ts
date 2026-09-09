import { NextRequest } from "next/server";
import { prisma } from "@wraithjs/db";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const { id: scanId } = await props.params;

  const initialScan = await prisma.scan.findUnique({
    where: { id: scanId },
  });

  if (!initialScan) {
    return new Response(JSON.stringify({ error: "Scan not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  let isClosed = false;
  let pollInterval: NodeJS.Timeout | null = null;
  const seenEventIds = new Set<string>();

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (event: string, data: unknown, id?: string) => {
        if (isClosed) return;
        try {
          let chunk = "";
          if (id) {
            chunk += `id: ${id}\n`;
          }
          chunk += `event: ${event}\n`;
          chunk += `data: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // Controller might already be closed
        }
      };

      const cleanup = () => {
        if (isClosed) return;
        isClosed = true;
        if (pollInterval) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
        try {
          controller.close();
        } catch {
          // ignore
        }
      };

      request.signal.addEventListener("abort", () => {
        cleanup();
      });

      // Send initial connected handshake
      sendEvent("connected", {
        scanId,
        timestamp: new Date().toISOString(),
      });

      const poll = async () => {
        if (isClosed) return;

        try {
          // 1. Fetch new scan events
          const events = await prisma.scanEvent.findMany({
            where: { scanId },
            orderBy: { ts: "asc" },
          });

          for (const ev of events) {
            if (!seenEventIds.has(ev.id)) {
              seenEventIds.add(ev.id);
              sendEvent("scan_event", ev, ev.id);
            }
          }

          // 2. Fetch current scan status and live metrics
          const [currentScan, liveAssetCount, liveFindingCount, liveHostCount] = await Promise.all([
            prisma.scan.findUnique({
              where: { id: scanId },
              select: {
                id: true,
                status: true,
                mode: true,
                wafFingerprint: true,
                totalSubdomains: true,
                aliveSubdomains: true,
                jsFilesCrawled: true,
                findingsCount: true,
                startedAt: true,
                finishedAt: true,
                error: true,
              },
            }),
            prisma.asset.count({ where: { host: { scanId } } }).catch(() => 0),
            prisma.finding.count({ where: { scanId } }).catch(() => 0),
            prisma.host.count({ where: { scanId, alive: true } }).catch(() => 0),
          ]);

          if (currentScan) {
            sendEvent("scan_status", {
              ...currentScan,
              aliveSubdomains: Math.max(currentScan.aliveSubdomains, liveHostCount),
              jsFilesCrawled: Math.max(currentScan.jsFilesCrawled, liveAssetCount),
              findingsCount: Math.max(currentScan.findingsCount, liveFindingCount),
            });

            // Check for terminal state
            if (["completed", "failed", "cancelled"].includes(currentScan.status)) {
              sendEvent("terminal", {
                status: currentScan.status,
                finishedAt: currentScan.finishedAt,
              });
              cleanup();
            }
          }
        } catch (err) {
          console.error(`[SSE][Scan ${scanId}] Error in event poll loop:`, err);
        }
      };

      // Poll immediately
      await poll();

      // If not yet terminal, set interval
      if (!isClosed) {
        pollInterval = setInterval(poll, 500);
      }
    },
    cancel() {
      isClosed = true;
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
