import { createFileRoute } from "@tanstack/react-router";
import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { PageHeader, Panel, Stat } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { calendarDay } from "@/lib/economic-calendar";
import {
  JOURNAL_REVIEW_YEAR,
  journalDate,
  journalMonths,
  numberFromJournal,
  outcomes,
  plannedReward,
  reviewPeriod,
  safeChartLink,
  summarizeJournal,
  tradesInPeriod,
  type JournalTrade,
  type Outcome,
} from "@/lib/trading-journal";

export const Route = createFileRoute("/journal")({
  head: () => ({
    meta: [
      { title: "Journal — MARKETMIND" },
      {
        name: "description",
        content: "Log trades, review weekly, monthly and yearly performance and track your trading plan.",
      },
    ],
  }),
  component: JournalPage,
});

const storageKey = "mm-journal-trades";
const selectClass =
  "h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm text-foreground";
const money = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
  signDisplay: "exceptZero",
});
const emptyTrade = (): JournalTrade => ({
  id: "",
  date: calendarDay(new Date()),
  pair: "",
  result: "Open",
  entry: "",
  risk: "",
  before: "",
  after: "",
});
const percentage = (value: number | null) => (value === null ? "—" : `${value.toFixed(1)}%`);

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1 text-xs text-muted-foreground">
      <span>{label}</span>
      {children}
    </label>
  );
}

