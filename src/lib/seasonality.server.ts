// Real seasonality from free daily prices (FRED and ECB public CSV, no key).

import { SEASONALITY_SYMBOLS } from "./seasonality-types";
import type { SeasonalPoint, SeasonalityResult } from "./seasonality-types";

const SK_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Okt",
  "Nov",
  "Dec",
];

type Bar = { t: number; c: number };

const cache = new Map<string, { at: number; data: Bar[] }>();
const TTL = 1000 * 60 * 60 * 6;

// FRED daily USD rates: [series, true when quoted as USD per unit of the currency]
const USD_RATES: Record<string, [string, boolean]> = {
  EUR: ["DEXUSEU", true], GBP: ["DEXUSUK", true], AUD: ["DEXUSAL", true], NZD: ["DEXUSNZ", true],
  JPY: ["DEXJPUS", false], CHF: ["DEXSZUS", false], CAD: ["DEXCAUS", false], MXN: ["DEXMXUS", false],
  ZAR: ["DEXSFUS", false], SEK: ["DEXSDUS", false], NOK: ["DEXNOUS", false],
};

async function fetchFred(series: string): Promise<Map<string, number>> {
  const hit = cache.get(series);
  if (hit && Date.now() - hit.at < TTL) return new Map(hit.data.map((b) => [new Date(b.t * 1000).toISOString().slice(0, 10), b.c]));
  const out = new Map<string, number>();
  try {
    const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(series)}`, {
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return out;
    const text = await res.text();
    for (const line of text.split("\n").slice(1)) {
      const [d, v] = line.trim().split(",");
      const n = Number(v);
      if (d && v && v !== "." && Number.isFinite(n) && n > 0) out.set(d, n);
    }
    cache.set(series, { at: Date.now(), data: [...out].map(([d, c]) => ({ t: Date.parse(d) / 1000, c })) });
  } catch {}
  return out;
}

// USD value of one unit of the currency, by date
async function usdValue(ccy: string): Promise<Map<string, number> | null> {
  if (ccy === "USD") return null;
  const cfg = USD_RATES[ccy];
  if (!cfg) return new Map();
  const m = await fetchFred(cfg[0]);
  return cfg[1] ? m : new Map([...m].map(([d, v]) => [d, 1 / v]));
}

// ECB daily reference rates: units of the currency per one euro.
async function fetchEcb(ccy: string): Promise<Map<string, number>> {
  const cacheKey = `ECB:${ccy}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL) {
    return new Map(hit.data.map((b) => [new Date(b.t * 1000).toISOString().slice(0, 10), b.c]));
  }
  const out = new Map<string, number>();
  try {
    const url = `https://data-api.ecb.europa.eu/service/data/EXR/D.${ccy}.EUR.SP00.A?startPeriod=1999-01-01&format=csvdata`;
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) return out;
    const lines = (await res.text()).trim().split(/\r?\n/);
    const headers = lines[0]?.split(",") ?? [];
    const dateIndex = headers.indexOf("TIME_PERIOD");
    const valueIndex = headers.indexOf("OBS_VALUE");
    if (dateIndex < 0 || valueIndex < 0) return out;
    for (const line of lines.slice(1)) {
      const columns = line.split(",");
      const d = columns[dateIndex];
      const n = Number(columns[valueIndex]);
      if (d && Number.isFinite(n) && n > 0) out.set(d, n);
    }
    cache.set(cacheKey, { at: Date.now(), data: [...out].map(([d, c]) => ({ t: Date.parse(d) / 1000, c })) });
  } catch {}
  return out;
}

// Units of the currency per euro; null represents EUR itself.
async function eurRate(ccy: string): Promise<Map<string, number> | null> {
  return ccy === "EUR" ? null : fetchEcb(ccy);
}

async function fetchDaily(spec: string): Promise<Bar[]> {
  const since = new Date(Date.now() - 26 * 365 * 86400000).toISOString().slice(0, 10);
  let series: Map<string, number>;
  if (spec.startsWith("FX:")) {
    const pair = spec.slice(3);
    const [base, quote] = await Promise.all([usdValue(pair.slice(0, 3)), usdValue(pair.slice(3, 6))]);
    const dates = [...(base ?? quote ?? new Map()).keys()];
    series = new Map();
    for (const d of dates) {
      const b = base ? base.get(d) : 1;
      const q = quote ? quote.get(d) : 1;
      if (b && q) series.set(d, b / q);
    }
  } else if (spec.startsWith("ECB:")) {
    const pair = spec.slice(4);
    const [base, quote] = await Promise.all([eurRate(pair.slice(0, 3)), eurRate(pair.slice(3, 6))]);
    const dates = [...(base ?? quote ?? new Map()).keys()];
    series = new Map();
    for (const d of dates) {
      const b = base ? base.get(d) : 1;
      const q = quote ? quote.get(d) : 1;
      if (b && q) series.set(d, q / b);
    }
  } else {
    series = await fetchFred(spec);
  }
  return [...series]
    .filter(([d]) => d >= since)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([d, c]) => ({ t: Date.parse(d) / 1000, c }));
}

