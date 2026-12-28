import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PaidTool } from "@/components/paid-tool";
import { PageHeader } from "@/components/page-shell";
import { SetupScanner } from "@/components/setup-scanner";

export const Route = createFileRoute("/setup-scanner")({
  head: () => ({ meta: [{ title: "AI Setup Scanner — MARKETMIND" }] }),
  component: () => <PaidTool title="AI Setup Scanner"><SetupScannerPage /></PaidTool>,
});

function SetupScannerPage() {
  const [entry, setEntry] = useState("");
  useEffect(() => {
    try {
      const plan = JSON.parse(localStorage.getItem("mm-trade-strategy-plan-v1") ?? "null");
      if (typeof plan?.entry === "string") setEntry(plan.entry);
    } catch {
      // The scanner also accepts newly entered strategies.
    }
  }, []);

  return (
    <>
      <PageHeader title="AI Setup Scanner" subtitle="Discover and challenge strategy matches with a team of independent AI analysts." />
      <div className="mx-auto max-w-5xl p-4 sm:p-6">
        <SetupScanner entryRules={entry} />
      </div>
    </>
  );
}

