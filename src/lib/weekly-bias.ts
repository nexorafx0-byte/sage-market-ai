import {
  addCalendarDays,
  calendarDay,
  calendarWeek,
  eventDay,
  type CalendarEvent,
} from "./economic-calendar";

export function biasWeek(now: Date) {
  const today = calendarDay(now);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  return calendarWeek(weekday === 0 || weekday === 6 ? addCalendarDays(today, 7) : today);
}

export function weeklyCatalysts(events: CalendarEvent[], currencies: string[], now: Date) {
  const { start, end } = biasWeek(now);
  const today = calendarDay(now);
  return events
    .filter((event) => {
      const day = eventDay(event);
      return (
        currencies.includes(event.country) &&
        ["High", "Medium"].includes(event.impact) &&
        day >= start &&
        day <= end &&
        (event.timeConfirmed ? Date.parse(event.date) >= now.getTime() : day >= today)
      );
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function forexScenarios(pair: string, event: CalendarEvent) {
  const base = pair.slice(0, 3);
  const quote = pair.slice(3);
  if (!/^[A-Z]{6}$/.test(pair) || ![base, quote].includes(event.country)) return null;
  const title = event.title.toLowerCase();
  const inflation = /cpi|pce|consumer price|inflation/.test(title);
  const policy =
    event.centralBank && /rate|policy decision|monetary policy|fomc decision/.test(title);
  const activity =
    /payroll|employment|gdp|retail sales|pmi/.test(title) && !/unemployment/.test(title);
  if (!inflation && !policy && !activity) return null;
  const currency = event.country;
  const stronger = currency === base ? "upside" : "downside";
  const weaker = currency === base ? "downside" : "upside";
  return [
    {
      label: "In line with expectations",
      text: "The release may add little directional information. Watch revisions, report details and the first sustained move.",
    },
    {
      label: policy ? "More hawkish than expected" : "Above expectations",
      text: `${policy ? "A tighter policy outlook" : inflation ? "Hotter inflation, especially in core measures where published, if it lifts rate expectations," : "Stronger activity, if it lifts rate expectations,"} could support ${currency} and add ${stronger} pressure on ${pair}.`,
    },
    {
      label: policy ? "More dovish than expected" : "Below expectations",
      text: `${policy ? "An easier policy outlook" : inflation ? "Softer inflation, especially in core measures where published, if it lowers rate expectations," : "Weaker activity, if it lowers rate expectations,"} could weigh on ${currency} and add ${weaker} pressure on ${pair}.`,
    },
  ];
}
