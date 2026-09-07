import React from "react";
import { HistoryClient } from "./HistoryClient";

export const metadata = {
  title: "Scan History & Regressions | WraithJS",
  description: "Chronological scan history and attack surface diffs per target",
};

export default function HistoryPage() {
  return (
    <div className="max-w-7xl mx-auto">
      <HistoryClient />
    </div>
  );
}
