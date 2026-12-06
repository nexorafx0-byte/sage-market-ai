import { ECB_RATES_URL } from "@/lib/reference-charts";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  CalendarDays,
  FlaskConical,
  Mail,
} from "lucide-react";
import { MarketmindBrand } from "@/components/marketmind-brand";
import { HomepageGuide, HomepageWorkflow } from "@/components/homepage-guide";
import overview from "@/assets/marketmind-overview.asset.json";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MARKETMIND — AI market analysis, COT and seasonality" },
      {
        name: "description",
        content:
          "Explore MARKETMIND: fundamental scores, COT, seasonality, AI bias, charts, news, Journal and risk planning, with usage guides and data limitations.",
      },
      { property: "og:title", content: "MARKETMIND — Trading tools and feature guide" },
      {
        property: "og:description",
        content:
          "Discover MARKETMIND trading tools, learn how to use them together and understand their data limitations.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const plans = [
  {
    name: "Free",
    price: "0",
    period: "first month",
    items: ["AI macro analysis", "Currency Strength", "Fundamental Score", "News calendar"],
  },
  {
    name: "Monthly",
    price: "39",
    period: "month",
    highlight: true,
    items: [
      "Everything in Free",
      "COT & seasonality",
      "Supply & Demand",
      "Journal & trading plan",
      "Risk manager",
      "Daily & Weekly Bias",
    ],
  },
  {
    name: "Yearly",
    price: "429",
    period: "year · save 39 €",
    items: ["Everything in Monthly", "Real-time AI alerts", "Mobile app", "Priority support"],
  },
  {
    name: "Lifetime",
    price: "1,997",
    period: "one-time payment",
    items: ["Everything in Yearly", "Lifetime access"],
  },
];

const keyTools = [
  {
    title: "Market analysis",
    to: "/analyza",
    icon: ChartNoAxesCombined,
    description: "Compare fundamentals, positioning and seasonality by market.",
  },
  {
    title: "Economic calendar",
    to: "/news",
    icon: CalendarDays,
    description: "Track releases and central bank decisions in your time zone.",
  },
  {
    title: "Backtesting Lab",
    to: "/backtesting",
    icon: FlaskConical,
    description: "Replay historical candles and test your rules before trading.",
  },
] as const;

const supportEmail = "nexorafx0@gmail.com";

