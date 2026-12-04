import {
  REFERENCE_CURRENCIES,
  REFERENCE_INSTRUMENTS,
  type ReferencePoint,
} from "./reference-charts";

type Rates = Map<string, Map<string, number>>;
const MAX_AGE = 30 * 60_000;
let cached: { rates: Rates; fetchedAt: number } | undefined;
let refresh: Promise<{ rates: Rates; stale: boolean }> | undefined;

async function fetchRates(): Promise<Rates> {
  const start = new Date();
  start.setUTCFullYear(start.getUTCFullYear() - 5);
  const series = `D.${REFERENCE_CURRENCIES.join("+")}.EUR.SP00.A`;
  const url = new URL(`https://data-api.ecb.europa.eu/service/data/EXR/${series}`);
  url.search = new URLSearchParams({
    startPeriod: start.toISOString().slice(0, 10),
    format: "csvdata",
    detail: "dataonly",
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`ECB Data Portal returned HTTP ${response.status}`);

  const [header, ...rows] = (await response.text())
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  const columns = header?.split(",") ?? [];
  const currencyColumn = columns.indexOf("CURRENCY");
  const dateColumn = columns.indexOf("TIME_PERIOD");
  const valueColumn = columns.indexOf("OBS_VALUE");
  if ([currencyColumn, dateColumn, valueColumn].includes(-1)) {
    throw new Error("Unrecognized ECB rate feed");
  }

  const rates: Rates = new Map(REFERENCE_CURRENCIES.map((currency) => [currency, new Map()]));
  for (const row of rows) {
    const cells = row.split(",");
    const date = cells[dateColumn];
    const currency = cells[currencyColumn];
    const rate = Number(cells[valueColumn]);
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && currency && Number.isFinite(rate) && rate > 0) {
      rates.get(currency)?.set(date, rate);
    }
  }
  if (![...rates.values()].some((seriesRates) => seriesRates.size)) {
    throw new Error("ECB Data Portal returned no exchange rates");
  }
  return rates;
}

function readRates() {
  if (cached && Date.now() - cached.fetchedAt < MAX_AGE) {
    return Promise.resolve({ rates: cached.rates, stale: false });
  }
  refresh ??= fetchRates()
    .then((rates) => {
      cached = { rates, fetchedAt: Date.now() };
      return { rates, stale: false };
    })
    .catch((error: unknown) => {
      if (cached) return { rates: cached.rates, stale: true };
      throw error;
    })
    .finally(() => {
      refresh = undefined;
    });
  return refresh;
}

function buildPair(rates: Rates, id: string): ReferencePoint[] {
  const base = id.slice(0, 3);
  const quote = id.slice(3);
  const baseRates = rates.get(base);
  const quoteRates = rates.get(quote);
  const dates = baseRates ?? quoteRates;
  if (!dates) return [];
  return Array.from(dates.keys())
    .sort()
    .flatMap((date) => {
      const basePerEuro = base === "EUR" ? 1 : baseRates?.get(date);
      const quotePerEuro = quote === "EUR" ? 1 : quoteRates?.get(date);
      return basePerEuro && quotePerEuro ? [{ date, rate: quotePerEuro / basePerEuro }] : [];
    });
}

export async function getReferenceChartData(instrument: string, watch: string[]) {
  const { rates, stale } = await readRates();
  const points = buildPair(rates, instrument);
  const latest: Record<string, ReferencePoint> = {};
  for (const { id } of REFERENCE_INSTRUMENTS.filter(({ id }) => watch.includes(id))) {
    const point = (id === instrument ? points : buildPair(rates, id)).at(-1);
    if (point) latest[id] = point;
  }
  return { points, latest, stale };
}
