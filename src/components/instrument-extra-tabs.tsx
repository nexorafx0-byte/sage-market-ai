import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import {
  calendarDay,
  calendarEventsInRange,
  calendarMonth,
  calendarWeek,
  CALENDAR_TIME_ZONE,
  eventDay,
  type CalendarEvent,
} from "@/lib/economic-calendar";
import { EventAi } from "@/components/event-ai";
import { getNewsFeed } from "@/lib/news.functions";
import type { FundamentRow } from "@/lib/mock-data";

const CCYS = [
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "CHF",
  "AUD",
  "NZD",
  "CAD",
  "CNY",
  "MXN",
  "ZAR",
  "SEK",
  "NOK",
  "TRY",
  "PLN",
];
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
  const p = pair.toUpperCase().replace(/[/\s-]/g, "");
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

export function useInstrumentCalendarFeed() {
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

export function InstrumentBankReports({ row }: { row: Pick<FundamentRow, "pair" | "factors"> }) {
  const ccys = pairCurrencies(row.pair);
  const { data, isLoading } = useInstrumentCalendarFeed();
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

const eventDateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "short",
  day: "numeric",
  month: "short",
});
const eventTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: CALENDAR_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

function EventList({
  events,
  includeAi = false,
}: {
  events: CalendarEvent[];
  includeAi?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-xs [&_td]:px-2 [&_th]:px-2">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-2">Date</th>
            <th>Time</th>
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
              <td className="py-2 font-mono whitespace-nowrap">
                {eventDateFormatter.format(new Date(`${eventDay(e)}T12:00:00Z`))}
              </td>
              <td className="font-mono whitespace-nowrap">
                {e.timeConfirmed ? eventTimeFormatter.format(new Date(e.date)) : "TBA"}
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
                {includeAi && <EventAi event={e} />}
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

export function InstrumentCalendar({ row }: { row: Pick<FundamentRow, "pair"> }) {
  const ccys = pairCurrencies(row.pair);
  const { data, isLoading, isError } = useInstrumentCalendarFeed();
  const month = data ? calendarMonth(calendarDay(new Date(data.updatedAt))) : null;
  const events = data && month ? calendarEventsInRange(data.calendar, month, ccys) : [];
  const sources = data?.calendarSources.filter((source) => ccys.includes(source.currency)) ?? [];
  const unsupported = data
    ? ccys.filter((currency) => !sources.some((source) => source.currency === currency))
    : [];
  const unavailable = sources.filter((source) => !source.available);
  const monthLabel = month
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "UTC",
        month: "long",
        year: "numeric",
      }).format(new Date(`${month.start}T12:00:00Z`))
    : null;

  return (
    <section className="rounded-lg border border-border p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold">Economic calendar · {ccys.join(" / ")}</h4>
        {monthLabel && (
          <span className="text-sm text-muted-foreground">
            {monthLabel} · {events.length} events
          </span>
        )}
      </div>
      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : isError && !data ? (
        <p className="text-xs text-destructive">Could not load the calendar.</p>
      ) : events.length ? (
        <EventList events={events} includeAi />
      ) : (
        <p className="text-xs text-muted-foreground">
          {sources.length && sources.every((source) => !source.available)
            ? "Official schedules are currently unavailable."
            : sources.length
              ? "No published events for these currencies this month."
              : "No official sources are available for this instrument."}
        </p>
      )}
      {unsupported.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          Calendar coverage is unavailable for {unsupported.join(", ")}.
        </p>
      )}
      {unavailable.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          Could not refresh {unavailable.map((source) => source.name).join(", ")}.
        </p>
      )}
      <p className="mt-3 text-[11px] text-muted-foreground">Times shown in Bratislava time.</p>
    </section>
  );
}