function dayKey(d: Date) {
  return `${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function allKeys() {
  const keys: { key: string; label: string; dayIndex: number }[] = [];
  const base = Date.UTC(2001, 0, 1); // non-leap year -> 365 days
  for (let i = 0; i < 365; i++) {
    const d = new Date(base + i * 86400000);
    keys.push({
      key: dayKey(d),
      label: `${String(d.getUTCDate()).padStart(2, "0")} ${SK_MONTHS[d.getUTCMonth()]}`,
      dayIndex: i + 1,
    });
  }
  return keys;
}

export async function buildSeasonality(
  symbolId: string,
  years: number,
): Promise<SeasonalityResult | null> {
  const meta =
    SEASONALITY_SYMBOLS.find((s) => s.id === symbolId) ?? SEASONALITY_SYMBOLS[0];
  const bars = await fetchDaily(meta.fred);
  if (bars.length < 200) return null;

  const nowYear = new Date().getUTCFullYear();
  const startYear = nowYear - years;

  // zoskupenie po rokoch
  const byYear = new Map<number, Bar[]>();
  for (const b of bars) {
    const y = new Date(b.t * 1000).getUTCFullYear();
    if (y < startYear || y >= nowYear) continue; // completed years only
    const arr = byYear.get(y) ?? [];
    arr.push(b);
    byYear.set(y, arr);
  }

  const keys = allKeys();
  const acc = new Map<string, number[]>();
  keys.forEach((k) => acc.set(k.key, []));
  const monthly: number[][] = Array.from({ length: 12 }, () => []);

  const yearList = [...byYear.keys()].sort((a, b) => a - b);
  const yearly: { year: number; closes: number[] }[] = [];
  for (const y of yearList) {
    const arr = byYear.get(y)!.sort((a, b) => a.t - b.t);
    if (arr.length < 150) continue;
    const base = arr[0].c;
    // map day -> cumulative change
    const perDay = new Map<string, number>();
    for (const b of arr) {
      const d = new Date(b.t * 1000);
      perDay.set(dayKey(d), ((b.c - base) / base) * 100);
    }
    const closeBy = new Map<string, number>();
    for (const b of arr) closeBy.set(dayKey(new Date(b.t * 1000)), b.c);
    let lc = arr[0].c;
    yearly.push({ year: y, closes: keys.map((k) => { const c = closeBy.get(k.key); if (c != null) lc = c; return Number(lc.toPrecision(7)); }) });
    let last = 0;
    for (const k of keys) {
      const v = perDay.get(k.key);
      if (v != null) last = v;
      acc.get(k.key)!.push(last);
    }
    // monthly returns
    const monthFirst = new Map<number, number>();
    const monthLast = new Map<number, number>();
    for (const b of arr) {
      const m = new Date(b.t * 1000).getUTCMonth();
      if (!monthFirst.has(m)) monthFirst.set(m, b.c);
      monthLast.set(m, b.c);
    }
    for (let m = 0; m < 12; m++) {
      const f = monthFirst.get(m);
      const l = monthLast.get(m);
      if (f != null && l != null) monthly[m].push(((l - f) / f) * 100);
    }
  }

  const sampleYears = yearList.length;
  if (sampleYears === 0) return null;

  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const rawPath = keys.map((k) => ({ ...k, value: avg(acc.get(k.key)!), years: acc.get(k.key)!.length }));
  const avgAnnual = rawPath[rawPath.length - 1]?.value ?? 0;

  const path: SeasonalPoint[] = rawPath.map((p, i) => ({
    key: p.key,
    label: p.label,
    dayIndex: p.dayIndex,
    value: Math.round(p.value * 100) / 100,
    detrended: Math.round((p.value - (avgAnnual * i) / (rawPath.length - 1)) * 100) / 100,
    years: p.years,
  }));

  const months = monthly.map((xs, i) => ({
    month: SK_MONTHS[i],
    value: Math.round(avg(xs) * 100) / 100,
    positive: xs.filter((x) => x > 0).length,
    total: xs.length,
  }));

  return {
    symbol: meta.id,
    label: meta.label,
    years,
    sampleYears,
    firstYear: yearList[0],
    lastYear: yearList[yearList.length - 1],
    path,
    months,
    avgAnnual: Math.round(avgAnnual * 100) / 100,
    yearly,
    source: meta.fred.startsWith("ECB:")
      ? "ECB · daily euro reference rates · derived cross"
      : `FRED · ${meta.fred.startsWith("FX:") ? "daily USD exchange rates" : meta.fred} · daily closing prices`,
    updatedAt: new Date().toISOString(),
  };
}
