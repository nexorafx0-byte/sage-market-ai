import { load } from "cheerio/slim";
import { fromZonedTime } from "date-fns-tz";
import ICAL from "ical.js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { centralBankSources } from "./central-bank-schedules.server";
import {
  addCalendarDays,
  calendarDay,
  calendarMonth,
  type CalendarEvent,
} from "./economic-calendar";

type EventRow = Database["public"]["Tables"]["economic_events"]["Insert"];
type Source = {
  key: string;
  name: string;
  url: string;
  feed: string | null;
  currency: string;
  terms: string;
  parse: (text: string) => EventRow[];
};

const BLS_URL = "https://www.bls.gov/schedule/news_release/";
const BEA_URL = "https://www.bea.gov/news/schedule";
const FED_URL = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm";
const BOC_URL = "https://www.bankofcanada.ca/core-functions/monetary-policy/key-interest-rate/";
const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );

function blsEvents(text: string): EventRow[] {
  return usCalendarEvents(text, "bls");
}

function beaEvents(text: string): EventRow[] {
  return usCalendarEvents(text, "bea");
}

function usCalendarEvents(text: string, source: "bls" | "bea"): EventRow[] {
  const calendar = new ICAL.Component(ICAL.parse(text));
  return calendar.getAllSubcomponents("vevent").flatMap((component) => {
    const event = new ICAL.Event(component);
    const start = event.startDate;
    const title = event.summary?.trim();
    if (!start || !title || component.getFirstPropertyValue("status") === "CANCELLED") return [];
    const isBea = source === "bea";
    const isPce = /^Personal Income and Outlays\b/i.test(title);
    const isGdp = /^(?:Gross Domestic Product|GDP)\b/i.test(title) &&
      /advance|estimate|quarter/i.test(title) && !/^(?:GDP|Gross Domestic Product) by /i.test(title);
    if (isBea && !isPce && !isGdp) return [];
    const impact = isBea || /^(?:Consumer Price Index|Employment Situation)(?:$|\s+for\b)/i.test(title)
      ? "High"
      : /Producer Price Index|Labor Turnover|Employment Cost Index|Productivity and Costs/i.test(title)
        ? "Medium"
        : "Low";
    const dateTime = start.toString();
    const day = dateTime.slice(0, 10);
    const time = start.isDate ? null : dateTime.endsWith("Z")
      ? new Date(dateTime).toISOString()
      : fromZonedTime(dateTime.slice(0, 19), "America/New_York").toISOString();
    const eventDate = time ? calendarDay(new Date(time), "America/New_York") : day;
    const eventName = isPce ? `PCE inflation · ${title}` : title;
    return [
      {
        id: `${source}:${eventDate}:${title}`,
        source_key: source,
        source_name: isBea ? "U.S. Bureau of Economic Analysis" : "U.S. Bureau of Labor Statistics",
        source_url: isBea ? BEA_URL : BLS_URL,
        event_date: eventDate,
        event_time_utc: time,
        time_confirmed: time !== null,
        currency: "USD",
        event_name: eventName,
        indicator: title,
        impact,
      },
    ];
  });
}

function fedEvents(html: string): EventRow[] {
  const $ = load(html);
  const events: EventRow[] = [];
  $(".fomc-meeting").each((_, node) => {
    const row = $(node);
    const year = row
      .closest(".panel")
      .children(".panel-heading")
      .text()
      .match(/\b\d{4}\b/)?.[0];
    const month = row.find(".fomc-meeting__month").text().trim();
    const date = row
      .find(".fomc-meeting__date")
      .text()
      .match(/^(\d{1,2})\s*[-–]\s*(\d{1,2})/);
    const dayOfMonth = Number(date?.[2]);
    // Cross-month meetings use a slash-separated month label.
    const endMonth = month.split("/").at(-1)?.trim();
    const monthNumber =
      MONTHS.findIndex(
        (value) => endMonth && (value === endMonth || value.slice(0, 3) === endMonth),
      ) + 1;
    if (!year || !monthNumber || !dayOfMonth) return;
    const day = `${year}-${String(monthNumber).padStart(2, "0")}-${String(dayOfMonth).padStart(2, "0")}`;
    const statement = row
      .find('a[href^="/newsevents/pressreleases/monetary"]')
      .first()
      .attr("href");
    events.push({
      id: `fed:${day}:policy`,
      source_key: "fed",
      source_name: "Federal Reserve",
      source_url: FED_URL,
      release_url: statement ? new URL(statement, FED_URL).href : null,
      event_date: day,
      time_confirmed: false,
      currency: "USD",
      event_name: "FOMC policy decision",
      indicator: "Monetary policy",
      impact: "High",
    });
  });
  return events;
}

