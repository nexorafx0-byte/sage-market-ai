import { useState } from "react";
import type { ReactNode } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { InstrumentCalendarBriefing } from "@/components/instrument-calendar-briefing";
import { ScoreBar } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import type { AssetScore } from "@/lib/asset-overall";

const signed = (value: number) => `${value > 0 ? "+" : ""}${Math.round(value * 10) / 10}`;

export function AssetOverall({
  symbol,
  scores,
  stock,
  children,
}: {
  symbol: string;
  scores: AssetScore[];
  stock: boolean;
  children: ReactNode;
}) {
  const [period, setPeriod] = useState<number | null>(null);
  const current = scores.at(-1);
  const bias = !current
    ? "Data unavailable"
    : current.score >= 2
      ? "Long bias"
      : current.score <= -2
        ? "Short bias"
        : "Neutral bias";
  const tone =
    current && current.score >= 2
      ? "text-success"
      : current && current.score <= -2
        ? "text-destructive"
        : "text-muted-foreground";
  const periods = stock
    ? [
        { label: "3 FY", points: 3 },
        { label: "5 FY", points: 5 },
      ]
    : [
        { label: "4 weeks", points: 4 },
        { label: "8 weeks", points: 8 },
      ];
  const points = period === null ? scores : scores.slice(-period);
  const methodology = stock
    ? "At least two comparable annual report metrics are required. Each 2 percentage points of year-over-year change adds 1 point, capped at ±10 per factor. Factors are equally weighted."
    : "The score averages speculative net exposure as a share of futures open interest (1 point per 2 percentage points) and its change since the previous report (1 point per percentage point). Each factor is capped at ±10.";
  return (
    <>
      <div className="grid border-b border-border lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <section className="min-w-0 p-4 sm:p-6">
          <h3 className="text-sm font-semibold">Score history · {symbol}</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {stock ? "Fiscal year end · SEC EDGAR" : "Weekly reports · CFTC futures"}
          </p>
          {points.length ? (
            <div className="mt-3 h-64 sm:h-80">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                  <CartesianGrid
                    vertical={false}
                    stroke="var(--color-border)"
                    strokeDasharray="3 3"
                  />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={20} />
                  <YAxis domain={[-10, 10]} ticks={[-10, -5, 0, 5, 10]} tick={{ fontSize: 10 }} />
                  <ReferenceLine y={0} stroke="var(--color-border)" />
                  <Tooltip
                    formatter={(value: number) => [signed(value), "Score"]}
                    contentStyle={{
                      background: "var(--color-card)",
                      borderColor: "var(--color-border)",
                      borderRadius: 8,
                    }}
                  />
                  <Line
                    dataKey="score"
                    stroke="var(--color-primary)"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-12 text-sm text-muted-foreground">
              Score history requires comparable published data.
            </p>
          )}
          {scores.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                ...periods.filter(({ points }) => points < scores.length),
                { label: "All reports", points: null },
              ].map(({ label, points }) => (
                <Button
                  key={label}
                  size="sm"
                  variant={period === points ? "secondary" : "ghost"}
                  aria-pressed={period === points}
                  onClick={() => setPeriod(points)}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}
        </section>
        <section className="space-y-4 border-t border-border p-4 sm:p-6 lg:border-l lg:border-t-0">
          <h3 className="text-sm font-semibold">Fundamental summary</h3>
          {current && (
            <>
              <div className={`font-mono text-4xl ${tone}`}>
                {signed(current.score)}{" "}
                <span className="text-base text-muted-foreground">/ 10</span>
              </div>
              <ScoreBar value={current.score} max={10} />
            </>
          )}
          <p className={`text-sm font-medium ${tone}`}>
            {bias}
            {current && ` · ${current.date}`}
          </p>
          <dl className="divide-y divide-border">
            {current?.factors.map(({ label, value, score }) => (
              <div key={label} className="flex items-start justify-between gap-3 py-2 text-xs">
                <dt>{label}</dt>
                <dd className="text-right font-mono">
                  {value} · {signed(score)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">{methodology}</p>
        </section>
      </div>
      <div className="grid lg:grid-cols-2">
        <section className="min-w-0 space-y-4 p-4 sm:p-6">{children}</section>
        <section className="min-w-0 space-y-4 border-t border-border p-4 text-xs leading-5 sm:p-6 lg:border-l lg:border-t-0">
          <h3 className="text-sm font-semibold">Market briefing</h3>
          {current ? (
            <>
              <p className="text-muted-foreground">
                {stock
                  ? "The score reflects changes in the company’s published financial results."
                  : "The score reflects speculative positioning in CME futures."}
              </p>
              {[
                {
                  title: "Supports a rise",
                  tone: "text-success",
                  factors: current.factors.filter(({ score }) => score > 0),
                },
                {
                  title: "Supports a fall",
                  tone: "text-destructive",
                  factors: current.factors.filter(({ score }) => score < 0),
                },
              ].map(({ title, tone, factors }) => (
                <div key={title} className="rounded-lg border border-border p-3">
                  <h4 className={`font-semibold ${tone}`}>{title}</h4>
                  <p className="text-muted-foreground">
                    {factors.map(({ label, value }) => `${label} (${value})`).join(", ") ||
                      "No factors in the latest report."}
                  </p>
                </div>
              ))}
            </>
          ) : (
            <p className="text-muted-foreground">
              Waiting for comparable published reports before calculating a bias.
            </p>
          )}
          <InstrumentCalendarBriefing pair="USD" />
        </section>
      </div>
    </>
  );
}
