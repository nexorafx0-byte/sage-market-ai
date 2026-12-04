import { ECB_RATES_URL } from "@/lib/reference-charts";
import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Check } from "lucide-react";

import { useMarketmindAccess } from "@/components/access-gate";
import { createCheckout, manageBilling, startTrial } from "@/lib/access.functions";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/cennik")({
  head: () => ({
    meta: [
      { title: "Pricing — MARKETMIND" },
      {
        name: "description",
        content:
          "Free first month, Monthly €79, or Yearly €900 — save €48. Choose the plan for your trading.",
      },
      { property: "og:title", content: "Pricing — MARKETMIND" },
      {
        property: "og:description",
        content: "Free first month · Monthly €79 · Yearly €900 (save €48).",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { payment?: "success" } => ({
    payment: search.payment === "success" ? "success" : undefined,
  }),
  component: PricingPage,
});

type Plan = {
  key: "trial" | "monthly" | "yearly";
  name: string;
  price: string;
  period: string;
  desc: string;
  features: string[];
  highlight?: boolean;
  save?: string;
};

const plans: Plan[] = [
  {
    key: "trial",
    name: "Free",
    price: "0 €",
    period: "first month",
    desc: "One month free, no card required",
    features: [
      "AI macro analysis (daily)",
      "Currency Strength",
      "Fundamental Score",
      "News calendar",
      "1 trading account",
    ],
  },
  {
    key: "monthly",
    name: "Monthly",
    price: "79 €",
    period: "month",
    desc: "For active traders",
    highlight: true,
    features: [
      "Everything in Free",
      "COT and Seasonality",
      "Supply & Demand analysis",
      "AI Journal and trading plan",
      "Risk manager",
      "Daily & Weekly Bias",
    ],
  },
  {
    key: "yearly",
    name: "Yearly",
    price: "900 €",
    period: "year",
    desc: "Save 48 € compared to monthly",
    save: "Save 48 €",
    features: ["Everything in Monthly", "Real-time AI alerts", "Mobile app and priority support"],
  },
];

function PricingPage() {
  const { session, status } = useMarketmindAccess();
  const { payment } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const active =
    status.data?.kind === "owner" || status.data?.kind === "trial" || status.data?.kind === "paid";
  const trialAvailable = status.data?.kind === "eligible";
  const billingEnd =
    status.data?.kind === "paid" ? status.data.paidUntil : status.data?.trialEndsAt;

  async function choose(plan: Plan["key"]) {
    if (!session) {
      await navigate({ to: "/auth" });
      return;
    }
    setBusy(true);
    try {
      if (plan === "trial") {
        await startTrial();
        const checked = await status.refetch();
        if (checked.data?.kind === "trial") await navigate({ to: "/analyza" });
      } else {
        window.location.assign(await createCheckout({ data: plan }));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update your plan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Pricing"
        subtitle="One free month. Choose a subscription when you want to continue."
      />
      <div className="flex flex-wrap items-center justify-center gap-3 px-6 pb-3 text-sm">
        {payment && status.data?.kind !== "paid" && (
          <span role="status">Waiting for Stripe to confirm your payment.</span>
        )}
        {billingEnd && (
          <span>
            {status.data?.kind === "paid"
              ? "Paid access until"
              : status.data?.kind === "expired"
                ? "Trial ended"
                : "Trial ends"}{" "}
            {new Date(billingEnd).toLocaleString("en-GB", { timeZone: "Europe/Bratislava" })}{" "}
            (Bratislava)
          </span>
        )}
        {active && (
          <Button asChild size="sm">
            <Link to="/analyza">Open MARKETMIND</Link>
          </Button>
        )}
        <Button asChild size="sm" variant="ghost">
          <Link to="/">Home</Link>
        </Button>
        {status.data?.hasBilling && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                window.location.assign(await manageBilling());
              } catch {
                toast.error("Billing settings are temporarily unavailable.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Manage subscription
          </Button>
        )}
      </div>
      <p className="px-6 text-center text-xs text-muted-foreground">
        Chart reference rates are available free of charge from the{" "}
        <a href={ECB_RATES_URL} target="_blank" rel="noreferrer" className="underline">
          European Central Bank
        </a>
        .
      </p>
      <div className="stagger-children grid gap-5 p-6 lg:grid-cols-3">
        {plans.map((p) => (
          <div
            key={p.name}
            className={cn(
              "card-luxe rounded-xl border bg-card p-6 shadow-[var(--shadow-card)]",
              p.highlight ? "border-primary ring-1 ring-primary" : "border-border",
            )}
          >
            {p.highlight && (
              <span className="mb-3 inline-block rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-accent-foreground">
                Most popular
              </span>
            )}
            {p.save && (
              <span className="mb-3 ml-2 inline-block rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-medium text-primary">
                {p.save}
              </span>
            )}
            <h2 className="text-lg font-semibold tracking-tight">{p.name}</h2>
            <p className="text-sm text-muted-foreground">{p.desc}</p>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="font-mono text-4xl font-bold">{p.price}</span>
              <span className="text-sm text-muted-foreground">/{p.period}</span>
            </div>
            <ul className="mt-6 space-y-3 text-sm">
              {p.features.map((f) => (
                <li key={f} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
            <Button
              className="mt-6 w-full"
              variant={p.highlight ? "default" : "outline"}
              disabled={
                busy ||
                session === undefined ||
                Boolean(session && (status.isPending || status.isError)) ||
                Boolean(session && p.key === "trial" && !trialAvailable) ||
                status.data?.kind === "owner"
              }
              onClick={() => void choose(p.key)}
            >
              {p.key === "trial"
                ? status.data?.kind === "expired"
                  ? "Trial already used"
                  : "Start free month"
                : `Choose ${p.name}`}
            </Button>
          </div>
        ))}
      </div>
    </>
  );
}