function bocEvents(html: string): EventRow[] {
  const $ = load(html);
  const events: EventRow[] = [];
  $("table caption").each((_, caption) => {
    const year = /^Schedule for (\d{4})$/.exec($(caption).text().trim())?.[1];
    if (!year) return;
    $(caption)
      .closest("table")
      .find("tbody tr")
      .each((_, row) => {
        const match = /^(\w+)\s+(\d{1,2})$/.exec($(row).find("td").first().text().trim());
        const month = MONTHS.indexOf(match?.[1] ?? "") + 1;
        if (!match || !month || !$(row).text().includes("Interest rate announcement")) return;
        const day = `${year}-${String(month).padStart(2, "0")}-${match[2]!.padStart(2, "0")}`;
        const release = $(row)
          .find('a[href^="https://www.bankofcanada.ca/"][href*="/fad-press-release-"]')
          .first()
          .attr("href");
        events.push({
          id: `boc:${day}:policy`,
          source_key: "boc",
          source_name: "Bank of Canada",
          source_url: BOC_URL,
          release_url: release ?? null,
          event_date: day,
          event_time_utc: fromZonedTime(`${day}T09:45:00`, "America/Toronto").toISOString(),
          time_confirmed: true,
          currency: "CAD",
          event_name: "Bank of Canada policy rate decision",
          indicator: "Monetary policy",
          impact: "High",
        });
      });
  });
  return events;
}

const sources: Source[] = [
  {
    key: "bls",
    currency: "USD",
    name: "U.S. Bureau of Labor Statistics",
    url: BLS_URL,
    feed: "https://www.bls.gov/schedule/news_release/bls.ics",
    terms: "https://www.bls.gov/bls/linksite.htm",
    parse: blsEvents,
  },
  {
    key: "bea",
    currency: "USD",
    name: "U.S. Bureau of Economic Analysis",
    url: BEA_URL,
    feed: "https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics",
    terms: "https://www.bea.gov/about/policies-and-information",
    parse: beaEvents,
  },
  {
    key: "fed",
    currency: "USD",
    name: "Federal Reserve",
    url: FED_URL,
    feed: FED_URL,
    terms: "https://www.federalreserve.gov/disclaimer.htm",
    parse: fedEvents,
  },
  {
    key: "boc",
    currency: "CAD",
    name: "Bank of Canada",
    url: BOC_URL,
    feed: BOC_URL,
    terms: "https://www.bankofcanada.ca/terms/",
    parse: bocEvents,
  },
  ...centralBankSources,
];

function blsIndicator(title: string) {
  if (/^Consumer Price Index(?:$| for )/i.test(title)) return "cpi";
  if (/^Employment Situation(?:$| for )/i.test(title)) return "empsit";
  return null;
}