function JournalPage() {
  const [trades, setTrades] = useState<JournalTrade[]>([]);
  const [ready, setReady] = useState(false);
  const [period, setPeriod] = useState(JOURNAL_REVIEW_YEAR);
  const [account, setAccount] = useState("");
  const [outcome, setOutcome] = useState("");
  const [pair, setPair] = useState("");
  const [form, setForm] = useState<JournalTrade | null>(null);
  const [error, setError] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (!Array.isArray(stored)) throw new Error("Invalid journal");
      setTrades(stored);
      setReady(true);
    } catch {
      setError("The saved journal could not be opened. Existing browser data was left intact.");
    }
  }, []);

  function save(next: JournalTrade[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setTrades(next);
      setError("");
      return true;
    } catch {
      setError("Could not save your journal in this browser.");
      return false;
    }
  }

  function edit(trade: JournalTrade) {
    setError("");
    setForm({ ...trade, date: journalDate(trade.date) });
  }

  function change<K extends keyof JournalTrade>(key: K, value: JournalTrade[K]) {
    setForm((current) => current && { ...current, [key]: value });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    if (!form.pair.trim() || !form.date) {
      setError("Enter a market and trade date.");
      return;
    }
    const numeric = [form.entry, form.stop, form.target, form.exit];
    const validPrices = numeric.every(
      (value) => !value?.trim() || (numberFromJournal(value) ?? 0) > 0,
    );
    if (
      !validPrices ||
      [form.pnl, form.realizedR].some((value) => value?.trim() && numberFromJournal(value) === null)
    ) {
      setError("Enter valid numbers and positive prices.");
      return;
    }
    if ([form.before, form.after].some((value) => value.trim() && !safeChartLink(value.trim()))) {
      setError("Chart links must start with https:// or http://.");
      return;
    }
    const saved = {
      ...form,
      pair: form.pair.trim().toUpperCase(),
      account: form.account?.trim(),
      id: form.id || crypto.randomUUID(),
    };
    const next = form.id
      ? trades.map((trade) => (trade.id === saved.id ? saved : trade))
      : [saved, ...trades];
    if (save(next)) {
      setForm(null);
      const range = reviewPeriod(calendarDay(new Date()), period);
      if (range && (saved.date < range.start || saved.date > range.end)) {
        const savedMonth = saved.date.slice(0, 7);
        setPeriod(journalMonths.some((month) => month.value === savedMonth) ? savedMonth : "all");
      }
      if (account && saved.account !== account) setAccount("");
      if (outcome && saved.result !== outcome) setOutcome("");
      if (!saved.pair.includes(pair.trim().toUpperCase())) setPair("");
    }
  }

  const today = calendarDay(new Date());
  const range = ready ? reviewPeriod(today, period) : null;
  const accounts = [
    ...new Set(trades.flatMap((trade) => (trade.account ? [trade.account] : []))),
  ].sort();
  const filtered = trades.filter(
    (trade) =>
      (!account || trade.account === account) &&
      (!outcome || trade.result === outcome) &&
      trade.pair.includes(pair.trim().toUpperCase()),
  );
  const shown = tradesInPeriod(filtered, today, period)
    .slice()
    .sort((a, b) => journalDate(b.date).localeCompare(journalDate(a.date)));
  const stats = summarizeJournal(shown);
  const annualTrades = tradesInPeriod(filtered, today, JOURNAL_REVIEW_YEAR);
  const annualStats = summarizeJournal(annualTrades);
  const monthlyStats = journalMonths.map((month) => ({
    ...month,
    stats: summarizeJournal(tradesInPeriod(annualTrades, today, month.value)),
  }));
  const pnlText = (value: number | null) => (value === null ? "—" : money.format(value));
  const pnlColor = (value: number | null) =>
    value === null || value === 0
      ? "text-muted-foreground"
      : value > 0
        ? "text-success"
        : "text-destructive";

  return (
    <>
      <PageHeader
        title="Trading Journal"
        subtitle="Record trades and review monthly and annual performance."
        actions={
          <Button disabled={!ready} onClick={() => edit(emptyTrade())}>
            <Plus /> Add trade
          </Button>
        }
      />
      <div className="space-y-4 p-3 sm:p-6">
        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/35 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        {form && (
          <Panel title={form.id ? "Edit trade" : "Add trade"}>
            <form onSubmit={submit} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Trade date">
                  <Input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => change("date", e.target.value)}
                  />
                </Field>
                <Field label="Market">
                  <Input
                    required
                    placeholder="EURUSD"
                    value={form.pair}
                    onChange={(e) => change("pair", e.target.value)}
                  />
                </Field>
                <Field label="Direction">
                  <select
                    className={selectClass}
                    value={form.direction ?? ""}
                    onChange={(e) =>
                      change("direction", e.target.value as JournalTrade["direction"])
                    }
                  >
                    <option value="">Select</option>
                    <option>Long</option>
                    <option>Short</option>
                  </select>
                </Field>
                <Field label="Trading account">
                  <Input
                    list="journal-accounts"
                    value={form.account ?? ""}
                    onChange={(e) => change("account", e.target.value)}
                    placeholder="e.g. Funded account"
                  />
                </Field>
                <datalist id="journal-accounts">
                  {accounts.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                {(
                  [
                    ["entry", "Entry"],
                    ["stop", "Stop loss"],
                    ["target", "Take profit"],
                    ["exit", "Exit"],
                  ] as const
                ).map(([field, label]) => (
                  <Field key={field} label={label}>
                    <Input
                      inputMode="decimal"
                      value={form[field] ?? ""}
                      onChange={(e) => change(field, e.target.value)}
                    />
                  </Field>
                ))}
                <Field label="Risk">
                  <Input
                    value={form.risk}
                    onChange={(e) => change("risk", e.target.value)}
                    placeholder="e.g. 1% or €100"
                  />
                </Field>
                <Field label="Result">
                  <select
                    className={selectClass}
                    value={form.result}
                    onChange={(e) => change("result", e.target.value as Outcome)}
                  >
                    {outcomes.map((item) => (
                      <option key={item} value={item}>
                        {item === "BE" ? "Break-even" : item}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Net P/L (€)">
                  <Input
                    inputMode="decimal"
                    disabled={form.result === "Open"}
                    value={form.pnl ?? ""}
                    onChange={(e) => change("pnl", e.target.value)}
                  />
                </Field>
                <Field label="Realized result (R)">
                  <Input
                    inputMode="decimal"
                    disabled={form.result === "Open"}
                    value={form.realizedR ?? ""}
                    onChange={(e) => change("realizedR", e.target.value)}
                  />
                </Field>
                <Field label="Setup">
                  <Input
                    value={form.setup ?? ""}
                    onChange={(e) => change("setup", e.target.value)}
                    placeholder="e.g. H4 demand zone"
                  />
                </Field>
                <Field label="Followed trading plan?">
                  <select
                    className={selectClass}
                    value={form.plan ?? ""}
                    onChange={(e) => change("plan", e.target.value as JournalTrade["plan"])}
                  >
                    <option value="">Not reviewed</option>
                    <option>Yes</option>
                    <option>No</option>
                  </select>
                </Field>
                <Field label="MARKETMIND bias">
                  <select
                    className={selectClass}
                    value={form.bias ?? ""}
                    onChange={(e) => change("bias", e.target.value as JournalTrade["bias"])}
                  >
                    <option value="">Select</option>
                    <option>Positive</option>
                    <option>Neutral</option>
                    <option>Negative</option>
                  </select>
                </Field>
              </div>
              <Field label="Why did you enter this trade?">
                <Textarea
                  value={form.entryReason ?? ""}
                  onChange={(e) => change("entryReason", e.target.value)}
                  placeholder="Describe the setup and what triggered your entry."
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Chart before trade">
                  <Input
                    type="url"
                    value={form.before}
                    onChange={(e) => change("before", e.target.value)}
                  />
                </Field>
                <Field label="Chart after trade">
                  <Input
                    type="url"
                    value={form.after}
                    onChange={(e) => change("after", e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Notes">
                <Textarea
                  value={form.notes ?? ""}
                  onChange={(e) => change("notes", e.target.value)}
                  placeholder="What would you repeat or change?"
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setForm(null);
                    setError("");
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit">Save trade</Button>
              </div>
            </form>
          </Panel>
        )}

        <Panel
          title="Performance review"
          hint={range ? `${range.start} – ${range.end}` : undefined}
        >
          <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Period">
              <select
                className={selectClass}
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
              >
                <option value="week">This week</option>
                <option value="last-week">Last week</option>
                <option value="all">All time</option>
                <optgroup label={JOURNAL_REVIEW_YEAR}>
                  <option value={JOURNAL_REVIEW_YEAR}>Full year {JOURNAL_REVIEW_YEAR}</option>
                  {journalMonths.map((month) => (
                    <option key={month.value} value={month.value}>
                      {month.label} {JOURNAL_REVIEW_YEAR}
                    </option>
                  ))}
                </optgroup>
              </select>
            </Field>
            <Field label="Account">
              <select
                className={selectClass}
                value={account}
                onChange={(e) => setAccount(e.target.value)}
              >
                <option value="">All accounts</option>
                {accounts.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </Field>
            <Field label="Market">
              <Input
                value={pair}
                onChange={(e) => setPair(e.target.value)}
                placeholder="e.g. EURUSD"
              />
            </Field>
            <Field label="Result">
              <select
                className={selectClass}
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
              >
                <option value="">All results</option>
                {outcomes.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="mb-4 rounded-lg border border-border p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">2027 performance</h3>
                <p className="text-xs text-muted-foreground">
                  Select a month or the full year to review trades. Account, market and result filters apply.
                </p>
              </div>
              <Button
                size="sm"
                variant={period === JOURNAL_REVIEW_YEAR ? "default" : "outline"}
                aria-pressed={period === JOURNAL_REVIEW_YEAR}
                onClick={() => setPeriod(JOURNAL_REVIEW_YEAR)}
              >
                Full year 2027
              </Button>
            </div>
            <div className="mb-3 grid gap-2 sm:grid-cols-3">
              <div className="rounded-md bg-secondary/40 p-3">
                <p className="text-xs text-muted-foreground">Annual net P/L</p>
                <p className={`mt-1 break-words font-mono text-lg font-semibold ${pnlColor(annualStats.pnl)}`}>
                  {pnlText(annualStats.pnl)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {annualStats.pnlCount} / {annualStats.closed} closed trades with P/L
                </p>
              </div>
              <div className="rounded-md bg-secondary/40 p-3">
                <p className="text-xs text-muted-foreground">Annual gross profit</p>
                <p className={`mt-1 break-words font-mono text-lg font-semibold ${pnlColor(annualStats.grossProfit)}`}>
                  {pnlText(annualStats.grossProfit)}
                </p>
              </div>
              <div className="rounded-md bg-secondary/40 p-3">
                <p className="text-xs text-muted-foreground">Annual gross loss</p>
                <p className={`mt-1 break-words font-mono text-lg font-semibold ${pnlColor(annualStats.grossLoss)}`}>
                  {pnlText(annualStats.grossLoss)}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {monthlyStats.map((month) => (
                <button
                  key={month.value}
                  type="button"
                  aria-pressed={period === month.value}
                  onClick={() => setPeriod(month.value)}
                  className={`min-w-0 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${period === month.value ? "border-primary bg-primary/10" : "border-border hover:bg-secondary/50"}`}
                >
                  <span className="block text-xs font-medium text-foreground">{month.label}</span>
                  <span className={`mt-1 block break-words font-mono text-sm font-semibold ${pnlColor(month.stats.pnl)}`}>
                    {pnlText(month.stats.pnl)}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {month.stats.pnlCount} / {month.stats.closed} with P/L
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="mb-2 text-xs font-medium text-muted-foreground">
            Selected period{range ? `: ${range.start} – ${range.end}` : ": All time"}
          </div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-4">
            <Stat
              label="Trades"
              value={String(shown.length)}
              delta={`${stats.wins} W / ${stats.losses} L / ${stats.breakeven} BE · ${stats.open} open`}
            />
            <Stat
              label="Win rate"
              value={percentage(stats.winRate)}
              delta="Wins ÷ wins and losses"
            />
            <Stat
              label="Net P/L"
              value={stats.pnl === null ? "—" : money.format(stats.pnl)}
              delta={`${stats.pnlCount} / ${stats.closed} closed trades with P/L`}
              tone={
                stats.pnl === null || stats.pnl === 0
                  ? "neutral"
                  : stats.pnl > 0
                    ? "positive"
                    : "negative"
              }
            />
            <Stat
              label="Gross profit"
              value={pnlText(stats.grossProfit)}
              tone="positive"
              delta="Sum of positive P/L"
            />
            <Stat
              label="Gross loss"
              value={pnlText(stats.grossLoss)}
              tone="negative"
              delta="Sum of negative P/L"
            />
            <Stat
              label="Average planned R:R"
              value={stats.averageReward === null ? "—" : `1 : ${stats.averageReward.toFixed(2)}`}
            />
            <Stat
              label="Average realized R"
              value={stats.averageR === null ? "—" : `${stats.averageR.toFixed(2)} R`}
            />
            <Stat
              label="Plan adherence"
              value={percentage(stats.adherence)}
              delta={`${stats.followed} / ${stats.withPlan} reviewed trades`}
            />
          </div>
        </Panel>

        <Panel title="Trade history" hint="Saved in this browser">
          {!shown.length ? (
            <p className="text-sm text-muted-foreground">
              {trades.length ? "No trades match these filters." : "No trades recorded yet."}
            </p>
          ) : (
            <div className="space-y-2">
              {shown.map((trade) => {
                const links = [
                  [trade.before, "Before"],
                  [trade.after, "After"],
                ] as const;
                const reward = plannedReward(trade);
                const pnl = numberFromJournal(trade.pnl);
                return (
                  <article
                    key={trade.id}
                    className="rounded-lg border border-border p-3 text-sm sm:p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold">{trade.pair}</span>
                      {trade.direction && <span>{trade.direction}</span>}
                      <span className="font-mono text-xs text-muted-foreground">
                        {journalDate(trade.date)}
                      </span>
                      {trade.account && (
                        <span className="text-xs text-muted-foreground">{trade.account}</span>
                      )}
                      <span
                        className={
                          trade.result === "Win"
                            ? "text-success"
                            : trade.result === "Loss"
                              ? "text-destructive"
                              : "text-muted-foreground"
                        }
                      >
                        {trade.result}
                      </span>
                      {trade.result !== "Open" && pnl !== null && (
                        <span className="font-mono">{money.format(pnl)}</span>
                      )}
                      <div className="ml-auto flex gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Edit trade"
                          onClick={() => {
                            edit(trade);
                            window.scrollTo({ top: 0 });
                          }}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Delete trade"
                          onClick={() => setConfirmId(trade.id)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                    {confirmId === trade.id && (
                      <div className="flex flex-wrap items-center gap-2 py-2">
                        <span>Delete this trade?</span>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => {
                            if (save(trades.filter((item) => item.id !== trade.id))) {
                              setConfirmId(null);
                              if (form?.id === trade.id) setForm(null);
                            }
                          }}
                        >
                          Delete
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setConfirmId(null)}>
                          Cancel
                        </Button>
                      </div>
                    )}
                    <details>
                      <summary className="cursor-pointer text-xs text-muted-foreground">
                        Trade details
                      </summary>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-xs">
                        {(
                          [
                            ["Entry", trade.entry],
                            ["SL", trade.stop],
                            ["TP", trade.target],
                            ["Exit", trade.exit],
                            ["Risk", trade.risk],
                            ["R:R", reward === null ? "" : `1 : ${reward.toFixed(2)}`],
                            [
                              "Result",
                              trade.result !== "Open" && trade.realizedR
                                ? `${trade.realizedR} R`
                                : "",
                            ],
                            ["Setup", trade.setup],
                            ["Plan followed", trade.plan],
                            ["Bias", trade.bias],
                          ] as const
                        )
                          .filter(([, value]) => value)
                          .map(([label, value]) => (
                            <span key={label}>
                              <span className="text-muted-foreground">{label} </span>
                              {value}
                            </span>
                          ))}
                        {links.map(([value, label]) => {
                          const href = safeChartLink(value);
                          return (
                            href && (
                              <a
                                key={label}
                                href={href}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1 text-primary hover:underline"
                              >
                                {label} <ExternalLink className="size-3" />
                              </a>
                            )
                          );
                        })}
                      </div>
                      {trade.entryReason && (
                        <div className="mt-2 text-xs">
                          <p className="font-medium">Entry reason</p>
                          <p className="whitespace-pre-wrap break-words">{trade.entryReason}</p>
                        </div>
                      )}
                      {trade.notes && (
                        <p className="mt-2 whitespace-pre-wrap break-words text-xs">
                          {trade.notes}
                        </p>
                      )}
                    </details>
                  </article>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
