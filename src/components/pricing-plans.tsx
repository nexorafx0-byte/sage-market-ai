import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Check, LockKeyhole, TicketPercent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePlan } from "@/components/paid-tool";
import { ECB_RATES_URL } from "@/lib/reference-charts";
import { pineMonthlyCap } from "@/lib/pine-access";

const monthly = 39;
const yearly = 429;
const included = [
  "Trading Journal",
  "Risk Manager",
  "Charts",
  "News & economic calendar",
  "Trade Checklist",
];
const premium = ["AI Chat", "AI Indicator Builder", "Backtesting Lab"];
const plans = [
  {
    name: "Free",
    price: "0",
    period: "/ month",
    note: "Keep access to the Free tools for as long as you use your account.",
  },
  {
    name: "Monthly",
    price: String(monthly),
    period: "/ month",
    note: "Full access, billed each month.",
  },
  {
    name: "Yearly",
    price: String(yearly),
    period: "/ year",
    note: "€" + (yearly / 12).toFixed(2) + " per month, billed annually.",
  },
  {
    name: "Lifetime",
    price: "1,997",
    period: "once",
    note: "Pay once for lifetime access. No renewals.",
  },
];

export function PricingPlans() {
  const plan = usePlan();
  const [code, setCode] = useState("");
  const discount = code.trim();
  return (
    <div className="@container min-w-0">
      <div className="mb-5 flex flex-col gap-3 rounded-xl border bg-card/60 p-4 @min-[40rem]:flex-row @min-[40rem]:items-center @min-[40rem]:justify-between">
        <div>
          <label htmlFor="discount-code" className="flex items-center gap-2 text-sm font-semibold">
            <TicketPercent aria-hidden className="size-4 text-primary" />
            Discount code <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <p id="discount-hint" className="mt-1 text-xs text-muted-foreground" aria-live="polite">
            {discount
              ? "Code included in your paid plan inquiry. Prices stay unchanged until we verify it."
              : "Enter a code to include it in your email about a paid plan."}
          </p>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <input
            id="discount-code"
            aria-describedby="discount-hint"
            className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm focus-visible:outline-primary"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={64}
            autoComplete="off"
            spellCheck={false}
            placeholder="Enter code"
          />
          {code && (
            <Button type="button" variant="outline" onClick={() => setCode("")}>
              Clear
            </Button>
          )}
        </div>
      </div>
      <div className="grid gap-4 @min-[32rem]:grid-cols-2 @min-[65rem]:grid-cols-4">
        {plans.map(({ name, price, period, note }) => {
          const free = name === "Free",
            annual = name === "Yearly";
          const features = free
            ? ["3 AI analyses per day · each instrument open counts", ...included]
            : ["All Free tools", "Unlimited instrument opens", ...premium];
          return (
            <article
              key={name}
              className={
                "flex min-w-0 flex-col rounded-2xl border p-5 " +
                (annual
                  ? "border-primary bg-linear-to-b from-primary/10 to-card ring-1 ring-primary/30"
                  : "border-border bg-card")
              }
            >
              <div className="flex min-h-7 flex-wrap items-center justify-between gap-1">
                <h3 className="text-lg font-semibold">{free ? "Free forever" : name}</h3>
                {annual && (
                  <span className="rounded-full bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary">
                    Save €{monthly * 12 - yearly}
                  </span>
                )}
              </div>
              <div className="mt-4 flex flex-wrap items-baseline gap-2">
                <span className="font-display text-4xl font-bold tracking-tight">€{price}</span>
                <span className="text-sm text-muted-foreground">{period}</span>
              </div>
              <p className="mt-2 min-h-12 text-sm leading-5 text-muted-foreground">{note}</p>
              <ul className="mb-6 mt-4 space-y-3 border-t pt-5 text-sm">
                {features.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                    {item}
                  </li>
                ))}
              </ul>
              {free ? (
                <p className="mb-5 text-xs leading-5 text-muted-foreground">
                  <LockKeyhole className="mr-1 inline size-3.5" aria-hidden />
                  AI Chat, Indicator Builder and Backtesting require a paid plan.
                </p>
              ) : (
                <p className="mb-5 text-xs leading-5 text-muted-foreground">
                  Includes Pine Script v6 generation, editing and fixes.
                </p>
              )}
              <Button asChild className="mt-auto w-full" variant={annual ? "default" : "outline"}>
                {free ? (
                  <Link to={plan === "paid" || plan === "free" ? "/analyza" : "/auth"}>
                    {plan === "paid" || plan === "free" ? "Open workspace" : "Start free forever"}
                  </Link>
                ) : (
                  <a
                    href={
                      "mailto:nexorafx0@gmail.com?subject=" +
                      encodeURIComponent("MARKETMIND – " + name + " plan") +
                      (discount
                        ? "&body=" +
                          encodeURIComponent(
                            "Please verify my discount code for the " + name + " plan: " + discount,
                          )
                        : "")
                    }
                  >
                    Ask about {name}
                  </a>
                )}
              </Button>
            </article>
          );
        })}
      </div>
      <div className="mt-6 grid gap-5 rounded-2xl border bg-card/40 p-5 text-sm @min-[40rem]:grid-cols-2">
        <div>
          <h3 className="font-semibold">How Free analysis works</h3>
          <p className="mt-1 leading-6 text-muted-foreground">
            You get three instrument opens every day. Reopening the same instrument uses another open.
            Searching and filtering are free. Your count resets at midnight in Bratislava.
          </p>
        </div>
        <div>
          <h3 className="font-semibold">AI Indicator Builder limits</h3>
          <p className="mt-1 leading-6 text-muted-foreground">
            Each paid plan includes {pineMonthlyCap("Create", true)} creations,{" "}
            {pineMonthlyCap("Edit", true)} edits and {pineMonthlyCap("Fix", true)} fixes per month.
            Each AI attempt counts. Save unlimited scripts.
          </p>
        </div>
      </div>
      <p className="mt-5 text-center text-xs leading-5 text-muted-foreground">
        Yearly saves €{monthly * 12 - yearly} compared with 12 monthly payments (€{monthly * 12}).
        Paid plan inquiries open your email app.
      </p>
      <p className="mt-2 text-center text-xs text-muted-foreground">
        Chart reference rates are available free of charge from the{" "}
        <a href={ECB_RATES_URL} target="_blank" rel="noreferrer" className="underline">
          European Central Bank
        </a>
        .
      </p>
    </div>
  );
}