async function addBlsValues(event: EventRow): Promise<EventRow> {
  const today = calendarDay(new Date(), "America/New_York");
  const indicator = blsIndicator(event.event_name);
  if (
    !indicator ||
    event.event_date < addCalendarDays(today, -65) ||
    event.event_date > today ||
    !event.event_time_utc ||
    Date.parse(event.event_time_utc) > Date.now()
  )
    return event;

  const [year, month, day] = event.event_date.split("-");
  const url = `https://www.bls.gov/news.release/archives/${indicator}_${month}${day}${year}.htm`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(4_000) });
    if (!response.ok) return event;
    const $ = load(await response.text());
    const text = ($("pre").first().text() || $("main").text()).replace(/\s+/g, " ");
    if (indicator === "empsit") {
      const current = /unemployment rate (?:was unchanged at|held steady at|was|changed little at|(?:rose|increased|fell|declined|edged (?:up|down)) to) (\d+(?:\.\d+)?) percent/i.exec(text);
      const release = /THE EMPLOYMENT SITUATION\s*[-–]\s*([A-Z]+ \d{4})\b/.exec(text);
      return {
        ...event,
        ...(current && release ? {
          actual: Number(current[1]),
          unit: "%",
          reference_period: `${release[1]} · unemployment rate, seasonally adjusted`,
        } : {}),
        release_url: url,
      };
    }
    const release = /CONSUMER PRICE INDEX\s*-\s*([A-Z]+ \d{4})\b/.exec(text);
    const current =
      /Consumers \(CPI-U\) (increased|rose|decreased|fell|declined) (\d+(?:\.\d+)?) percent on a seasonally adjusted basis/i.exec(
        text,
      );
    if (!release || !current) return { ...event, release_url: url };
    const previous =
      /after (rising|increasing|falling|decreasing|declining) (\d+(?:\.\d+)?) percent/i.exec(
        text.slice(current.index + current[0].length).split("Bureau of Labor Statistics")[0] ?? "",
      );
    const signed = (verb: string, value: string) =>
      (/^(decreas|f[ae]ll|declin)/i.test(verb) ? -1 : 1) * Number(value);
    return {
      ...event,
      actual: signed(current[1]!, current[2]!),
      ...(previous ? { previous: signed(previous[1]!, previous[2]!) } : {}),
      unit: "%",
      reference_period: `${release[1]} · month over month, seasonally adjusted`,
      release_url: url,
    };
  } catch {
    return event;
  }
}

async function loadSource(source: Source) {
  const response = source.feed
    ? await fetch(source.feed, { signal: AbortSignal.timeout(10_000) })
    : null;
  if (response && !response.ok) throw new Error(`HTTP ${response.status}`);
  const events = source.parse(response ? await response.text() : "");
  if (!events.length) throw new Error("The official schedule contained no recognizable events.");
  const unique = [...new Map(events.map((event) => [event.id, event])).values()];
  return source.key === "bls" ? Promise.all(unique.map(addBlsValues)) : unique;
}

function toEvent(row: EventRow): CalendarEvent {
  const value = (number: number | null | undefined) =>
    number == null ? "" : `${number}${row.unit ?? ""}`;
  return {
    id: row.id,
    title: row.event_name,
    country: row.currency,
    date: row.event_time_utc ?? row.event_date,
    eventDay: row.event_date,
    timeConfirmed: Boolean(row.time_confirmed && row.event_time_utc),
    impact: row.impact,
    actual: value(row.actual),
    previous: value(row.previous),
    sourceName: row.source_name,
    sourceUrl: row.source_url,
    releaseUrl: row.release_url ?? null,
    referencePeriod: row.reference_period ?? null,
    centralBank: row.indicator === "Monetary policy",
  };
}

type SourceStatus = { name: string; url: string; currency: string; available: boolean };
type CalendarFeed = { calendar: CalendarEvent[]; calendarSources: SourceStatus[] };

function range() {
  const today = calendarDay(new Date());
  const monthStart = calendarMonth(today).start;
  const recent = addCalendarDays(today, -9);
  return {
    start: addCalendarDays(monthStart < recent ? monthStart : recent, -1),
    end: addCalendarDays(today, 32),
  };
}

