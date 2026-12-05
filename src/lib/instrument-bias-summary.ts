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

export function explainBiasFactor(row: Pick<FundamentRow, "pair" | "category">, factor: Factor) {
  const forex = row.category === "Forex" && /^[A-Z]{6}$/.test(row.pair);
  const base = row.pair.slice(0, 3);
  const quote = row.pair.slice(3);
  const favors = factor.score > 0 ? base : quote;
  const direction = factor.score > 0 ? "upside" : "downside";
  const name = `${factor.key} ${factor.label}`.toLowerCase();

  if (/(?:rates|interest rate|real rate)/.test(name)) {
    return forex
      ? `The rate comparison currently favors ${favors} in the model. If the expected rate gap moves further in its favor, demand for ${favors} could strengthen and put ${direction} pressure on ${row.pair}.`
      : `This rate reading contributes to the ${direction} case in the model. A change in yields or rate expectations can change how investors value the asset.`;
  }
  if (/\bcot\b|positioning/.test(name)) {
    return `The positioning score contributes to the ${direction} case. This reflects reported futures positions and how the model interprets them. A shift in the next report could weaken that contribution.`;
  }
  if (/\btrend\b/.test(name)) {
    return `The price reading versus its long-term average contributes to the ${direction} case. A move back toward or through that average could weaken the trend factor.`;
  }
  if (/season/.test(name)) {
    return `The historical pattern for this month favors the ${direction} case. It can provide context alongside the current trend and upcoming releases.`;
  }
  if (/(?:inflation|\bcpi\b|\binfl\b)/.test(name)) {
    return forex
      ? `The inflation comparison currently favors ${favors} in the model. Surprises in inflation can shift expectations for either central bank and change the relative outlook.`
      : `Inflation contributes to the ${direction} case at this reading. New inflation data could change rate expectations and the asset’s outlook.`;
  }
  if (/(?:gdp|hdp|growth|retail|employment|pmi)/.test(name)) {
    return forex
      ? `The activity reading contributes to the ${direction} case. A stronger-than-expected release for ${factor.score > 0 ? quote : base} could narrow the gap between the two economies in the model.`
      : `This activity reading weighs into the ${direction} case. A materially different release could change the growth outlook and weaken this contribution.`;
  }
  return `This reading adds weight to the ${direction} case in the model. A change in the reading could reduce that contribution.`;
}
