"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Shield, LogOut, Activity, Database, Cpu } from "lucide-react";

interface HealthData {
  status: "healthy" | "degraded" | "unhealthy";
  database: "connected" | "disconnected";
  worker: "active" | "inactive";
}

interface HeaderProps {
  userEmail?: string;
}

export function Header({ userEmail }: HeaderProps) {
  const router = useRouter();
  const [health, setHealth] = useState<HealthData | null>(null);

  const fetchHealth = async () => {
    try {
      const res = await fetch("/api/internal/health");
      if (res.ok) {
        const data = await res.json();
        setHealth(data);
      }
    } catch {
      setHealth({ status: "unhealthy", database: "disconnected", worker: "inactive" });
    }
  };

  useEffect(() => {
    fetchHealth();
    const interval = setInterval(fetchHealth, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch (err) {
      console.error("Logout failed:", err);
    }
  };

  return (
    <header className="h-14 border-b border-surface-border bg-surface/50 backdrop-blur px-6 flex items-center justify-between sticky top-0 z-20">
      {/* Left Title / Breadcrumb context */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-accent" />
          <span className="font-bold text-sm tracking-wider text-slate-100 uppercase">
            Control Room
          </span>
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-4">
        {/* Health status indicator */}
        <div
          className="flex items-center gap-2 px-2.5 py-1 rounded bg-surface border border-surface-border text-xs"
          title={`DB: ${health?.database || "checking"} | Worker: ${health?.worker || "checking"}`}
        >
          <div className="flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                health?.status === "healthy"
                  ? "bg-emerald-400"
                  : health?.status === "degraded"
                  ? "bg-amber-400"
                  : "bg-rose-500"
              }`}
            />
            <span className="text-slate-400 font-mono text-[11px] hidden sm:inline">
              {health?.status === "healthy" ? "SYSTEM OK" : health?.status === "degraded" ? "DEGRADED" : "OFFLINE"}
            </span>
          </div>

          <div className="h-3 w-[1px] bg-slate-800 mx-1 hidden sm:block" />

          <div className="items-center gap-2 text-slate-400 hidden sm:flex">
            <span
              className={`flex items-center gap-1 text-[11px] ${
                health?.database === "connected" ? "text-slate-300" : "text-rose-400"
              }`}
            >
              <Database className="w-3 h-3" />
              DB
            </span>
            <span
              className={`flex items-center gap-1 text-[11px] ${
                health?.worker === "active" ? "text-slate-300" : "text-amber-400"
              }`}
            >
              <Cpu className="w-3 h-3" />
              Worker
            </span>
          </div>
        </div>

        {/* Global New Scan Button */}
        <Link
          href="/scans/new"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 text-xs font-semibold tracking-wide transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Scan</span>
        </Link>

        {/* Admin identity & Logout */}
        <div className="flex items-center gap-3 pl-2 border-l border-surface-border">
          <div className="text-right hidden md:block">
            <div className="text-xs font-medium text-slate-200">{userEmail || "Admin"}</div>
            <div className="text-[10px] text-slate-400 font-mono">Operator</div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-surface-hover transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
