import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WraithJS — Attack Surface & Secret Recon",
  description: "Self-hosted client-side attack surface and secret detection engine",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-background text-slate-200 antialiased font-sans">
        {children}
      </body>
    </html>
  );
}
