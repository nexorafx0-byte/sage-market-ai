import { ECB_RATES_URL } from "@/lib/reference-charts";
import { createFileRoute } from "@tanstack/react-router";
import { Check } from "lucide-react";

import { PageHeader } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/cennik")({
  head: () => ({
    meta: [
      { title: "Pricing — MARKETMIND" },
      {
        name: "description",
        content: "Free first month, Monthly €39, Yearly €429, or Lifetime €1,997. Choose the plan for your trading.",
      },
      { property: "og:title", content: "Pricing — MARKETMIND" },
      { property: "og:description", content: "Free first month · Monthly €39 · Yearly €429 · Lifetime €1,997." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PricingPage,
});

type Plan = {
  name: string;
  price: string;
  period: string;
  desc: string;
  features: string[];
  highlight?: boolean;
};

const plans: Plan[] = [
  {
    name: "Free",
    price: "0 €",
    period: "first month",
    desc: "Try MARKETMIND for one month",
    features: [
      "AI analysis · 3 instrument opens per day",
      "Trading Journal",
      "Risk manager",
      "Charts",
      "News",
      "Trade Checklist",
    ],
  },
  {
    name: "Monthly",
    price: "39 €",
    period: "month",
    desc: "For active traders",
    highlight: true,
    features: [
      "Everything in Free",
      "Unlimited instrument opens",
      "AI chat",
      "AI Indicator Builder",
      "Backtesting Lab",
      "COT and Seasonality",
      "Supply & Demand analysis",
      "Daily & Weekly Bias",
    ],
  },
  {
    name: "Yearly",
    price: "429 €",
    period: "year",
    desc: "Billed annually · Save 39 € compared with 12 monthly payments",
    features: [
      "Everything in Monthly",
      "Real-time AI alerts",
      "Mobile app and priority support",
    ],
  },
  {
    name: "Lifetime",
    price: "1,997 €",
    period: "one-time payment",
    desc: "Lifetime access to MARKETMIND",
    features: ["Everything in Yearly", "Lifetime access"],
  },
];

function PricingPage() {
  return (
    <>
      <PageHeader title="Pricing" subtitle="Cancel anytime · 7 days free" />
      <p className="px-6 text-center text-xs text-muted-foreground">Chart reference rates are available free of charge from the <a href={ECB_RATES_URL} target="_blank" rel="noreferrer" className="underline">European Central Bank</a>.</p>
      <div className="stagger-children grid gap-5 p-6 sm:grid-cols-2 xl:grid-cols-4">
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
            <h2 className="text-lg font-semibold tracking-tight">{p.name}</h2>
            <p className="text-sm text-muted-foreground">{p.desc}</p>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="font-mono text-4xl font-bold">{p.price}</span>
              <span className="text-sm text-muted-foreground">{p.name === "Lifetime" ? p.period : `/${p.period}`}</span>
            </div>
            <ul className="mt-6 space-y-3 text-sm">
              {p.features.map((f) => (
                <li key={f} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
            <Button className="mt-6 w-full" variant={p.highlight ? "default" : "outline"}>
              Choose {p.name}
            </Button>
          </div>
        ))}
      </div>
    </>
  );
}
