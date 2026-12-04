import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import {
  calendarDay,
  calendarWeek,
  CALENDAR_TIME_ZONE,
  eventDay,
  type CalendarEvent,
} from "@/lib/economic-calendar";
import { getNewsFeed } from "@/lib/news.functions";
import type { FundamentRow } from "@/lib/mock-data";

const CCYS = ["USD", "EUR", "GBP", "JPY", "CHF", "AUD", "NZD", "CAD", "CNY"];
const NON_FX: Record<string, string[]> = {
  XAU: ["USD"],
  XAG: ["USD"],
  WTI: ["USD"],
  OIL: ["USD"],
  US: ["USD"],
  SPX: ["USD"],
  NAS: ["USD"],
  DJ: ["USD"],
  GER: ["EUR"],
  DAX: ["EUR"],
  UK: ["GBP"],
  JP: ["JPY"],
  NIK: ["JPY"],
};

export function pairCurrencies(pair: string): string[] {
  const p = pair.toUpperCase();
  const fx = [p.slice(0, 3), p.slice(3, 6)].filter((c) => CCYS.includes(c));
  if (fx.length === 2) return fx;
  for (const [k, v] of Object.entries(NON_FX)) if (p.startsWith(k)) return v;
  return fx.length ? fx : ["USD"];
}

const BANKS: Record<string, string> = {
  USD: "Federal Reserve (Fed)",
  EUR: "European Central Bank (ECB)",
  GBP: "Bank of England (BoE)",
  JPY: "Bank of Japan (BoJ)",
  CHF: "Swiss National Bank (SNB)",
  AUD: "Reserve Bank of Australia (RBA)",
  NZD: "Reserve Bank of New Zealand (RBNZ)",
  CAD: "Bank of Canada (BoC)",
  CNY: "People's Bank of China (PBoC)",
};

function useFeed() {
  const fetchFeed = useServerFn(getNewsFeed);
  return useQuery({ queryKey: ["news-feed"], queryFn: () => fetchFeed(), staleTime: 5 * 60_000 });
}

function thisWeek(events: CalendarEvent[], updatedAt: string) {
  const { start, end } = calendarWeek(calendarDay(new Date(updatedAt)));
  return events.filter((event) => {
    const day = eventDay(event);
    return day >= start && day <= end;
  });
}

export function InstrumentBankReports({ row }: { row: FundamentRow }) {
  const ccys = pairCurrencies(row.pair);
  const { data, isLoading } = useFeed();
  const events = data
    ? thisWeek(data.calendar, data.updatedAt).filter(
        (e) => ccys.includes(e.country) && e.centralBank,
      )
    : [];
  const rateFactors = (row.factors ?? []).filter((f) => /rate|yield/i.test(f.label));
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {ccys.map((c) => (
          <div key={c} className="rounded-lg border border-border p-4">
            <div className="text-xs text-muted-foreground">{c}</div>
            <div className="text-sm font-semibold">{BANKS[c] ?? c}</div>
          </div>
        ))}
      </div>
      {rateFactors.length > 0 && (
        <div className="rounded-lg border border-border p-4">
          <h4 className="mb-3 text-sm font-semibold">Rate factors</h4>
          {rateFactors.map((f) => (
            <div
              key={f.key}
              className="flex justify-between border-b border-border py-2 text-xs last:border-0"
            >
              <span className="text-muted-foreground">{f.label}</span>
              <span className="font-mono">
                {f.value} <span className="text-muted-foreground">· {f.source}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="rounded-lg border border-border p-4">
        <h4 className="mb-3 text-sm font-semibold">Central bank events this week</h4>
        {isLoading ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : events.length ? (
          <EventList events={events} />
        ) : (
          <p className="text-xs text-muted-foreground">
            No published central bank events in this calendar for {ccys.join(" / ")} this week.
          </p>
        )}
      </div>
    </div>
  );
}

function EventList({ events }: { events: CalendarEvent[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-xs [&_td]:px-2 [&_th]:px-2">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-2">Time</th>
            <th>Cur.</th>
            <th>Impact</th>
            <th>Event</th>
            <th>Actual</th>
            <th>Previous</th>
          </tr>
        </thead>
        <tbody>
          {events.map((e) => (
            <tr key={e.id} className="border-t border-border">
              <td className="py-2 font-mono">
                {e.timeConfirmed
                  ? new Date(e.date).toLocaleString("en-GB", {
                      timeZone: CALENDAR_TIME_ZONE,
                      weekday: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : `${e.eventDay} · TBA`}
              </td>
              <td className="font-mono">{e.country}</td>
              <td
                className={
                  e.impact === "High"
                    ? "text-destructive"
                    : e.impact === "Medium"
                      ? "text-primary"
                      : "text-muted-foreground"
                }
              >
                {e.impact}
              </td>
              <td>
                <a
                  href={e.releaseUrl ?? e.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline"
                >
                  {e.title}
                </a>
              </td>
              <td className="font-mono">{e.actual || "—"}</td>
              <td className="font-mono">{e.previous || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function InstrumentCalendar({ row }: { row: FundamentRow }) {
  const ccys = pairCurrencies(row.pair);
  const { data, isLoading, isError } = useFeed();
  const events = data
    ? thisWeek(data.calendar, data.updatedAt).filter((e) => ccys.includes(e.country))
    : [];
  return (
    <div className="rounded-lg border border-border p-4">
      <h4 className="mb-3 text-sm font-semibold">Economic calendar · {ccys.join(" / ")}</h4>
      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : isError ? (
        <p className="text-xs text-destructive">Could not load the calendar.</p>
      ) : events.length ? (
        <EventList events={events} />
      ) : (
        <p className="text-xs text-muted-foreground">
          No published events in this calendar this week.
        </p>
      )}
      <p className="mt-3 text-[11px] text-muted-foreground">
        Official schedules cover USD and CAD. Times shown in Bratislava time.
      </p>
    </div>
  );
}
