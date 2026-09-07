import React from "react";
import Link from "next/link";
import { prisma } from "@wraithjs/db";
import { Radio, Plus, Globe, ArrowRight, ExternalLink } from "lucide-react";
import { StatusPill } from "@/components/ui/StatusPill";

export const dynamic = "force-dynamic";

export default async function ScansPage() {
  const scans = await prisma.scan.findMany({
    take: 50,
    orderBy: { createdAt: "desc" },
    include: {
      target: true,
    },
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex items-center justify-between border-b border-surface-border pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
            <Radio className="w-5 h-5 text-accent" />
            Scan Management
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Track real-time progress, review findings, and manage scan operations.
          </p>
        </div>

        <Link
          href="/scans/new"
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-mono font-bold text-xs transition-colors shadow-lg shadow-cyan-950/40"
        >
          <Plus className="w-4 h-4" />
          <span>New Scan</span>
        </Link>
      </div>

      {scans.length === 0 ? (
        <div className="p-12 rounded-xl bg-surface border border-surface-border text-center space-y-4">
          <div className="p-3 rounded-full bg-slate-900 border border-slate-800 text-slate-400 w-fit mx-auto">
            <Radio className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-200 font-mono">
              No scans launched yet
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Start your first client-side attack surface discovery scan against an authorized target.
            </p>
          </div>
          <Link
            href="/scans/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-mono font-bold text-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Launch First Scan</span>
          </Link>
        </div>
      ) : (
        <div className="rounded-xl border border-surface-border bg-surface overflow-hidden">
          <table className="w-full text-left font-mono text-xs">
            <thead className="bg-[#0a0d14] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-3 px-4 font-semibold">Target</th>
                <th className="py-3 px-4 font-semibold">Mode</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Subdomains</th>
                <th className="py-3 px-4 font-semibold">JS Crawled</th>
                <th className="py-3 px-4 font-semibold">Findings</th>
                <th className="py-3 px-4 font-semibold">Created</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-850">
              {scans.map((scan) => (
                <tr
                  key={scan.id}
                  className="hover:bg-slate-900/40 transition-colors group"
                >
                  <td className="py-3 px-4 font-medium text-slate-100 whitespace-nowrap">
                    <Link
                      href={`/scans/${scan.id}`}
                      className="flex items-center gap-2 text-cyan-400 hover:underline"
                    >
                      <Globe className="w-3.5 h-3.5 text-slate-400 group-hover:text-cyan-400" />
                      <span>{scan.target.value}</span>
                    </Link>
                  </td>
                  <td className="py-3 px-4 text-slate-300 capitalize">
                    {scan.mode}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <StatusPill status={scan.status} />
                  </td>
                  <td className="py-3 px-4 text-slate-300">
                    {scan.aliveSubdomains}/{scan.totalSubdomains}
                  </td>
                  <td className="py-3 px-4 text-slate-300">
                    {scan.jsFilesCrawled}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`font-semibold ${
                        scan.findingsCount > 0 ? "text-red-400" : "text-slate-400"
                      }`}
                    >
                      {scan.findingsCount}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-500 whitespace-nowrap text-[11px]">
                    {new Date(scan.createdAt).toLocaleDateString()}{" "}
                    {new Date(scan.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <Link
                      href={`/scans/${scan.id}`}
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 hover:text-cyan-400 transition-colors"
                    >
                      <span>View</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