function Landing() {
  const navigate = useNavigate();
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setAuthed(Boolean(data.session)));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) =>
      setAuthed(Boolean(session)),
    );
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:gap-3 sm:px-7">
          <MarketmindBrand />
          <nav className="ml-8 hidden gap-6 text-sm text-muted-foreground md:flex">
            <a href="#funkcie" className="hover:text-foreground">
              Features
            </a>
            <a href="#postup" className="hover:text-foreground">
              Workflow
            </a>
            <Link to="/cennik" className="hover:text-foreground">
              Plans
            </Link>
            <a href="#support" className="hover:text-foreground">
              Support
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {authed ? (
              <Button size="sm" onClick={() => navigate({ to: "/analyza" })}>
                Open analysis
              </Button>
            ) : (
              <>
                <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/auth" })}>
                  Sign in
                </Button>
                <Button
                  className="hidden min-[380px]:inline-flex"
                  size="sm"
                  onClick={() => navigate({ to: "/auth" })}
                >
                  Try for free
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <section className="marketmind-hero landing-motion relative overflow-hidden border-b border-border">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-7 sm:py-18 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-14 lg:py-24">
          <div className="min-w-0">
            <h1 className="landing-enter font-display text-[clamp(2.85rem,6.35vw,5.6rem)] font-bold leading-[0.98] tracking-[-0.065em]">
              Build your
              <br />
              market <span className="text-primary">view.</span>
            </h1>
            <p className="landing-enter landing-copy mt-5 max-w-md text-sm leading-7 text-muted-foreground sm:text-base">
              Read fundamentals, COT positioning and seasonality in one workspace. Then test the
              idea on historical candles and record it in your journal.
            </p>
            <div className="landing-enter landing-actions mt-7 flex flex-wrap gap-2.5">
              <Button size="lg" onClick={() => navigate({ to: authed ? "/analyza" : "/auth" })}>
                {authed ? "Open workspace" : "Start for free"} <ArrowRight />
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#funkcie">Explore tools</a>
              </Button>
            </div>
          </div>
          <figure className="landing-enter landing-preview marketmind-preview relative min-w-0 overflow-hidden rounded-xl border border-border bg-card">
            <figcaption className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5 sm:px-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.13em] text-muted-foreground">
                MARKETMIND · Analysis preview
              </span>
              <Link
                to="/analyza"
                aria-label="Open market analysis"
                className="rounded-sm text-primary hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ArrowUpRight className="size-4" />
              </Link>
            </figcaption>
            <img
              src={overview.url}
              alt="MARKETMIND market analysis dashboard with instrument scores and chart"
              className="aspect-[16/10] w-full object-cover object-left-top"
              fetchPriority="high"
            />
          </figure>
        </div>
      </section>
      <nav
        aria-label="Featured MARKETMIND tools"
        className="mx-auto grid max-w-7xl gap-px px-4 pt-6 sm:grid-cols-3 sm:px-7 sm:pt-8"
      >
        {keyTools.map(({ title, to, icon: Icon, description }) => (
          <Link
            key={to}
            to={to}
            className="landing-tool group flex min-w-0 items-start gap-3 border border-border bg-card/60 p-4 hover:border-primary/40 hover:bg-card focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary sm:p-5"
          >
            <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block font-display text-base font-semibold">{title}</span>
              <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                {description}
              </span>
            </span>
            <ArrowUpRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
          </Link>
        ))}
      </nav>

      <HomepageGuide />
      <HomepageWorkflow />

      <section id="cennik" className="border-t border-border bg-card/30 py-20">
        <div className="mx-auto max-w-5xl px-6">
          <h2 className="text-center font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Pricing
          </h2>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            Compare plans. Listed features do not imply automatic trading or guaranteed outcomes.
          </p>
          <p className="px-6 text-center text-xs text-muted-foreground">
            Chart reference rates are available free of charge from the{" "}
            <a href={ECB_RATES_URL} target="_blank" rel="noreferrer" className="underline">
              European Central Bank
            </a>
            .
          </p>
          <div className="stagger-children mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((p) => (
              <div
                key={p.name}
                className={`card-luxe rounded-xl border bg-card p-6 shadow-[var(--shadow-card)] ${
                  p.highlight ? "border-primary ring-1 ring-primary/40" : "border-border"
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">{p.name}</h3>
                  {p.highlight && (
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                      Most popular
                    </span>
                  )}
                </div>
                <div className="mt-4 font-mono text-3xl font-bold">
                  {p.price} €
                  <span className="text-sm font-normal text-muted-foreground"> {p.name === "Lifetime" ? p.period : `/${p.period}`}</span>
                </div>
                <ul className="mt-5 space-y-2 text-sm text-muted-foreground">
                  {p.items.map((i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      {i}
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-6 w-full"
                  variant={p.highlight ? "default" : "outline"}
                  onClick={() => navigate({ to: "/auth" })}
                >
                  Choose {p.name}
                </Button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="support"
        aria-labelledby="support-title"
        className="scroll-mt-24 border-t border-border px-4 py-10 sm:px-7 sm:py-14"
      >
        <div className="marketmind-page-header mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-5 rounded-xl border border-border bg-card p-5 sm:p-8">
          <div>
            <h2
              id="support-title"
              className="font-display text-2xl font-bold tracking-tight sm:text-3xl"
            >
              Support
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Questions about MARKETMIND or need help with your account?
            </p>
          </div>
          <Button asChild variant="outline" className="max-w-full">
            <a href={`mailto:${supportEmail}`}>
              <Mail aria-hidden="true" />
              {supportEmail}
            </a>
          </Button>
        </div>
      </section>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} MARKETMIND</span>
          <div className="flex items-center gap-4">
            <a href="#support" className="hover:text-foreground">
              Support
            </a>
            <Link to="/auth" className="hover:text-foreground">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
