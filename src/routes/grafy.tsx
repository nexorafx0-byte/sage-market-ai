import { useQuery } from "@tanstack/react-query";
import { createFileRoute, ClientOnly } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Bell, Star, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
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
import { toast } from "sonner";

import { PrivateLiveChart } from "@/components/private-live-chart";
import { ReferenceCandlestickChart } from "@/components/reference-candlestick-chart";
import { PageHeader, Panel } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAlerts, useFavorites } from "@/lib/chart-prefs";
import {
  aggregateReferenceCandles,
  ECB_RATES_URL,
  formatReferenceRate,
  REFERENCE_INSTRUMENTS,
  type ReferencePoint,
  type CandleInterval,
} from "@/lib/reference-charts";
import { getReferenceChart } from "@/lib/reference-charts.functions";

const ranges = [
  { label: "1M", months: 1 },
  { label: "3M", months: 3 },
  { label: "1Y", months: 12 },
  { label: "5Y", months: 60 },
];

export const Route = createFileRoute("/grafy")({
  head: () => ({
    meta: [
      { title: "Forex charts — MARKETMIND" },
      {
        name: "description",
        content: "Daily ECB reference-rate charts, currency pairs and alerts.",
      },
    ],
  }),
  component: ChartsPage,
});

function startDate(end: string, months: number) {
  const date = new Date(`${end}T00:00:00Z`);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString().slice(0, 10);
}

function tickDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    month: "short",
    year: "2-digit",
  });
}

function RateChart({ points }: { points: ReferencePoint[] }) {
  return (
    <div className="h-[clamp(20rem,56vh,42rem)] min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 16, right: 12, bottom: 8, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="date"
            tickFormatter={tickDate}
            stroke="var(--muted-foreground)"
            fontSize={11}
            minTickGap={28}
            tickMargin={10}
          />
          <YAxis
            orientation="right"
            domain={["auto", "auto"]}
            tickFormatter={formatReferenceRate}
            stroke="var(--muted-foreground)"
            fontSize={11}
            width={74}
          />
          <Tooltip
            formatter={(value) => [formatReferenceRate(Number(value)), "Reference rate"]}
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 10,
            }}
            labelStyle={{ color: "var(--foreground)" }}
          />
          <ReferenceLine
            y={points.at(-1)?.rate}
            stroke="var(--primary)"
            strokeDasharray="3 5"
            opacity={0.45}
          />
          <Line
            dataKey="rate"
            type="linear"
            stroke="var(--primary)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function ChartsPage() {
  return <ClientOnly fallback={<p className="p-6 text-sm text-muted-foreground">Loading charts…</p>}><PrivateLiveChart fallback={<ReferenceChartsPage />} /></ClientOnly>;
}

