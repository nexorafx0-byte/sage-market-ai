import { describe, expect, it } from "vitest";

import {
  journalMonths,
  reviewPeriod,
  summarizeJournal,
  tradesInPeriod,
  type JournalTrade,
} from "./trading-journal";

const today = "2026-12-29";
const trade = (date: string, pnl: string, result: JournalTrade["result"] = "Win"): JournalTrade => ({
  id: date + pnl,
  date,
  pair: "EURUSD",
  result,
  pnl,
  entry: "",
  risk: "",
  before: "",
  after: "",
});

describe("2027 journal performance", () => {
  it("supports all twelve calendar months and the entire year", () => {
    expect(journalMonths.map((month) => month.value)).toEqual([
      "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06",
      "2027-07", "2027-08", "2027-09", "2027-10", "2027-11", "2027-12",
    ]);
    expect(reviewPeriod(today, "2027")).toEqual({ start: "2027-01-01", end: "2027-12-31" });
    expect(reviewPeriod(today, "2027-02")).toEqual({ start: "2027-02-01", end: "2027-02-28" });
    expect(reviewPeriod(today, "2027-12")).toEqual({ start: "2027-12-01", end: "2027-12-31" });
    expect(reviewPeriod(today, "all")).toBeNull();
    expect(reviewPeriod(today, "week")).toEqual({ start: "2026-12-28", end: "2027-01-03" });
    expect(reviewPeriod(today, "last-week")).toEqual({ start: "2026-12-21", end: "2026-12-27" });
  });

  it("reconciles all monthly net results with yearly P/L, excluding open and out-of-year trades", () => {
    const trades = [
      trade("2026-12-31", "1000"),
      trade("2027-01-01", "100"),
      trade("2027-01-31", "-30", "Loss"),
      trade("2027-02-01", "-20", "Loss"),
      trade("2027-06-01", "999", "Open"),
      trade("2027-08-01", ""),
      trade("2027-12-31", "50,5"),
      trade("2028-01-01", "1000"),
    ];
    const year = summarizeJournal(tradesInPeriod(trades, today, "2027"));
    expect(year.pnl).toBe(100.5);
    expect(year.grossProfit).toBe(150.5);
    expect(year.grossLoss).toBe(-50);
    expect(year.pnlCount).toBe(4);
    expect(year.closed).toBe(5);
    expect(year.open).toBe(1);
    expect(summarizeJournal(tradesInPeriod(trades, today, "2027-01")).pnl).toBe(70);
    expect(summarizeJournal(tradesInPeriod(trades, today, "2027-02")).pnl).toBe(-20);
    const monthlyNet = journalMonths.reduce(
      (sum, month) => sum + (summarizeJournal(tradesInPeriod(trades, today, month.value)).pnl ?? 0),
      0,
    );
    expect(monthlyNet).toBe(year.pnl);
  });

  it("distinguishes no recorded P/L from a genuine zero result", () => {
    expect(summarizeJournal([]).pnl).toBeNull();
    expect(summarizeJournal([trade("2027-03-01", "")]).grossProfit).toBeNull();
    const zero = summarizeJournal([trade("2027-03-01", "0", "BE")]);
    expect(zero.pnl).toBe(0);
    expect(zero.grossProfit).toBe(0);
    expect(zero.grossLoss).toBe(0);
  });
});
