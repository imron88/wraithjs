"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  PlusCircle,
  Radio,
  History,
  ShieldAlert,
  Activity,
  FileText,
  KeyRound,
  Webhook,
  Bot,
  MessageSquare,
  Ghost,
} from "lucide-react";

export function Sidebar() {
  const pathname = usePathname();

  const navItems = [
    { label: "Overview", href: "/", icon: LayoutDashboard },
    { label: "New Scan", href: "/scans/new", icon: PlusCircle },
    { label: "Scans", href: "/scans", icon: Radio },
    { label: "History", href: "/history", icon: History },
    { label: "Findings", href: "/findings", icon: ShieldAlert },
    { label: "Monitoring", href: "/monitoring", icon: Activity },
    { label: "Reports", href: "/reports", icon: FileText },
  ];

  const settingsItems = [
    { label: "API Keys", href: "/settings/api-keys", icon: KeyRound },
    { label: "Webhooks", href: "/settings/webhooks", icon: Webhook },
    { label: "AI Providers", href: "/settings/ai-providers", icon: Bot },
    { label: "Integrations", href: "/settings/integrations", icon: MessageSquare },
  ];

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  return (
    <aside className="w-64 border-r border-surface-border bg-surface flex flex-col h-screen shrink-0 sticky top-0 z-30 select-none">
      {/* Brand Header */}
      <div className="h-14 px-5 border-b border-surface-border flex items-center gap-2.5">
        <div className="h-8 w-8 rounded bg-gradient-to-br from-cyan-500/20 to-sky-500/20 border border-cyan-500/40 flex items-center justify-center text-accent">
          <Ghost className="w-4 h-4" />
        </div>
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-sm tracking-wider text-slate-100 font-mono">
              WRAITH<span className="text-accent">JS</span>
            </span>
            <span className="text-[9px] font-mono uppercase px-1 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
              v2.0
            </span>
          </div>
          <span className="text-[10px] text-slate-500 font-mono tracking-tight">
            Attack Surface Recon
          </span>
        </div>
      </div>

      {/* Navigation List */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {/* Main Section */}
        <div>
          <div className="px-3 mb-2 text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold">
            Recon & Detection
          </div>
          <nav className="space-y-0.5">
            {navItems.map((item) => {
              const active = isActive(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                    active
                      ? "bg-accent-muted text-accent font-semibold border border-accent/30"
                      : "text-slate-400 hover:text-slate-200 hover:bg-surface-hover"
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? "text-accent" : "text-slate-400"}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Settings Section */}
        <div>
          <div className="px-3 mb-2 text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold">
            Settings & Control
          </div>
          <nav className="space-y-0.5">
            {settingsItems.map((item) => {
              const active = isActive(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                    active
                      ? "bg-accent-muted text-accent font-semibold border border-accent/30"
                      : "text-slate-400 hover:text-slate-200 hover:bg-surface-hover"
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? "text-accent" : "text-slate-400"}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Footer System Status */}
      <div className="p-3 border-t border-surface-border bg-surface-subtle/50 text-[11px] font-mono text-slate-500">
        <div className="flex items-center justify-between">
          <span>Mode: Single-User</span>
          <span className="text-emerald-400">Offline-Core</span>
        </div>
      </div>
    </aside>
  );
}
