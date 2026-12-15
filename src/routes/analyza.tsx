import { useAnalysisLimit } from "@/components/use-analysis-limit";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { memo, useEffect, useRef, useState } from "react";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AssetFundamentals } from "@/components/asset-fundamentals";
import { BiasPanel } from "@/components/bias-panel";
import { CotOverview } from "@/components/cot-overview";
import { InstrumentDetailDialog } from "@/components/instrument-detail-dialog";
import { PageHeader, Panel, ScoreBar } from "@/components/page-shell";
import { SeasonalityPanel } from "@/components/seasonality-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getMarketAnalysis } from "@/lib/market-analysis.functions";
import type { MarketAnalysis } from "@/lib/market-types";
import type { FundamentRow } from "@/lib/mock-data";
import { cotData, fundamentScore } from "@/lib/mock-data";
import { scoreHistory } from "@/lib/score-history";


export const Route = createFileRoute("/analyza")({
  head: () => ({
    meta: [
      { title: "AI market analysis — MARKETMIND" },
      {
        name: "description",
        content:
          "Fundamental score from real data (CFTC COT, FRED rates, World Bank) and seasonality.",
      },
      { property: "og:title", content: "AI market analysis — MARKETMIND" },
      {
        property: "og:description",
        content: "Real macro data, COT positioning and seasonality with AI commentary.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AnalysisPage,
});

const CATEGORIES = ["All", "Forex", "Commodities", "Indices", "Crypto", "Stocks"] as const;

const ScoreSpark = memo(function ScoreSparkInner({ pair, score }: { pair: string; score: number }) {
  const data = scoreHistory(pair, score).map((point) => ({ ...point, score: Math.round(Math.max(-10, Math.min(10, point.score))) }));
  const up = score >= 0;
  const stroke = up ? "hsl(var(--chart-2, 152 60% 45%))" : "hsl(var(--destructive))";
  const id = `spark-${pair}`;
  return (
    <div className="h-10 w-full opacity-75 transition-opacity duration-500 group-hover:opacity-100">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity={0.35} />
              <stop offset="100%" stopColor={stroke} stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis hide domain={[-10, 10]} />
          <Area
            className="score-spark-path"
            type="monotone"
            dataKey="score"
            stroke={stroke}
            strokeWidth={1.6}
            fill={`url(#${id})`}
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
});

function RowCard({ r, onOpen }: { r: FundamentRow; onOpen: (r: FundamentRow) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(r)}
      className="card-luxe group w-full rounded-lg border border-border p-3 text-left transition-colors hover:bg-secondary"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-sm font-medium transition-colors duration-300 group-hover:text-primary">{r.pair}</span>
        <span className="text-xs text-muted-foreground">
          {r.bias} · {r.score > 0 ? "+" : ""}
           {r.score}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <ScoreBar value={r.score} max={10} />
        <span className="w-12 shrink-0 text-right font-mono text-xs">
          {r.score > 0 ? "+" : ""}
           {r.score}
        </span>
      </div>
      <div className="mt-2">
        <div className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">
          Last 30 days
        </div>
        <ScoreSpark pair={r.pair} score={r.score} />
      </div>

    </button>
  );
}

function AnalysisPage() {
  const { openDetail, limitNotice } = useAnalysisLimit(() => setSelected(null));
  const [cat, setCat] = useState<(typeof CATEGORIES)[number]>("All");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<FundamentRow | null>(null);
  const [cotPair, setCotPair] = useState("EURUSD");


  const fetchAnalysis = useServerFn(getMarketAnalysis);
  const lastSaved = useRef<string | null>(null);
  const [cached, setCached] = useState<Awaited<ReturnType<typeof getMarketAnalysis>> | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("mm-analysis-v2");
      if (raw) setCached(JSON.parse(raw));
    } catch {}
  }, []);
  const { data, isLoading: qLoading, isFetching, isError } = useQuery({
    queryKey: ["market-analysis"],
    queryFn: async () => {
      const d = await fetchAnalysis();
      try {
        if (d?.fundament?.length && lastSaved.current !== d.updatedAt) {
          lastSaved.current = d.updatedAt;
          setCached(d);
          localStorage.setItem("mm-analysis-v2", JSON.stringify(d));
        }
      } catch {}
      return d;
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: false,
  });

  const live = data?.fundament?.length ? data : cached;
  const refreshFailed = isError || Boolean(data && !data.fundament.length);
  const isLoading = qLoading && !cached;
  const allRows = (live?.fundament?.length ? live.fundament : fundamentScore).map((row) => {
    const whole = (value: number) => Math.round(Math.max(-10, Math.min(10, value)));
    return {
      ...row,
      score: whole(row.score),
      rateScore: whole(row.rateScore),
      inflScore: whole(row.inflScore),
      gdpScore: whole(row.gdpScore),
      cotScore: whole(row.cotScore),
      factors: row.factors?.map((factor) => ({ ...factor, score: whole(factor.score) })),
    };
  });
  const cotRows: MarketAnalysis["cotSummary"] = live?.cotSummary?.length ? live.cotSummary : cotData;
  const cotRow = allRows.find((r) => r.pair === cotPair) ?? allRows[0] ?? null;


  const rows = allRows.filter(
    (r) =>
      r.pair !== "BTCUSD" &&
      (cat === "All" || r.category === cat) &&
      r.pair.toLowerCase().includes(q.trim().toLowerCase()),
  );

  const sections: { title: string; items: FundamentRow[] }[] = [
    { title: "Forex pairs", items: rows.filter((r) => r.category === "Forex") },
    { title: "Commodities", items: rows.filter((r) => r.category === "Commodities") },
    { title: "Indices", items: rows.filter((r) => r.category === "Indices") },
  ];

  const statusLine = isLoading
    ? "Loading real data…"
    : !live
      ? "Data not updated — showing sample values."
      : `Real data · updated ${new Date(live.updatedAt).toLocaleString("en-GB", { timeZone: "Europe/Bratislava" })}${isFetching ? " · refreshing…" : refreshFailed ? " · showing last saved data" : ""}`;

  return (
    <>
      <PageHeader title="AI market analysis" subtitle="Fundamentals · COT · Seasonality" />
      <div className="p-6">
        <div className="mb-4 text-xs">
          <p
            className={`flex items-center gap-2 ${
              isLoading ? "text-muted-foreground" : refreshFailed || !live ? "text-destructive" : "text-success"
            }`}
          >
            <span
              className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                isLoading ? "bg-muted-foreground" : refreshFailed || !live ? "bg-destructive" : "bg-success"
              } animate-pulse`}
            />
            Macro data · {statusLine}
          </p>
        </div>

        {limitNotice}
        <Tabs defaultValue="fundament">
          <TabsList className="h-auto max-w-full flex-wrap justify-start gap-1">
            <TabsTrigger value="fundament">Fundament</TabsTrigger>
            <TabsTrigger value="cot">COT</TabsTrigger>
            <TabsTrigger value="sezonnost">Seasonality</TabsTrigger>
            <TabsTrigger value="bias">Weekly Bias</TabsTrigger>
          </TabsList>

          <TabsContent value="fundament" className="animate-rise mt-5">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCat(c)}
                    className={
                      c === cat
                        ? "scale-[1.04] rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-[0_0_18px_-4px_oklch(0.74_0.16_162/70%)]"
                        : "rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary"
                    }
                >
                  {c}
                </button>
              ))}
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search instrument…"
                className="ml-auto w-44 rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-ring"
              />
            </div>

            <div className="space-y-10">
              {sections.map(
                (s) =>
                  s.items.length > 0 && (
                    <section key={s.title}>
                      <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                        {s.title}
                      </h3>
                      <div className="stagger-children grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {s.items.map((r) => (
                          <RowCard key={r.pair} r={r} onOpen={(row) => openDetail(() => setSelected(row))} />
                        ))}
                      </div>
                    </section>
                  ),
              )}

              <AssetFundamentals openDetail={openDetail} category={cat} search={q} hasMacroResults={rows.length > 0} marketDetails={live?.details} />

              {rows.length === 0 && cat !== "Crypto" && cat !== "Stocks" && cat !== "All" && (
                <p className="text-sm text-muted-foreground">No instrument matches the filter.</p>
              )}
            </div>

            <p className="mt-4 text-xs text-muted-foreground">
              Open an instrument to see its fundamental breakdown and sources.
            </p>

            <InstrumentDetailDialog
              row={selected}
              detail={selected ? (live?.details?.[selected.pair] ?? null) : null}
              onOpenChange={(o) => !o && setSelected(null)}
            />

            <p className="mt-4 text-xs text-muted-foreground">
              The score is the average of sub-ratings for interest rates, inflation, growth and COT positioning — each ranging from −10 (strongly bearish) to +10 (strongly bullish).
            </p>
          </TabsContent>

          <TabsContent value="cot" className="animate-rise mt-5">
            <div className="mb-5 min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">COT data by instrument</span>
                <select
                  value={cotPair}
                  onChange={(e) => setCotPair(e.target.value)}
                  className="ml-auto rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-ring"
                >
                  {allRows.map((r) => (
                    <option key={r.pair} value={r.pair}>
                      {r.pair}
                    </option>
                  ))}
                </select>
              </div>
              {cotRow ? (
                <CotOverview
                  row={cotRow}
                  detail={live?.details?.[cotRow.pair] ?? null}
                  reportDate={live?.cotReportDate}
                />
              ) : null}
            </div>

            <Panel
              title="COT — large player positioning"
              hint={live ? `CFTC report ${live.cotReportDate}` : "Weekly change in net positions"}
            >
              <div className="space-y-4">

                {cotRows.map((c) => (
                  <div key={c.asset} className="rounded-lg border border-border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold">{c.asset}</span>
                      <span className="font-mono text-sm">
                        {c.group === "commercial" ? "Commercial net" : c.group === "noncommercial" ? "Non-commercial net" : "Net"} {c.net.toLocaleString("sk-SK")}
                      </span>
                      <span
                        className={
                          c.change >= 0
                            ? "font-mono text-sm text-success"
                            : "font-mono text-sm text-destructive"
                        }
                      >
                        {c.change >= 0 ? "+" : ""}
                        {c.change.toLocaleString("sk-SK")}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center gap-3">
                      <ScoreBar value={c.extreme} />
                      <span className="w-28 shrink-0 text-right text-xs text-muted-foreground">
                        percentil {c.extreme}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          </TabsContent>

          <TabsContent value="sezonnost" className="animate-rise mt-5">
            <SeasonalityPanel />
          </TabsContent>

          <TabsContent value="bias" className="animate-rise mt-5">
            <BiasPanel instruments={allRows} updatedAt={live?.updatedAt} />
          </TabsContent>


        </Tabs>
      </div>
    </>
  );
}
