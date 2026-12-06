import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { pairCurrencies, useInstrumentCalendarFeed } from "@/components/instrument-extra-tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CALENDAR_TIME_ZONE, eventDay } from "@/lib/economic-calendar";
import { explainBiasFactor, instrumentBiasSummary } from "@/lib/instrument-bias-summary";
import type { FundamentRow } from "@/lib/mock-data";
import { biasWeek, forexScenarios, weeklyCatalysts } from "@/lib/weekly-bias";

const groups = ["Forex", "Commodities", "Indices"];
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: CALENDAR_TIME_ZONE,
});
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: CALENDAR_TIME_ZONE,
});
const formatDay = (day: string) => dateFormat.format(new Date(`${day}T12:00:00Z`));
const tone = (bias: string) =>
  bias === "Bullish"
    ? "text-success"
    : bias === "Bearish"
      ? "text-destructive"
      : "text-muted-foreground";

export function BiasPanel({
  instruments,
  updatedAt,
}: {
  instruments: FundamentRow[];
  updatedAt?: string;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const row = instruments.find(({ pair }) => pair === selected);
  const visible = instruments.filter(({ pair }) =>
    pair.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const direction = (instrument: FundamentRow) =>
    updatedAt && instrumentBiasSummary(instrument, instrument.factors ?? []).bias !== "Unavailable"
      ? instrument.bias
      : "Unavailable";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Open an instrument to see the factors behind its weekly outlook and the events that could
          change it.
        </p>
        <input
          aria-label="Search weekly bias instruments"
          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
          placeholder="Search instruments…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {groups.map((group) => {
        const items = visible.filter(({ category }) => category === group);
        return (
          items.length > 0 && (
            <section key={group}>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {group}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {items.map((instrument) => (
                  <button
                    key={instrument.pair}
                    type="button"
                    onClick={() => setSelected(instrument.pair)}
                    className="card-luxe flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-left hover:bg-secondary"
                  >
                    <span className="font-mono text-sm">{instrument.pair}</span>
                    <span className={`text-xs ${tone(direction(instrument))}`}>
                      {direction(instrument)}
                    </span>
                    <ArrowUpRight
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </section>
          )
        );
      })}
      {!visible.length && <p className="text-sm text-muted-foreground">No matching instruments.</p>}
      <Dialog
        open={Boolean(row)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        {row && (
          <WeeklyDetail key={row.pair} row={row} updatedAt={updatedAt} direction={direction(row)} />
        )}
      </Dialog>
    </div>
  );
}

function WeeklyDetail({
  row,
  updatedAt,
  direction,
}: {
  row: FundamentRow;
  updatedAt?: string;
  direction: string;
}) {
  const { data, isPending, isError } = useInstrumentCalendarFeed();
  const now = new Date();
  const week = biasWeek(now);
  const events = weeklyCatalysts(data?.calendar ?? [], pairCurrencies(row.pair), now);
  const defaultEvent = events.find(({ impact }) => impact === "High") ?? events[0];
  const [eventId, setEventId] = useState("");
  const event = events.find(({ id }) => id === eventId) ?? defaultEvent;
  const scenarios = row.category === "Forex" && event ? forexScenarios(row.pair, event) : null;
  const summary = instrumentBiasSummary(row, updatedAt ? (row.factors ?? []) : []);

  return (
    <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{row.pair} · Weekly Bias</DialogTitle>
        <DialogDescription>
          {formatDay(week.start)} – {formatDay(week.end)} · Bratislava time
        </DialogDescription>
      </DialogHeader>
      <section className="space-y-2 rounded-lg border border-border p-4">
        <h3 className={`font-semibold ${tone(direction)}`}>
          {direction}
          {direction !== "Unavailable" && ` · ${row.score > 0 ? "+" : ""}${row.score}/10`}
        </h3>
        <p className="text-sm text-muted-foreground">{summary.explanation}</p>
        {updatedAt && (
          <p className="text-xs text-muted-foreground">
            Fundamental snapshot · {dateFormat.format(new Date(updatedAt))}
          </p>
        )}
      </section>
      {[
        { title: "What supports a rise", factors: summary.support },
        { title: "What supports a fall", factors: summary.pressure },
      ].map(
        ({ title, factors }) =>
          factors.length > 0 && (
            <section key={title} className="space-y-2">
              <h3 className="font-semibold">{title}</h3>
              <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
                {factors.map((factor) => (
                  <li key={factor.key}>
                    <strong className="text-foreground">
                      {factor.label} · {factor.value}.
                    </strong>{" "}
                    {explainBiasFactor(row, factor)}
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
      <section className="space-y-3 border-t border-border pt-4">
        <h3 className="font-semibold">What to watch this week</h3>
        {event ? (
          <>
            <label className="block space-y-1 text-sm">
              <span className="text-muted-foreground">Economic release</span>
              <select
                value={event.id}
                onChange={(e) => setEventId(e.target.value)}
                className="block w-full rounded-md border border-border bg-background px-2 py-2"
              >
                {events.map((item) => (
                  <option key={item.id} value={item.id}>
                    {formatDay(eventDay(item))} · {item.country} · {item.title}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-sm text-muted-foreground">
              {event.timeConfirmed
                ? timeFormat.format(new Date(event.date))
                : "Time to be confirmed"}
              {event.previous && ` · Previous reading ${event.previous}`} · Consensus unavailable in
              the official feed.
            </p>
            <a
              className="text-sm text-primary underline"
              href={event.releaseUrl ?? event.sourceUrl}
              target="_blank"
              rel="noreferrer"
            >
              {event.sourceName}
            </a>
            {scenarios ? (
              <>
                <h4 className="text-sm font-semibold">Scenarios for {row.pair}</h4>
                <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
                  {scenarios.map(({ label, text }) => (
                    <li key={label}>
                      <strong className="text-foreground">{label}.</strong> {text}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Watch how this release changes rate expectations and whether the initial price move
                holds.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {isPending
              ? "Loading the official calendar…"
              : isError
                ? "The official calendar could not be loaded."
                : "No upcoming high- or medium-impact events are listed for this instrument this week."}
          </p>
        )}
      </section>
      <p className="text-xs text-muted-foreground">
        The scenarios are conditional and intended for market analysis.
      </p>
    </DialogContent>
  );
}