async function readCalendar(): Promise<CalendarFeed> {
  const { start, end } = range();
  const stored = await (async () => {
    if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) return null;
    try {
      const [events, health] = await Promise.all([
        supabaseAdmin
          .from("economic_events")
          .select("*")
          .gte("event_date", addCalendarDays(start, -65))
          .lte("event_date", end),
        supabaseAdmin.from("economic_calendar_sources").select("source_key,status,last_success_at"),
      ]);
      if (!events.error && !health.error) return { events: events.data, health: health.data };
    } catch (error) {
      console.warn("Could not read the stored economic calendar", error);
    }
    return null;
  })();

  const results = await Promise.all(
    sources.map(async (source) => {
      const previous = stored?.events.filter((event) => event.source_key === source.key) ?? [];
      const health = stored?.health.find((entry) => entry.source_key === source.key);
      if (
        health?.status === "ok" &&
        health.last_success_at &&
        Date.now() - Date.parse(health.last_success_at) < 30 * 60_000
      ) {
        return { events: previous, available: true };
      }
      try {
        const fresh = await loadSource(source);
        const storedById = new Map(previous.map((event) => [event.id, event]));
        const events = fresh.map((event) => ({ ...storedById.get(event.id), ...event }));
        return { events, available: true };
      } catch (error) {
        console.warn(`Could not load economic calendar source ${source.key}`, error);
        return { events: previous, available: false };
      }
    }),
  );
  const latest = new Map<string, NonNullable<EventRow["actual"]>>();
  const calendar = results
    .flatMap(({ events }) => events)
    .sort((a, b) => a.event_date.localeCompare(b.event_date))
    .map((row) => {
      const indicator = row.source_key === "bls" ? blsIndicator(row.event_name) : null;
      if (!indicator) return toEvent(row);
      const baseline = latest.get(indicator);
      if (row.actual != null) latest.set(indicator, row.actual);
      const previous = row.previous ?? baseline;
      const event = toEvent({ ...row, previous, unit: "%" });
      return {
        ...event,
        forecast: baseline == null ? "" : `${baseline}%`,
        valueLabel: indicator === "empsit" ? "Unemployment rate" : "CPI change, MoM",
      };
    })
    .filter((event) => event.eventDay >= start && event.eventDay <= end)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.title.localeCompare(b.title));
  const calendarSources = sources.map(({ name, url, currency }, index) => ({
    name,
    url,
    currency,
    available: results[index]?.available ?? false,
  }));
  return { calendar, calendarSources };
}

let cached: { expires: number; feed: Promise<CalendarFeed> } | undefined;

export function getOfficialCalendar() {
  if (cached && cached.expires > Date.now()) return cached.feed;
  const feed = readCalendar();
  cached = { feed, expires: Date.now() + 5 * 60_000 };
  return feed;
}

export async function syncOfficialCalendar() {
  const token = crypto.randomUUID();
  const lock = await supabaseAdmin.rpc("claim_economic_calendar_sync", { p_token: token });
  if (lock.error) throw lock.error;
  if (!lock.data) return { busy: true, failed: [] };

  try {
    const today = calendarDay(new Date());
    const results = await Promise.all(
      sources.map(async (source) => {
        const now = new Date().toISOString();
        const identity = {
          source_key: source.key,
          source_name: source.name,
          currency: source.currency,
          source_url: source.url,
          terms_url: source.terms,
          last_attempt_at: now,
          updated_at: now,
        };
        try {
          const events = (await loadSource(source)).filter(
            (event) => event.event_date >= addCalendarDays(today, -65),
          );
          if (!events.some((event) => event.event_date >= today)) {
            throw new Error("The official schedule is out of date.");
          }
          const { error } = await supabaseAdmin.rpc("replace_economic_calendar_schedule", {
            p_source: source.key,
            p_events: events,
            p_today: today,
          });
          if (error) throw error;
          const health = await supabaseAdmin.from("economic_calendar_sources").upsert({
            ...identity,
            status: "ok",
            last_success_at: now,
            event_count: events.length,
            message: null,
          });
          if (health.error) throw health.error;
          return null;
        } catch (error) {
          console.warn(`Economic calendar sync failed for ${source.key}`, error);
          const health = await supabaseAdmin.from("economic_calendar_sources").upsert(
            {
              ...identity,
              status: "unavailable",
              message: "Could not synchronize the official schedule.",
            },
            { defaultToNull: false },
          );
          if (health.error) console.warn("Could not record calendar sync status", health.error);
          return source.key;
        }
      }),
    );
    cached = undefined;
    return { busy: false, failed: results.filter((key) => key !== null) };
  } finally {
    const { error } = await supabaseAdmin
      .from("economic_calendar_sync_lock")
      .update({ locked_until: new Date().toISOString(), token: null })
      .eq("id", true)
      .eq("token", token);
    if (error) console.warn("Could not release calendar sync lock", error);
  }
}
