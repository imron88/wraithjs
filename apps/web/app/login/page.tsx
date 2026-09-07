"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Ghost, Lock, Mail, ArrowRight, ShieldCheck, AlertCircle } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Authentication failed");
        setLoading(false);
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("An unexpected network error occurred.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      {/* Background ambient lighting */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(56,189,248,0.06),transparent_60%)] pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        {/* Card */}
        <div className="rounded-xl bg-surface border border-surface-border shadow-2xl p-8">
          {/* Header */}
          <div className="flex flex-col items-center text-center mb-8">
            <div className="h-12 w-12 rounded-lg bg-accent-muted border border-accent/40 flex items-center justify-center text-accent mb-3 shadow-lg shadow-sky-500/10">
              <Ghost className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-bold tracking-wider font-mono text-slate-100 uppercase">
              WRAITH<span className="text-accent">JS</span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Authorized Operator Authentication
            </p>
          </div>

          {/* Error alert */}
          {error && (
            <div className="mb-6 p-3 rounded bg-rose-950/50 border border-rose-800/60 flex items-start gap-2 text-rose-300 text-xs">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-1.5">
                Operator Email
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@wraithjs.local"
                  className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-surface-border rounded-md text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent font-mono transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-1.5">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••••••"
                  className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-surface-border rounded-md text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent font-mono transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-2.5 px-4 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold text-xs tracking-wide flex items-center justify-center gap-2 transition-colors disabled:opacity-60 shadow-lg shadow-sky-500/10"
            >
              {loading ? (
                <span className="inline-block animate-spin h-4 w-4 border-2 border-slate-950 border-t-transparent rounded-full" />
              ) : (
                <>
                  <span>Sign In to Control Room</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Security Notice */}
          <div className="mt-8 pt-4 border-t border-surface-border/60 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 font-mono">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Argon2id Hashed Session Auth</span>
          </div>
        </div>
      </div>
    </div>
  );
}
