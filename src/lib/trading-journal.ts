import { calendarDay, calendarWeek, addCalendarDays } from "./economic-calendar";

export const outcomes = ["Open", "Win", "Loss", "BE"] as const;
export type Outcome = (typeof outcomes)[number];
export const confluences = ["Supply & Demand", "Volume Profile", "COT", "Seasonality"] as const;

export type JournalTrade = {
  id: string;
  date: string;
  pair: string;
  direction?: "Long" | "Short" | "";
  account?: string;
  setup?: string;
  entry: string;
  stop?: string;
  target?: string;
  exit?: string;
  risk: string;
  result: Outcome;
  pnl?: string;
  realizedR?: string;
  plan?: "Yes" | "No" | "";
  bias?: "Positive" | "Neutral" | "Negative" | "";
  checks?: (typeof confluences)[number][];
  notes?: string;
  before: string;
  after: string;
};

export function journalDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : calendarDay(new Date(date));
}

export function reviewPeriod(today: string, period: string) {
  if (period === "all") return null;
  return calendarWeek(period === "last-week" ? addCalendarDays(today, -7) : today);
}

export function numberFromJournal(value?: string) {
  if (!value?.trim()) return null;
  const parsed = Number(value.trim().replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

export function plannedReward(trade: JournalTrade) {
  const entry = numberFromJournal(trade.entry);
  const stop = numberFromJournal(trade.stop);
  const target = numberFromJournal(trade.target);
  if (
    !trade.direction ||
    entry == null ||
    stop == null ||
    target == null ||
    Math.min(entry, stop, target) <= 0
  )
    return null;
  const sign = trade.direction === "Long" ? 1 : -1;
  const risk = sign * (entry - stop);
  const reward = sign * (target - entry);
  return risk > 0 && reward > 0 ? reward / risk : null;
}

export function summarizeJournal(trades: JournalTrade[]) {
  const closed = trades.filter((trade) => trade.result !== "Open");
  const wins = closed.filter((trade) => trade.result === "Win").length;
  const losses = closed.filter((trade) => trade.result === "Loss").length;
  const followed = closed.filter((trade) => trade.plan === "Yes").length;
  const withPlan = closed.filter((trade) => trade.plan === "Yes" || trade.plan === "No").length;
  const numbers = (select: (trade: JournalTrade) => number | null) =>
    closed.map(select).filter((value): value is number => value !== null);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const pnl = numbers((trade) => numberFromJournal(trade.pnl));
  const ratios = numbers(plannedReward);
  const realized = numbers((trade) => numberFromJournal(trade.realizedR));
  return {
    wins,
    losses,
    breakeven: closed.length - wins - losses,
    open: trades.length - closed.length,
    winRate: wins + losses ? (100 * wins) / (wins + losses) : null,
    pnl: pnl.length ? sum(pnl) : null,
    pnlCount: pnl.length,
    closed: closed.length,
    averageReward: ratios.length ? sum(ratios) / ratios.length : null,
    averageR: realized.length ? sum(realized) / realized.length : null,
    adherence: withPlan ? (100 * followed) / withPlan : null,
    followed,
    withPlan,
  };
}

export function safeChartLink(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}
