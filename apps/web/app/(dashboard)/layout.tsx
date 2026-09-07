import React from "react";
import { headers } from "next/headers";
import { Sidebar } from "@/components/Sidebar";
import { Header } from "@/components/Header";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const headerList = await headers();
  const userEmail = headerList.get("x-user-email") || "admin@wraithjs.local";

  return (
    <div className="flex min-h-screen bg-background text-slate-200">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <Header userEmail={userEmail} />
        <main className="flex-1 p-6 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
