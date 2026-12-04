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