function ReferenceChartsPage() {
  const [id, setId] = useState("EURUSD");
  const [months, setMonths] = useState(3);
  const [chartType, setChartType] = useState<"line" | CandleInterval>("weekly");
  const [alertOpen, setAlertOpen] = useState(false);
  const [threshold, setThreshold] = useState("");
  const [direction, setDirection] = useState<"above" | "below">("above");
  const { favorites, toggle } = useFavorites();
  const { alerts, add, remove, markTriggered } = useAlerts();

  const active = REFERENCE_INSTRUMENTS.find((item) => item.id === id) ?? REFERENCE_INSTRUMENTS[0]!;
  const supportedFavorites = REFERENCE_INSTRUMENTS.filter((item) => favorites.includes(item.id));
  const pending = alerts.filter((alert) => alert.afterObservation && !alert.triggeredAt);
  const watch = [...new Set(pending.map((alert) => alert.instrumentId))]
    .filter((symbol) => REFERENCE_INSTRUMENTS.some((item) => item.id === symbol))
    .sort();
  const fetchChart = useServerFn(getReferenceChart);
  const chart = useQuery({
    queryKey: ["ecb-reference-chart", active.id, watch],
    queryFn: () => fetchChart({ data: { instrument: active.id, watch } }),
    staleTime: 5 * 60_000,
    refetchInterval: 15 * 60_000,
  });

  useEffect(() => {
    if (!chart.data || chart.data.stale) return;
    const hits = alerts.filter((alert) => {
      const current = chart.data.latest[alert.instrumentId];
      if (
        !current ||
        !alert.afterObservation ||
        alert.triggeredAt ||
        current.date <= alert.afterObservation
      ) {
        return false;
      }
      return alert.direction === "above"
        ? current.rate >= alert.price
        : current.rate <= alert.price;
    });
    if (!hits.length) return;
    for (const alert of hits) toast.warning(`Reference-rate alert · ${alert.label}`);
    markTriggered(hits.map((alert) => alert.id));
  }, [alerts, chart.data, markTriggered]);

  const last = chart.data?.points.at(-1);
  const cutoff = last ? startDate(last.date, months) : "";
  const visible = chart.data?.points.filter((point) => point.date >= cutoff) ?? [];
  const candles =
    chartType === "line"
      ? []
      : aggregateReferenceCandles(chart.data?.points ?? [], chartType).filter(
          (candle) => candle.lastObservation >= cutoff,
        );
  const previous = chart.data?.points.at(-2);
  const change = last && previous ? (last.rate / previous.rate - 1) * 100 : null;

  function submitAlert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const price = Number(threshold.replace(",", "."));
    if (!Number.isFinite(price) || price <= 0 || !last) {
      toast.error("Enter a valid positive reference rate.");
      return;
    }
    add({
      instrumentId: active.id,
      label: active.label,
      direction,
      price,
      afterObservation: last.date,
    });
    setThreshold("");
    toast.success(`Alert saved · ${active.label}`);
  }

  return (
    <>
      <PageHeader title="Charts" subtitle="Market charts and daily reference rates" />
      <div className="min-w-0 space-y-4 p-3 sm:p-6">
        <Panel title={active.label} hint={last ? `Observation: ${last.date}` : undefined}>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <select
              aria-label="Currency pair"
              value={id}
              onChange={(event) => setId(event.target.value)}
              className="h-9 rounded-md border border-border bg-card px-2 text-sm font-medium"
            >
              {[...new Set(REFERENCE_INSTRUMENTS.map((item) => item.group))].map((group) => (
                <optgroup key={group} label={group}>
                  {REFERENCE_INSTRUMENTS.filter((item) => item.group === group).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Favourite pair"
              aria-pressed={favorites.includes(active.id)}
              onClick={() => toggle(active.id)}
            >
              <Star className={favorites.includes(active.id) ? "fill-primary text-primary" : ""} />
            </Button>
            <div className="flex items-center gap-1" role="group" aria-label="Chart range">
              {ranges.map((range) => (
                <Button
                  key={range.label}
                  size="sm"
                  variant={months === range.months ? "secondary" : "ghost"}
                  aria-pressed={months === range.months}
                  onClick={() => setMonths(range.months)}
                >
                  {range.label}
                </Button>
              ))}
            </div>
            <select
              aria-label="Chart type"
              value={chartType}
              onChange={(event) => {
                const value = event.target.value;
                if (value === "line" || value === "weekly" || value === "monthly")
                  setChartType(value);
              }}
              className="h-9 rounded-md border border-border bg-card px-2 text-sm font-medium"
            >
              <option value="weekly">Weekly candles</option>
              <option value="monthly">Monthly candles</option>
              <option value="line">Daily line</option>
            </select>
            <Button
              size="sm"
              variant="outline"
              aria-expanded={alertOpen}
              className="sm:ml-auto"
              onClick={() => setAlertOpen(!alertOpen)}
            >
              <Bell /> Alerts {pending.length > 0 && `(${pending.length})`}
            </Button>
          </div>
          {supportedFavorites.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-1" role="group" aria-label="Favourite pairs">
              {supportedFavorites.map((item) => (
                <Button
                  key={item.id}
                  size="sm"
                  variant={item.id === id ? "secondary" : "ghost"}
                  onClick={() => setId(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          )}
          {alertOpen && (
            <div className="mb-4 rounded-lg border border-border p-3">
              <form onSubmit={submitAlert} className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Alert direction"
                  value={direction}
                  onChange={(event) =>
                    setDirection(event.target.value === "above" ? "above" : "below")
                  }
                  className="h-9 rounded-md border border-border bg-card px-2 text-sm"
                >
                  <option value="above">At or above</option>
                  <option value="below">At or below</option>
                </select>
                <Input
                  aria-label="Reference-rate threshold"
                  inputMode="decimal"
                  placeholder="Reference rate"
                  value={threshold}
                  onChange={(event) => setThreshold(event.target.value)}
                  className="w-36"
                />
                <Button size="sm" type="submit" disabled={!last || chart.data?.stale}>
                  Add alert
                </Button>
              </form>
              <p className="mt-2 text-xs text-muted-foreground">
                Alerts use new ECB daily observations while Charts is open.
              </p>
              <ul className="mt-2 space-y-1">
                {alerts.map((alert) => (
                  <li key={alert.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {alert.label} {alert.direction === "above" ? "≥" : "≤"}{" "}
                      {formatReferenceRate(alert.price)}
                      <small className="ml-2 text-muted-foreground">
                        {alert.triggeredAt
                          ? "Triggered"
                          : alert.afterObservation
                            ? "Waiting for a new daily rate"
                            : "Paused · recreate for ECB rates"}
                      </small>
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete alert for ${alert.label}`}
                      onClick={() => remove(alert.id)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {last && (
            <div className="flex flex-wrap items-baseline gap-3">
              <strong className="font-mono text-3xl">{formatReferenceRate(last.rate)}</strong>
              {change !== null && (
                <span className="font-mono text-sm text-muted-foreground">
                  {change >= 0 ? "+" : ""}
                  {change.toFixed(2)}%
                </span>
              )}
              {chart.data?.stale && (
                <span className="text-sm text-muted-foreground">
                  Refresh unavailable · showing saved observations
                </span>
              )}
            </div>
          )}
          <ClientOnly
            fallback={
              <p className="py-24 text-center text-sm text-muted-foreground">
                Loading reference rates…
              </p>
            }
          >
            {visible.length > 0 ? (
              chartType === "line" ? (
                <RateChart points={visible} />
              ) : (
                <ReferenceCandlestickChart candles={candles} />
              )
            ) : (
              <div className="flex min-h-64 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
                <p>
                  {chart.isPending
                    ? "Loading reference rates…"
                    : "Reference rates are currently unavailable."}
                </p>
                {!chart.isPending && (
                  <Button size="sm" variant="outline" onClick={() => void chart.refetch()}>
                    Retry
                  </Button>
                )}
              </div>
            )}
          </ClientOnly>
          {chartType !== "line" && (
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              {chartType === "weekly" ? "Weekly" : "Monthly"} candles summarize published daily
              reference rates. Each candle uses the first, highest, lowest and latest observation in
              the period.
            </p>
          )}
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Source:{" "}
            <a href={ECB_RATES_URL} target="_blank" rel="noreferrer" className="underline">
              European Central Bank · free daily reference rates
            </a>
            .{" "}
            {active.id.startsWith("EUR")
              ? "Rates are published on working days for information purposes."
              : "MARKETMIND calculates this pair from same-day ECB euro reference rates."}
          </p>
        </Panel>
      </div>
    </>
  );
}


