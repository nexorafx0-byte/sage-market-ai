import type { Candle } from "./backtest-types";

export const BACKTEST_INDICATORS = [
  { id: "ema20", label: "EMA 20", color: "#38bdf8" },
  { id: "ema50", label: "EMA 50", color: "#fbbf24" },
  { id: "sma200", label: "SMA 200", color: "#c084fc" },
  { id: "bollinger", label: "Bollinger (20, 2)", color: "#f472b6" },
  { id: "volume", label: "Volume", color: "#94a3b8" },
] as const;

export type BacktestIndicator = (typeof BACKTEST_INDICATORS)[number]["id"];
type Point = { time: number; value: number };

export function backtestIndicatorLines(
  candles: readonly Candle[],
  indicator: Exclude<BacktestIndicator, "volume">,
): Point[][] {
  const values: Point[] = [];
  const upper: Point[] = [];
  const lower: Point[] = [];
  const period = indicator === "sma200" ? 200 : indicator === "ema50" ? 50 : 20;
  const exponential = indicator === "ema20" || indicator === "ema50";
  const alpha = 2 / (period + 1);
  let sum = 0;
  let previousEma = 0;

  candles.forEach(({ close, time }, index) => {
    sum += close;
    if (index >= period) sum -= candles[index - period].close;
    if (index < period - 1) return;
    const mean = sum / period;
    const value = exponential && index >= period ? alpha * close + (1 - alpha) * previousEma : mean;
    previousEma = value;
    values.push({ time, value });

    if (indicator === "bollinger") {
      let squaredDeviation = 0;
      for (let offset = 0; offset < period; offset += 1) {
        squaredDeviation += (candles[index - offset].close - mean) ** 2;
      }
      const width = 2 * Math.sqrt(squaredDeviation / period);
      upper.push({ time, value: mean + width });
      lower.push({ time, value: mean - width });
    }
  });

  return indicator === "bollinger" ? [values, upper, lower] : [values];
}
