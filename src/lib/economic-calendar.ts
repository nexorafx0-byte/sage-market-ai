export type CalendarEvent = {
  id: string;
  title: string;
  country: string;
  date: string;
  eventDay: string;
  timeConfirmed: boolean;
  impact: string;
  actual: string;
  previous: string;
  forecast?: string;
  valueLabel?: string;
  sourceName: string;
  sourceUrl: string;
  releaseUrl: string | null;
  referencePeriod: string | null;
  centralBank: boolean;
};

export const CALENDAR_TIME_ZONE = "Europe/Bratislava";

export function calendarDay(date: Date, timeZone = CALENDAR_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function eventDay(event: CalendarEvent, timeZone = CALENDAR_TIME_ZONE) {
  return event.timeConfirmed ? calendarDay(new Date(event.date), timeZone) : event.eventDay;
}

export function addCalendarDays(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function calendarWeek(today: string) {
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const start = addCalendarDays(today, -((weekday + 6) % 7));
  return { start, end: addCalendarDays(start, 6) };
}

export function calendarMonth(day: string) {
  const start = `${day.slice(0, 7)}-01`;
  const last = new Date(`${start}T12:00:00Z`);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return { start, end: last.toISOString().slice(0, 10) };
}

export function calendarEventsInRange(
  events: CalendarEvent[],
  { start, end }: { start: string; end: string },
  currencies: string[],
) {
  return events.filter((event) => {
    if (!currencies.includes(event.country)) return false;
    const day = eventDay(event);
    return day >= start && day <= end;
  });
}
