import type { CotWeekReal } from "./market-types";

export type ScoreFactor = { label: string; value: string; score: number };
export type AssetScore = { date: string; score: number; factors: ScoreFactor[] };
type AnnualPoint = { periodEnd: string; value: number };
type AnnualMetric = { label: string; history: AnnualPoint[] };

const limit = (value: number) => Math.max(-10, Math.min(10, value));
const signed = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
const day = 86_400_000;

function point(date: string, factors: ScoreFactor[]): AssetScore {
  return {
    date,
    score: Math.round(factors.reduce((sum, factor) => sum + factor.score, 0) / factors.length),
    factors,
  };
}

export function stockScores(metrics: AnnualMetric[]): AssetScore[] {
  const periods = new Map<string, ScoreFactor[]>();
  for (const { label, history } of metrics) {
    for (const [index, latest] of history.entries()) {
      const prior = history[index + 1];
      if (!prior || prior.value === 0) continue;
      const days = (Date.parse(latest.periodEnd) - Date.parse(prior.periodEnd)) / day;
      if (days < 350 || days > 380) continue;
      const change = ((latest.value - prior.value) / Math.abs(prior.value)) * 100;
      if (!Number.isFinite(change)) continue;
      const factors = periods.get(latest.periodEnd) ?? [];
      factors.push({ label, value: `${signed(change)}% YoY`, score: limit(change / 2) });
      periods.set(latest.periodEnd, factors);
    }
  }
  return [...periods]
    .filter(([, factors]) => factors.length >= 2)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, factors]) => point(date, factors));
}

export function cryptoScores(weeks: CotWeekReal[]): AssetScore[] {
  return [...weeks]
    .filter(({ openInterest, net }) => openInterest > 0 && Number.isFinite(net))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((week, index, history) => {
      const share = (week.net / week.openInterest) * 100;
      const factors = [
        {
          label: "Speculative positioning",
          value: `${signed(share)}% of open interest`,
          score: limit(share / 2),
        },
      ];
      const prior = history[index - 1];
      if (prior) {
        const shift = share - (prior.net / prior.openInterest) * 100;
        factors.push({
          label: "Change since previous report",
          value: `${signed(shift)} percentage points`,
          score: limit(shift),
        });
      }
      return point(week.date, factors);
    });
}
