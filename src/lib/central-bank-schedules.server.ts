import { load } from "cheerio/slim";
import { fromZonedTime } from "date-fns-tz";

import type { Database } from "@/integrations/supabase/types";

type EventRow = Database["public"]["Tables"]["economic_events"]["Insert"];
type Meeting = { day: string; release?: string; time?: string };
type Schedule = {
  key: string;
  currency: string;
  name: string;
  url: string;
  terms: string;
  timeZone?: string;
} & ({ parse: (html: string) => Meeting[] } | { published: string[] });

const months =
  "January February March April May June July August September October November December".split(
    " ",
  );

function date(year: string, month: string, day: string) {
  const index = months.findIndex(
    (value) =>
      value === month || value.slice(0, 3) === month || (month === "Sept" && value === "September"),
  );
  if (index < 0 || !/^\d{1,2}$/.test(day)) return null;
  const iso = `${year}-${String(index + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(iso) ? iso : null;
}

function ecb(html: string): Meeting[] {
  const $ = load(html);
  return $("dt")
    .toArray()
    .flatMap((node) => {
      const [, day, month, year] =
        $(node)
          .text()
          .trim()
          .match(/^(\d{2})\/(\d{2})\/(\d{4})$/) ?? [];
      const name = $(node).next("dd").text();
      return day && month && year && /: monetary policy meeting .*\(Day 2\)/i.test(name)
        ? [{ day: `${year}-${month}-${day}` }]
        : [];
    });
}

function boe(html: string): Meeting[] {
  const $ = load(html);
  return $("h2")
    .toArray()
    .flatMap((heading) => {
      const year = /^(\d{4}) (?:confirmed|provisional) dates$/i.exec($(heading).text().trim())?.[1];
      if (!year) return [];
      return $(heading)
        .next("table")
        .find("tbody tr")
        .toArray()
        .flatMap((row) => {
          const [, day, month] =
            /^(?:\w+\s+)?(\d{1,2})\s+([A-Za-z]+)\b/.exec($(row).find("td").first().text().trim()) ??
            [];
          const iso = day && month && date(year, month, day);
          if (!iso || !/MPC Summary/i.test($(row).text())) return [];
          const release = $(row)
            .find('a[href^="/monetary-policy-summary-and-minutes/"]')
            .first()
            .attr("href");
          return [{ day: iso, release }];
        });
    });
}

function boj(html: string): Meeting[] {
  const $ = load(html);
  return $("caption")
    .toArray()
    .flatMap((caption) => {
      const year = /^Table\s*:\s*(\d{4})$/.exec($(caption).text().trim())?.[1];
      if (!year) return [];
      return $(caption)
        .closest("table")
        .find("tbody tr")
        .toArray()
        .flatMap((row) => {
          const cell = $(row).find("td").first();
          const parts = [
            ...cell.text().matchAll(/(?:([A-Za-z]+)\.?\s+)?(\d{1,2})\s*\([A-Za-z]+\.?\)/g),
          ];
          const month = parts.filter((part) => part[1]).at(-1)?.[1];
          const day = parts.at(-1)?.[2];
          const iso = month && day && date(year, month, day);
          const release = cell.find('a[href^="/en/mopo/mpmdeci/"]').first().attr("href");
          return iso ? [{ day: iso, release }] : [];
        });
    });
}

function rba(html: string): Meeting[] {
  const $ = load(html);
  return $("caption")
    .toArray()
    .flatMap((caption) => {
      const year = /^Board meeting schedule (\d{4})$/.exec($(caption).text().trim())?.[1];
      if (!year) return [];
      return $(caption)
        .closest("table")
        .find("tbody tr")
        .toArray()
        .flatMap((row) => {
          const [, day, month] =
            /(\d{1,2})\s+([A-Za-z]+)\s*\*?$/.exec($(row).find("td").first().text().trim()) ?? [];
          const iso = month && day && date(year, month, day);
          return iso ? [{ day: iso }] : [];
        });
    });
}

function snb(html: string): Meeting[] {
  const $ = load(html);
  return $(".link-list-item")
    .toArray()
    .flatMap((item) => {
      if (
        !/^Monetary policy assessment .*\(press release\)/i.test($(item).find("h3").text().trim())
      )
        return [];
      const [, day, month, year] =
        $(item)
          .find(".publication-date")
          .text()
          .trim()
          .match(/^(\d{2})\.(\d{2})\.(\d{4})$/) ?? [];
      const time = $(item).find(".publication-type").text().trim();
      return day && month && year
        ? [{ day: `${year}-${month}-${day}`, time: /^\d{2}:\d{2}$/.test(time) ? time : undefined }]
        : [];
    });
}

const schedules: Schedule[] = [
  {
    key: "ecb",
    currency: "EUR",
    name: "European Central Bank",
    url: "https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html",
    terms: "https://www.ecb.europa.eu/services/disclaimer/html/index.en.html",
    parse: ecb,
  },
  {
    key: "boe",
    currency: "GBP",
    name: "Bank of England",
    url: "https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates",
    terms: "https://www.bankofengland.co.uk/legal",
    parse: boe,
  },
  {
    key: "boj",
    currency: "JPY",
    name: "Bank of Japan",
    url: "https://www.boj.or.jp/en/mopo/mpmsche_minu/",
    terms: "https://www.boj.or.jp/en/about/services/copyright.htm",
    parse: boj,
  },
  {
    key: "rba",
    currency: "AUD",
    name: "Reserve Bank of Australia",
    url: "https://www.rba.gov.au/schedules-events/board-meeting-schedules.html",
    terms: "https://www.rba.gov.au/copyright/",
    parse: rba,
  },
  {
    key: "rbnz",
    currency: "NZD",
    name: "Reserve Bank of New Zealand",
    url: "https://www.rbnz.govt.nz/en/news-and-events/how-we-release-information/ocr-decision-dates-and-financial-stability-report-dates-to-feb-2028",
    terms: "https://www.rbnz.govt.nz/copyright-and-disclaimer",
    // The publisher's calendar page returns HTTP 403 to the server. Use its published dates through February 2028.
    published: [
      "2026-04-08",
      "2026-05-27",
      "2026-07-08",
      "2026-09-02",
      "2026-10-28",
      "2026-12-09",
      "2027-02-10",
      "2027-03-17",
      "2027-05-05",
      "2027-06-16",
      "2027-08-04",
      "2027-09-15",
      "2027-10-27",
      "2027-12-08",
      "2028-02-09",
    ],
  },
  {
    key: "snb",
    currency: "CHF",
    name: "Swiss National Bank",
    url: "https://www.snb.ch/en/services-events/digital-services/event-schedule",
    terms: "https://www.snb.ch/en/legal-information",
    timeZone: "Europe/Zurich",
    parse: snb,
  },
];

export const centralBankSources = schedules.map((schedule) => ({
  key: schedule.key,
  currency: schedule.currency,
  name: schedule.name,
  url: schedule.url,
  terms: schedule.terms,
  feed: "parse" in schedule ? schedule.url : null,
  parse(html: string): EventRow[] {
    const meetings: Meeting[] =
      "parse" in schedule ? schedule.parse(html) : schedule.published.map((day) => ({ day }));
    return meetings.map(({ day, release, time }) => ({
      id: `${schedule.key}:${day}:policy`,
      source_key: schedule.key,
      source_name: schedule.name,
      source_url: schedule.url,
      release_url: release ? new URL(release, schedule.url).href : null,
      event_date: day,
      event_time_utc:
        time && schedule.timeZone
          ? fromZonedTime(`${day}T${time}:00`, schedule.timeZone).toISOString()
          : null,
      time_confirmed: Boolean(time && schedule.timeZone),
      currency: schedule.currency,
      event_name: `${schedule.name} policy rate decision`,
      indicator: "Monetary policy",
      impact: "High",
    }));
  },
}));
