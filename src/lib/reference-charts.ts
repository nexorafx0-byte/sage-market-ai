import { MARKET_SYMBOLS } from "./seasonality-types";

export const ECB_RATES_URL =
  "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html";

export const REFERENCE_INSTRUMENTS = MARKET_SYMBOLS.filter(
  (instrument) => "fred" in instrument && /^(FX|ECB):/.test(instrument.fred ?? ""),
).map(({ id, group }) => ({ id, group, label: `${id.slice(0, 3)}/${id.slice(3)}` }));

export const REFERENCE_CURRENCIES = [
  ...new Set(REFERENCE_INSTRUMENTS.flatMap(({ id }) => [id.slice(0, 3), id.slice(3)])),
]
  .filter((currency) => currency !== "EUR")
  .sort();

export type ReferencePoint = { date: string; rate: number };

export function formatReferenceRate(rate: number) {
  return rate.toLocaleString("en-GB", { maximumFractionDigits: 6, minimumFractionDigits: 2 });
}

export type CandleInterval = "weekly" | "monthly";

export type ReferenceCandle = {
  date: string;
  firstObservation: string;
  lastObservation: string;
  open: number;
  high: number;
  low: number;
  close: number;
  wick: [number, number];
};

// The reference series is ordered by date. Empty periods stay absent.
export function aggregateReferenceCandles(
  points: readonly ReferencePoint[],
  interval: CandleInterval,
): ReferenceCandle[] {
  const candles: ReferenceCandle[] = [];
  for (const { date, rate } of points) {
    const start = new Date(`${date}T00:00:00Z`);
    if (interval === "weekly") {
      start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    } else {
      start.setUTCDate(1);
    }
    const key = start.toISOString().slice(0, 10);
    const candle = candles.at(-1);
    if (candle?.date === key) {
      candle.lastObservation = date;
      candle.close = rate;
      candle.high = Math.max(candle.high, rate);
      candle.low = Math.min(candle.low, rate);
      candle.wick = [candle.low, candle.high];
    } else {
      candles.push({
        date: key,
        firstObservation: date,
        lastObservation: date,
        open: rate,
        high: rate,
        low: rate,
        close: rate,
        wick: [rate, rate],
      });
    }
  }
  return candles;
}
