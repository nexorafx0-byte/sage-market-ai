import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { hasProPineAccess } from "@/lib/pine-access";

export const paidTools = new Set(["/ai-chat", "/indicator-builder", "/backtesting", "/setup-scanner"]);

export function usePlan() {
  const [plan, setPlan] = useState<"loading" | "guest" | "free" | "paid">("loading");
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_, session) => {
      setPlan(
        !session ? "guest" : hasProPineAccess(session.user.app_metadata.plan) ? "paid" : "free",
      );
    });
    return () => subscription.unsubscribe();
  }, []);
  return plan;
}

export function PaidTool({ title, children }: { title: string; children: ReactNode }) {
  const plan = usePlan();
  if (plan === "paid") return <>{children}</>;
  if (plan === "loading")
    return (
      <p role="status" className="p-6 text-muted-foreground">
        Checking access…
      </p>
    );
  return (
    <section className="mx-auto my-16 max-w-lg px-5">
      <div className="rounded-2xl border bg-card p-7">
        <LockKeyhole className="mb-5 size-6 text-primary" aria-hidden />
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="my-4 text-sm text-muted-foreground">
          This tool requires a Monthly, Yearly or Lifetime plan. On Free, you can still use Charts,
          News, Journal, Risk manager and Trade Checklist.
        </p>
        <div className="flex flex-wrap items-center gap-5">
          {plan === "guest" && (
            <Link to="/auth" className="font-semibold text-primary">
              Sign in
            </Link>
          )}
          <Link
            to="/cennik"
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            View plans
          </Link>
          <Link to="/grafy" className="text-sm">
            Open Charts
          </Link>
        </div>
      </div>
    </section>
  );
}
