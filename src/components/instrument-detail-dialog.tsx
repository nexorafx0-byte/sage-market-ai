import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CotOverview } from "@/components/cot-overview";
import { InstrumentBankReports, InstrumentCalendar, pairCurrencies, useInstrumentCalendarFeed } from "@/components/instrument-extra-tabs";
import { SeasonalityPanel } from "@/components/seasonality-panel";
import { ArrowLeft, Activity } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ScoreBar } from "@/components/page-shell";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { COT_GROUPS, cotCurrencyPanels, cotHistory, macroSources } from "@/lib/instrument-detail";
import type { CotGroup } from "@/lib/instrument-detail";
import type { InstrumentDetailReal } from "@/lib/market-types";
import type { FundamentRow } from "@/lib/mock-data";
import { scoreHistory } from "@/lib/score-history";
import { CALENDAR_TIME_ZONE, eventDay, type CalendarEvent } from "@/lib/economic-calendar";
import { explainBiasFactor, instrumentBiasSummary, pairEventBrief, positioningChange } from "@/lib/instrument-bias-summary";

function ScoreHistoryChart({ pair, score }: { pair: string; score: number }) {
  const [period, setPeriod] = useState(365);
  const points = scoreHistory(pair, score, 365).map((p) => {
    const d = new Date();
    d.setDate(d.getDate() + p.day);
    return {
      ...p,
      score: Math.round(Math.max(-10, Math.min(10, p.score))),
      label: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" }),
      month: d.toLocaleDateString("en-GB", { month: "short" }),
    };
  }).slice(-period);
  const values = points.map((point) => point.score);
  const high = Math.max(...values);
  const low = Math.min(...values);
  const zero = high <= 0 ? 0 : low >= 0 ? 1 : high / (high - low);
  const monthTicks = points.filter((p, i) => i === 0 || p.month !== points[i - 1].month).map((p) => p.label);

  return (
    <section className="min-w-0 p-4 sm:p-6">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">
          Score <span className="font-mono text-muted-foreground">{pair}</span>{" "}
          <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">
            now {score > 0 ? "+" : ""}
            {Math.round(Math.max(-10, Math.min(10, score)))}
          </span>
        </h3>
        <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">
          Sample data
        </span>
      </div>
      <div className="h-[320px] sm:h-[380px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
            <defs>
              <linearGradient id="score-hist-stroke" x1="0" y1="0" x2="0" y2="1">
                <stop offset={zero} stopColor="var(--color-success)" />
                <stop offset={zero} stopColor="var(--color-destructive)" />
              </linearGradient>
              <linearGradient id="score-hist-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset={0} stopColor="var(--color-success)" stopOpacity={0.35} />
                <stop offset={zero} stopColor="var(--color-success)" stopOpacity={0.08} />
                <stop offset={zero} stopColor="var(--color-destructive)" stopOpacity={0.08} />
                <stop offset={1} stopColor="var(--color-destructive)" stopOpacity={0.35} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
            <XAxis
              dataKey="label"
              ticks={monthTicks}
              tickFormatter={(l: string) => l.split(" ")[1] ?? l}
              tick={{ fontSize: 10 }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis domain={[-10, 10]} ticks={[-10, -5, 0, 5, 10]} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
            <ReferenceLine y={0} stroke="var(--color-border)" />
            <Tooltip
              formatter={(v: number) => [`${v > 0 ? "+" : ""}${Math.round(v)}`, "Score"]}
              contentStyle={{
                borderRadius: 8,
                border: "1px solid var(--color-border)",
                background: "var(--color-card)",
                fontSize: 12,
              }}
            />
            <Area
              type="monotone"
              dataKey="score"
              baseValue={0}
              stroke="url(#score-hist-stroke)"
              strokeWidth={1.8}
              fill="url(#score-hist-fill)"
              dot={false}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <span className="mr-2 text-xs text-muted-foreground">Time period</span>
        {[{ label: "1m", days: 30 }, { label: "3m", days: 90 }, { label: "6m", days: 180 }, { label: "1y", days: 365 }].map((item) => (
          <Button key={item.label} size="sm" variant={period === item.days ? "default" : "ghost"} aria-pressed={period === item.days} onClick={() => setPeriod(item.days)}>{item.label}</Button>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">Fundamental score · −10 / +10</span>
      </div>
    </section>
  );
}


const nf = (n: number) => n.toLocaleString("sk-SK");

function CotSection({
  row,
  group,
  label,
  desc,
  source,
  real,
}: {
  row: FundamentRow;
  group: CotGroup;
  label: string;
  desc: string;
  source: string;
  real?: InstrumentDetailReal | null;
}) {
  const realWeeks = real?.cot?.[group];
  const weeks = realWeeks && realWeeks.length > 0 ? realWeeks : cotHistory(row, group);
  const latest = weeks[0];
  const longEntry = Math.max(0, latest.longChange);
  const longExit = Math.abs(Math.min(0, latest.longChange));
  const shortEntry = Math.max(0, latest.shortChange);
  const shortExit = Math.abs(Math.min(0, latest.shortChange));


  const pie = [
    { name: "Long vstup", value: longEntry, color: "var(--color-success)" },
    { name: "Short vstup", value: shortEntry, color: "var(--color-success)" },
    { name: "Long exit", value: longExit, color: "var(--color-destructive)" },
    { name: "Short exit", value: shortExit, color: "var(--color-destructive)" },
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">{desc}</p>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full border-collapse text-right font-mono text-xs">
          <thead>
            <tr className="bg-secondary text-muted-foreground">
              <th className="px-3 py-2 text-left font-medium">Date</th>
              <th className="px-3 py-2 font-medium">Long zmena</th>
              <th className="px-3 py-2 font-medium">% Long</th>
              <th className="px-3 py-2 font-medium">Long OI</th>
              <th className="px-3 py-2 font-medium">Open Interest</th>
              <th className="px-3 py-2 font-medium">Short OI</th>
              <th className="px-3 py-2 font-medium">% Short</th>
              <th className="px-3 py-2 font-medium">Short zmena</th>
              <th className="px-3 py-2 font-medium">Netto</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.date} className="border-t border-border">
                <td className="px-3 py-2 text-left">{w.date}</td>
                <td
                  className={`px-3 py-2 ${w.longChange >= 0 ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}
                >
                  {w.longChange >= 0 ? "+" : ""}
                  {nf(w.longChange)}
                </td>
                <td className="bg-success/5 px-3 py-2">{w.longPct.toFixed(2)} %</td>
                <td className="bg-success/5 px-3 py-2">{nf(w.longOi)}</td>
                <td className="px-3 py-2">{nf(w.openInterest)}</td>
                <td className="bg-destructive/5 px-3 py-2">{nf(w.shortOi)}</td>
                <td className="bg-destructive/5 px-3 py-2">{w.shortPct.toFixed(2)} %</td>
                <td
                  className={`px-3 py-2 ${w.shortChange >= 0 ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}
                >
                  {w.shortChange >= 0 ? "+" : ""}
                  {nf(w.shortChange)}
                </td>
                <td className={`px-3 py-2 ${w.net >= 0 ? "text-success" : "text-destructive"}`}>
                  {nf(w.net)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">Source: {source} · weekly data.</p>

      <div className="rounded-lg border border-border p-4">
        <h4 className="mb-2 text-sm font-semibold">
          {label} — weekly position changes ({latest.date})
        </h4>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pie}
                dataKey="value"
                nameKey="name"
                innerRadius={55}
                outerRadius={95}
                paddingAngle={2}
                label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(1)} %`}
              >
                {pie.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                formatter={(v: number) => nf(v)}
                contentStyle={{
                  borderRadius: 12,
                  border: "1px solid var(--color-border)",
                  background: "var(--color-card)",
                  fontSize: 12,
                }}
              />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function InstrumentFactors({ factors }: { factors: NonNullable<FundamentRow["factors"]> }) {
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-3" aria-label="Fundamental factors">
      {factors.map((factor) => {
        const unavailable = /^n\/a/i.test(factor.value);
         const score = unavailable ? null : Math.round(Math.max(-10, Math.min(10, factor.score)));
        return (
          <div key={factor.key} className="min-w-0 border-b border-border/50 pb-2">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words text-[11px] leading-4 text-muted-foreground">{factor.label}</span>
              <span aria-label={score == null ? "No data" : `Score ${score}`} className={`flex h-5 min-w-6 shrink-0 items-center justify-center rounded-sm bg-secondary px-1 font-mono text-[10px] ${score == null || score === 0 ? "text-muted-foreground" : score > 0 ? "text-success" : "text-destructive"}`}>{score == null ? "—" : score}</span>
            </div>
            <p className="mt-1 break-words font-mono text-[10px] leading-4">{factor.value}</p>
            <p className="break-words text-[9px] leading-3 text-muted-foreground">{factor.source}</p>
          </div>
        );
      })}
    </div>
  );
}

const briefingDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const briefingTime = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", timeZone: CALENDAR_TIME_ZONE,
});

function CalendarBrief({ events, empty, past = false }: { events: CalendarEvent[]; empty: string; past?: boolean }) {
  if (!events.length) return <p className="text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-1.5">
      {events.map((event) => (
        <li key={event.id}>
          <span className="text-muted-foreground">
            {briefingDate.format(new Date(`${eventDay(event)}T12:00:00Z`))}
            {event.timeConfirmed && ` · ${briefingTime.format(new Date(event.date))}`} · {event.country}
          </span>{" "}
          <a href={event.releaseUrl ?? event.sourceUrl} target="_blank" rel="noreferrer" className="font-medium hover:underline">{event.title}</a>
          {event.actual ? (
            <span className="text-muted-foreground">{` · Reported ${event.actual}${event.previous ? `, previous ${event.previous}` : ""}`}</span>
          ) : past && <span className="text-muted-foreground"> · Result unavailable</span>}
        </li>
      ))}
    </ul>
  );
}

function InstrumentBiasSummary({ row, isReal, factors, detail }: {
  row: FundamentRow;
  isReal: boolean;
  factors: NonNullable<FundamentRow["factors"]>;
  detail?: InstrumentDetailReal | null;
}) {
  const summary = instrumentBiasSummary(row, factors);
  const tone = summary.bias === "Long bias" ? "text-success" : summary.bias === "Short bias" ? "text-destructive" : "text-muted-foreground";
  const currencies = pairCurrencies(row.pair);
  const { data: calendar, isPending, isError } = useInstrumentCalendarFeed();
  const events = calendar ? pairEventBrief(calendar.calendar, currencies, calendar.updatedAt) : null;
  const sources = calendar?.calendarSources.filter(({ currency }) => currencies.includes(currency)) ?? [];
  const sourcesUnavailable = isError || (sources.length > 0 && sources.every(({ available }) => !available));
  const positioning = detail ? cotCurrencyPanels(row, detail).flatMap(({ currency, cot }) => {
    const latest = positioningChange(cot.noncommercial);
    return latest ? [{ currency, ...latest }] : [];
  }) : [];
  const marketContext = factors.filter((factor) => ["trend", "season"].includes(factor.key) && !/^n\/a/i.test(factor.value));
  const describe = (items: typeof summary.support) => items.map((item) => `${item.label} (${item.value})`).join(", ");

  return (
    <section className="min-w-0 space-y-4 border-t border-border p-4 text-xs leading-5 sm:p-5 lg:border-l lg:border-t-0" aria-label="Market briefing">
      <div>
        <div className="flex flex-wrap items-baseline gap-2">
          <h3 className="text-sm font-semibold">Market briefing</h3>
          <span className={`font-semibold ${tone}`}>{summary.bias}</span>
          {!isReal && <span className="text-warning">Sample fundamentals</span>}
        </div>
        <p className="mt-1 text-muted-foreground">{summary.explanation}</p>
      </div>
      {(summary.support.length > 0 || summary.pressure.length > 0) && (
        <div className="space-y-3">
          {[
            { title: "Why the pair could fall", factors: summary.pressure, tone: "text-destructive" },
            { title: "Why the pair could rise", factors: summary.support, tone: "text-success" },
          ].map(({ title, factors, tone }) => {
            const [lead, ...others] = factors;
            if (!lead) return null;
            return (
              <div key={title} className="rounded-lg border border-border bg-card/60 p-3">
                <h4 className={`mb-1 font-semibold ${tone}`}>{title}</h4>
                <p className="text-muted-foreground">
                  <span className="font-medium text-foreground">{lead.label}</span>{" "}
                  ({lead.value}). {explainBiasFactor(row, lead)}
                </p>
                {others.length > 0 && <p className="mt-1 text-muted-foreground">Other factors: {describe(others)}.</p>}
              </div>
            );
          })}
        </div>
      )}
      {marketContext.length > 0 && (
        <div>
          <h4 className="mb-1 font-semibold">Trend and seasonality</h4>
          <p className="text-muted-foreground">{describe(marketContext)}. Seasonality describes historical averages.</p>
        </div>
      )}
      <div>
        <h4 className="mb-1 font-semibold">Latest CFTC positioning</h4>
        {positioning.length ? (
          <ul className="space-y-1 text-muted-foreground">
            {positioning.map(({ currency, date, net, change }) => (
              <li key={currency}>
                <span className="font-medium text-foreground">{currency}</span> · {date} ·
                Large speculators were {net === 0 ? "net flat" : `net ${net > 0 ? "long" : "short"} by ${Math.abs(net).toLocaleString("en-GB")} contracts`}.
                {change !== null && ` Net position ${change === 0 ? "was unchanged" : `${change > 0 ? "rose" : "fell"} by ${Math.abs(change).toLocaleString("en-GB")} contracts`} from the previous report.`}
              </li>
            ))}
          </ul>
        ) : <p className="text-muted-foreground">Published positioning is unavailable for this instrument.</p>}
      </div>
      <div>
        <h4 className="mb-1 font-semibold">Recent economic releases</h4>
        {isPending ? <p className="text-muted-foreground">Loading the official calendar…</p> : (
          <CalendarBrief past events={events?.recent ?? []} empty={sourcesUnavailable ? "Official schedules could not be refreshed." : "No recent high- or medium-impact events in the available calendar."} />
        )}
      </div>
      <div>
        <h4 className="mb-1 font-semibold">Upcoming events · Bratislava time</h4>
        {!isPending && <CalendarBrief events={events?.upcoming ?? []} empty={sourcesUnavailable ? "Official schedules could not be refreshed." : "No upcoming high- or medium-impact events in the available calendar."} />}
      </div>
    </section>
  );
}

export function InstrumentDetailDialog({
  row,
  detail,
  onOpenChange,
}: {
  row: FundamentRow | null;
  detail?: InstrumentDetailReal | null;
  onOpenChange: (open: boolean) => void;
}) {
  if (!row) return null;
  const sources = detail?.macro?.length ? detail.macro : macroSources(row);
  const isReal = !!detail?.macro?.length;
  const factors = row.factors?.length ? row.factors : sources.map((source) => ({ ...source, key: source.label }));

  return (
    <Dialog open={!!row} onOpenChange={onOpenChange}>
      <DialogContent className="inset-0 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:rounded-none">
        <DialogHeader className="shrink-0 border-b border-border bg-background px-4 py-4 pr-14 sm:px-6 sm:pr-16">
          <div className="flex flex-wrap items-center gap-3 sm:gap-6">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}><ArrowLeft />Back</Button>
            <Activity className="hidden h-6 w-6 text-primary sm:block" />
          <DialogTitle className="font-mono text-xl sm:text-2xl">
            {row.pair} · {row.bias} ({row.score > 0 ? "+" : ""}
             {Math.round(Math.max(-10, Math.min(10, row.score)))})
          </DialogTitle>
          <span className="ml-auto hidden text-xs font-semibold tracking-wider text-primary sm:block">MARKETMIND</span>
          </div>
          <DialogDescription className="sr-only">
            {isReal
              ? "Real data: FRED (rates, prices), World Bank (inflation, GDP) and CFTC COT (Non-Commercial, Commercial, Retail)."
              : "Breakdown of macroeconomic data and COT positioning (Non-Commercial, Commercial, Retail)."}
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="overall" className="flex min-h-0 flex-1 flex-col">
          <div className="min-w-0 shrink-0 overflow-x-auto border-b border-border px-4 py-2 sm:px-6">
            <TabsList className="w-max">
              <TabsTrigger value="overall">Overall</TabsTrigger>
              <TabsTrigger value="cot">COT</TabsTrigger>
              <TabsTrigger value="seasonality">Seasonality</TabsTrigger>
              <TabsTrigger value="bank">Bank reports</TabsTrigger>
              <TabsTrigger value="calendar">News &amp; calendar</TabsTrigger>
            </TabsList>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <TabsContent value="overall" className="m-0">
            <div className="grid border-b border-border lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
              <ScoreHistoryChart pair={row.pair} score={row.score} />
              <section className="border-t border-border p-4 sm:p-6 lg:border-t-0 lg:border-l">
                <h3 className="mb-6 text-sm font-semibold">Fundamental summary <span className="font-mono text-muted-foreground">{row.pair}</span></h3>
                <p className={`font-mono text-4xl ${row.score >= 0 ? "text-success" : "text-destructive"}`}>{row.score > 0 ? "+" : ""}{Math.round(row.score)}<span className="text-base text-muted-foreground"> / 10</span></p>
                <p className="mt-2 text-sm font-medium">{row.bias}</p>
                <div className="my-5"><ScoreBar value={row.score} max={10} /></div>
                <div className="space-y-3">
                  {(row.factors?.length ? row.factors.filter((f) => !/^n\/a/i.test(f.value)).slice().sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 4) : sources).slice(0, 4).map((f) => (
                    <div key={f.label} className="flex items-start justify-between gap-4 border-b border-border pb-3 text-xs">
                      <span className="text-muted-foreground">{f.label}</span><span className="text-right font-mono">{f.value}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-5 text-[11px] leading-5 text-muted-foreground">{isReal ? "Current factors from published market sources." : "Sample macro values — live data unavailable."} Historical score curve is illustrative, not recorded daily fundamentals.</p>
              </section>
            </div>
            <div className="grid border-b border-border lg:grid-cols-[minmax(300px,440px)_minmax(0,1fr)]">
            <section className="min-w-0 p-4 sm:p-5">
            <h3 className="mb-4 text-sm font-semibold">Score overview <span className="font-mono text-muted-foreground">{row.pair}</span></h3>

          <InstrumentFactors factors={factors} />
            </section>
            <InstrumentBiasSummary row={row} isReal={isReal} factors={factors} detail={detail} />
            </div>

          </TabsContent>
          <TabsContent value="cot" className="m-0 p-4 sm:p-6">
            <CotOverview row={row} detail={detail} />
          </TabsContent>

          <TabsContent value="seasonality" className="m-0 p-4 sm:p-6">
            <SeasonalityPanel key={row.pair} initialSymbol={row.pair} />
          </TabsContent>
          <TabsContent value="bank" className="m-0 p-4 sm:p-6">
            <InstrumentBankReports row={row} />
          </TabsContent>
          <TabsContent value="calendar" className="m-0 p-4 sm:p-6">
            <InstrumentCalendar row={row} />
          </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
