import { pairCurrencies, useInstrumentCalendarFeed } from "@/components/instrument-extra-tabs";
import { CALENDAR_TIME_ZONE, eventDay, type CalendarEvent } from "@/lib/economic-calendar";
import { pairEventBrief } from "@/lib/instrument-bias-summary";

const briefingDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const briefingTime = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: CALENDAR_TIME_ZONE,
});

function CalendarBrief({
  events,
  empty,
  past = false,
}: {
  events: CalendarEvent[];
  empty: string;
  past?: boolean;
}) {
  if (!events.length) return <p className="text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-1.5">
      {events.map((event) => (
        <li key={event.id}>
          <span className="text-muted-foreground">
            {briefingDate.format(new Date(`${eventDay(event)}T12:00:00Z`))}
            {event.timeConfirmed && ` · ${briefingTime.format(new Date(event.date))}`} ·{" "}
            {event.country}
          </span>{" "}
          <a
            href={event.releaseUrl ?? event.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="font-medium hover:underline"
          >
            {event.title}
          </a>
          {event.actual ? (
            <span className="text-muted-foreground">{` · Reported ${event.actual}${event.previous ? `, previous ${event.previous}` : ""}`}</span>
          ) : (
            past && <span className="text-muted-foreground"> · Result unavailable</span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function InstrumentCalendarBriefing({ pair }: { pair: string }) {
  const currencies = pairCurrencies(pair);
  const { data: calendar, isPending, isError } = useInstrumentCalendarFeed();
  const events = calendar
    ? pairEventBrief(calendar.calendar, currencies, calendar.updatedAt)
    : null;
  const sources =
    calendar?.calendarSources.filter(({ currency }) => currencies.includes(currency)) ?? [];
  const sourcesUnavailable =
    isError || (sources.length > 0 && sources.every(({ available }) => !available));
  return (
    <>
      <div>
        <h4 className="mb-1 font-semibold">Recent economic releases</h4>
        {isPending ? (
          <p className="text-muted-foreground">Loading the official calendar…</p>
        ) : (
          <CalendarBrief
            past
            events={events?.recent ?? []}
            empty={
              sourcesUnavailable
                ? "Official schedules could not be refreshed."
                : "No recent high- or medium-impact events in the available calendar."
            }
          />
        )}
      </div>
      <div>
        <h4 className="mb-1 font-semibold">Upcoming events · Bratislava time</h4>
        {!isPending && (
          <CalendarBrief
            events={events?.upcoming ?? []}
            empty={
              sourcesUnavailable
                ? "Official schedules could not be refreshed."
                : "No upcoming high- or medium-impact events in the available calendar."
            }
          />
        )}
      </div>
    </>
  );
}
