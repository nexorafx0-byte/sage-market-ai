import { calendarDay } from "./economic-calendar";
import type { CalendarEvent } from "./economic-calendar";
import type { CotWeekReal } from "./market-types";
import type { FundamentRow } from "./mock-data";

type Factor = NonNullable<FundamentRow["factors"]>[number];

export function instrumentBiasSummary(
  row: Pick<FundamentRow, "pair" | "category" | "bias">,
  factors: readonly Factor[],
) {
  const available = factors.filter(
    (factor) =>
      Number.isFinite(factor.score) &&
      factor.value.trim() &&
      !/^(?:n\/?a\b|[—–-]+$|unavailable\b|no data\b)/i.test(factor.value.trim()),
  );
  const support = available.filter(({ score }) => score > 0).sort((a, b) => b.score - a.score);
  const pressure = available.filter(({ score }) => score < 0).sort((a, b) => a.score - b.score);
  const bias =
    available.length === 0
      ? "Unavailable"
      : row.bias === "Bullish"
        ? "Long bias"
        : row.bias === "Bearish"
          ? "Short bias"
          : "Neutral bias";
  const forex = row.category === "Forex" && /^[A-Z]{6}$/.test(row.pair);
  const subject = forex ? `${row.pair.slice(0, 3)} against ${row.pair.slice(3)}` : row.pair;
  const explanation =
    bias === "Unavailable"
      ? "There are no usable factor readings to explain the direction."
      : bias === "Long bias"
        ? `The overall score leans toward relative strength in ${subject}.`
        : bias === "Short bias"
          ? `The overall score leans toward relative weakness in ${subject}.`
          : `The overall score shows no clear directional bias for ${row.pair}.`;

  return {
    bias,
    explanation,
    support: support.slice(0, 3),
    pressure: pressure.slice(0, 3),
    unavailable: factors.length - available.length,
  };
}

export function positioningChange(weeks: readonly CotWeekReal[]) {
  const [latest, previous] = [...weeks].sort((a, b) => b.date.localeCompare(a.date));
  if (!latest || !Number.isFinite(latest.net)) return null;
  const change = previous && Number.isFinite(previous.net) ? latest.net - previous.net : null;
  return { date: latest.date, net: latest.net, change };
}

export function pairEventBrief(
  events: readonly CalendarEvent[],
  currencies: string[],
  asOf: string,
) {
  const now = new Date(asOf);
  const day = calendarDay(now);
  const relevant = events.filter(
    (event) =>
      currencies.includes(event.country) && (event.impact === "High" || event.impact === "Medium"),
  );
  const ended = (event: CalendarEvent) =>
    event.timeConfirmed ? Date.parse(event.date) <= now.getTime() : event.eventDay < day;
  const recent = relevant.filter(ended).sort((a, b) => b.date.localeCompare(a.date));
  const upcoming = relevant
    .filter((event) => !ended(event))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { recent: recent.slice(0, 3), upcoming: upcoming.slice(0, 3) };
}
