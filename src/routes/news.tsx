import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { EventAi } from "@/components/event-ai";
import { PageHeader, Panel } from "@/components/page-shell";
import { Input } from "@/components/ui/input";
import {
  addCalendarDays,
  calendarDay,
  calendarWeek,
  CALENDAR_TIME_ZONE,
  eventDay,
} from "@/lib/economic-calendar";
import { getNewsFeed } from "@/lib/news.functions";
import { cn } from "@/lib/utils";

const newsQueryOptions = queryOptions({
  queryKey: ["news-feed"],
  queryFn: () => getNewsFeed(),
  staleTime: 60_000,
  refetchInterval: 60_000,
});

export const Route = createFileRoute("/news")({
  head: () => ({
    meta: [
      { title: "Forex news & economic calendar — MARKETMIND" },
      {
        name: "description",
        content: "Official economic release schedules with impact filters and market headlines.",
      },
      { property: "og:title", content: "Forex news & economic calendar" },
      {
        property: "og:description",
        content: "Every high-impact release and market headline in one feed.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(newsQueryOptions),
  component: NewsPage,
  errorComponent: () => (
    <div className="p-6 text-sm text-muted-foreground">News feed is temporarily unavailable.</div>
  ),
  notFoundComponent: () => <div className="p-6 text-sm text-muted-foreground">Not found.</div>,
});

const IMPACTS = ["All", "High", "Medium", "Low"] as const;

function impactClass(impact: string) {
  const i = impact.toLowerCase();
  if (i === "high") return "bg-destructive/15 text-destructive border-destructive/30";
  if (i === "medium") return "bg-warning/15 text-warning border-warning/30";
  if (i === "holiday") return "bg-muted text-muted-foreground border-border";
  return "bg-primary/10 text-primary border-primary/25";
}

const TIME_ZONES = [
  ["Europe/Bratislava", "Bratislava"],
  ["UTC", "UTC"],
  ["America/New_York", "New York"],
  ["Asia/Tokyo", "Tokyo"],
] as const;

function dayLabel(day: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(new Date(`${day}T12:00:00Z`));
}

function NewsPage() {
  const { data } = useSuspenseQuery(newsQueryOptions);
  const [impact, setImpact] = useState<(typeof IMPACTS)[number]>("All");
  const [currency, setCurrency] = useState("All");
  const [search, setSearch] = useState("");
  const [horizon, setHorizon] = useState("week");
  const [timeZone, setTimeZone] = useState(CALENDAR_TIME_ZONE);
  const today = calendarDay(new Date(data.updatedAt), timeZone);

  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  });

  const currencies = useMemo(() => {
    const set = new Set(data.calendarSources.map((source) => source.currency));
    return ["All", ...Array.from(set).sort()];
  }, [data.calendarSources]);

  const events = useMemo(() => {
    const q = search.trim().toLowerCase();
    const { start, end } =
      horizon === "week"
        ? calendarWeek(today)
        : { start: today, end: addCalendarDays(today, Number(horizon) - 1) };
    return data.calendar.filter((e) => {
      const day = eventDay(e, timeZone);
      if (day < start || day > end) return false;
      if (impact !== "All" && e.impact.toLowerCase() !== impact.toLowerCase()) return false;
      if (currency !== "All" && e.country !== currency) return false;
      if (q && !e.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.calendar, impact, currency, search, horizon, today, timeZone]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof events>();
    for (const e of events) {
      const key = eventDay(e, timeZone);
      const list = map.get(key) ?? [];
      list.push(e);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [events, timeZone]);

  const headlines = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data.news;
    return data.news.filter((n) => n.title.toLowerCase().includes(q));
  }, [data.news, search]);

  return (
    <>
      <PageHeader
        title="News & economic calendar"
        subtitle="Official economic releases and market headlines"
      />
      <div className="grid grid-cols-1 gap-5 p-3 sm:p-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Panel
            title="Economic calendar"
            hint={`${events.length} events · USD and CAD coverage`}
            action={
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search events & news"
                aria-label="Search events and news"
                className="h-8 w-32 sm:w-48"
              />
            }
          >
            <div className="mb-3 flex flex-wrap gap-3 text-xs">
              {data.calendarSources.map((source) => (
                <a
                  key={source.url}
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-muted-foreground underline"
                >
                  {source.name}
                  {source.available ? "" : " (refresh unavailable)"}
                </a>
              ))}
            </div>
            <div className="mb-4 flex flex-wrap gap-2">
              <select
                aria-label="Calendar date range"
                value={horizon}
                onChange={(e) => setHorizon(e.target.value)}
                className="rounded-md border border-border bg-card px-2 py-1 text-xs"
              >
                <option value="1">Today</option>
                <option value="week">This week</option>
                <option value="7">Next 7 days</option>
                <option value="30">Next 30 days</option>
              </select>
              <select
                aria-label="Calendar time zone"
                value={timeZone}
                onChange={(e) => setTimeZone(e.target.value)}
                className="rounded-md border border-border bg-card px-2 py-1 text-xs"
              >
                {TIME_ZONES.map(([zone, label]) => (
                  <option key={zone} value={zone}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {IMPACTS.map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={impact === i}
                  onClick={() => setImpact(i)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium",
                    impact === i
                      ? "border-primary/50 bg-primary/15 text-primary"
                      : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {i} impact
                </button>
              ))}
              <select
                value={currency}
                aria-label="Currency"
                onChange={(e) => setCurrency(e.target.value)}
                className="ml-auto rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground"
              >
                {currencies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {grouped.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {data.calendarSources.every((source) => !source.available)
                  ? "Official schedules are temporarily unavailable."
                  : "No events match these filters."}
              </p>
            )}

            <div className="space-y-6">
              {grouped.map(([day, list]) => (
                <div key={dayLabel(day)} className="animate-rise">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-primary">
                    {dayLabel(day)}
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full min-w-[35rem] text-sm">
                      <thead className="bg-secondary/40 text-xs uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 text-left">Time</th>
                          <th className="px-3 py-2 text-left">Cur.</th>
                          <th className="px-3 py-2 text-left">Event</th>
                          <th className="px-3 py-2 text-left">Impact</th>
                          <th className="px-3 py-2 text-right">Actual</th>
                          <th className="px-3 py-2 text-right">Previous</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.map((e) => (
                          <tr
                            key={e.id}
                            className="border-t border-border transition-colors hover:bg-secondary/30"
                          >
                            <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-muted-foreground">
                              {e.timeConfirmed ? clock.format(new Date(e.date)) : "TBA"}
                            </td>
                            <td className="px-3 py-2 font-semibold">{e.country}</td>
                            <td className="px-3 py-2">
                              <a
                                href={e.releaseUrl ?? e.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="hover:underline"
                              >
                                {e.title}
                              </a>
                              <EventAi event={e} />
                              {e.referencePeriod && (
                                <p className="text-xs text-muted-foreground">{e.referencePeriod}</p>
                              )}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={cn(
                                  "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                                  impactClass(e.impact),
                                )}
                              >
                                {e.impact}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-xs">
                              {e.actual || "—"}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-xs text-muted-foreground">
                              {e.previous || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <Panel title="Market headlines" hint={`${headlines.length} stories · live feeds`}>
          <div className="max-h-[75vh] space-y-3 overflow-y-auto pr-1">
            {headlines.map((n) => (
              <a
                key={n.id}
                href={n.link}
                target="_blank"
                rel="noopener noreferrer"
                className="card-luxe block rounded-lg border border-border bg-card p-3"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 font-medium text-primary">
                    {n.source}
                  </span>
                  <span>
                    {n.pubDate
                      ? new Date(n.pubDate).toLocaleString("en-GB", {
                          timeZone,
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : ""}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-medium leading-snug text-foreground">{n.title}</p>
              </a>
            ))}
            {headlines.length === 0 && (
              <p className="text-sm text-muted-foreground">No headlines right now.</p>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}
