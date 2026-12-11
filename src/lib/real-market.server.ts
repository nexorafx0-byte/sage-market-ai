// Real market data: CFTC (COT),
// World Bank (inflation, GDP), FRED (policy rates, prices -> seasonality, trend, S&D zones).
// Optionally FRED (if a valid FRED_API_KEY is set) for monthly US inflation.

import { cotScoringGroup } from "./cot-scoring";
import type { FundamentCategory, FundamentRow } from "./mock-data";
import type {
  CotWeekReal,
  InstrumentDetailReal,
  MarketAnalysis,
  MacroSourceReal,
} from "./market-types";

export type { CotWeekReal, InstrumentDetailReal, MarketAnalysis, MacroSourceReal };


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

const clamp = (v: number, lo = -10, hi = 10) => Math.max(lo, Math.min(hi, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

function fmtDate(iso: string) {
  const d = new Date(iso);
  return `${String(d.getUTCDate()).padStart(2, "0")} ${SK_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

async function getJson<T>(url: string, headers?: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "TradingAnalyzerAI/1.0", ...(headers ?? {}) },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Meta                                                                */
/* ------------------------------------------------------------------ */

type Ccy = "USD" | "EUR" | "GBP" | "JPY" | "CHF" | "AUD" | "CAD" | "NZD";

const CCY: Record<Ccy, { bis: string; wb: string; cot: string; bank: string }> = {
  USD: { bis: "US", wb: "USA", cot: "098662", bank: "Federal Reserve" },
  EUR: { bis: "XM", wb: "EMU", cot: "099741", bank: "ECB" },
  GBP: { bis: "GB", wb: "GBR", cot: "096742", bank: "Bank of England" },
  JPY: { bis: "JP", wb: "JPN", cot: "097741", bank: "Bank of Japan" },
  CHF: { bis: "CH", wb: "CHE", cot: "092741", bank: "SNB" },
  AUD: { bis: "AU", wb: "AUS", cot: "232741", bank: "RBA" },
  CAD: { bis: "CA", wb: "CAN", cot: "090741", bank: "Bank of Canada" },
  NZD: { bis: "NZ", wb: "NZL", cot: "112741", bank: "RBNZ" },
};

const FX_PAIRS: [Ccy, Ccy][] = [
  ["EUR", "USD"],
  ["GBP", "USD"],
  ["USD", "JPY"],
  ["USD", "CHF"],
  ["USD", "CAD"],
  ["AUD", "USD"],
  ["NZD", "USD"],
  ["EUR", "GBP"],
  ["EUR", "JPY"],
  ["EUR", "CHF"],
  ["EUR", "AUD"],
  ["EUR", "CAD"],
  ["EUR", "NZD"],
  ["GBP", "JPY"],
  ["GBP", "CHF"],
  ["GBP", "AUD"],
  ["GBP", "CAD"],
  ["GBP", "NZD"],
  ["AUD", "JPY"],
  ["AUD", "NZD"],
  ["AUD", "CAD"],
  ["CAD", "JPY"],
  ["CHF", "JPY"],
  ["NZD", "JPY"],
];

const NON_FX: {
  pair: string;
  cot: string;
  category: FundamentCategory;
  kind: "commodity" | "index";
}[] = [
  { pair: "XAUUSD", cot: "088691", category: "Commodities", kind: "commodity" },
  { pair: "XAGUSD", cot: "084691", category: "Commodities", kind: "commodity" },
  { pair: "XPTUSD", cot: "076651", category: "Commodities", kind: "commodity" },
  { pair: "COPPER", cot: "085692", category: "Commodities", kind: "commodity" },
  { pair: "WTI (US Oil)", cot: "067651", category: "Commodities", kind: "commodity" },
  { pair: "NATGAS", cot: "023651", category: "Commodities", kind: "commodity" },
  { pair: "WHEAT", cot: "001602", category: "Commodities", kind: "commodity" },
  { pair: "US500 (S&P 500)", cot: "13874A", category: "Indices", kind: "index" },
  { pair: "US100 (Nasdaq)", cot: "209742", category: "Indices", kind: "index" },
  { pair: "US30 (Dow)", cot: "124603", category: "Indices", kind: "index" },
  { pair: "US2000 (Russell)", cot: "239742", category: "Indices", kind: "index" },
  { pair: "BTCUSD", cot: "133741", category: "Commodities", kind: "commodity" },
  { pair: "US_DXY (Dollar index)", cot: "098662", category: "Indices", kind: "index" },
];

/* ------------------------------------------------------------------ */
/* CFTC — Commitments of Traders                                       */
/* ------------------------------------------------------------------ */

type CotRow = {
  code: string;
  date: string;
  oi: number;
  nc: { l: number; s: number };
  cm: { l: number; s: number };
  rt: { l: number; s: number };
};

async function fetchCot(codes: string[]): Promise<Map<string, CotRow[]>> {
  const inList = codes.map((c) => `'${c}'`).join(",");
  const fields = [
    "cftc_contract_market_code",
    "report_date_as_yyyy_mm_dd",
    "open_interest_all",
    "noncomm_positions_long_all",
    "noncomm_positions_short_all",
    "comm_positions_long_all",
    "comm_positions_short_all",
    "nonrept_positions_long_all",
    "nonrept_positions_short_all",
  ].join(",");
  const url =
    "https://publicreporting.cftc.gov/resource/6dca-aqww.json" +
    `?$select=${fields}` +
    `&$where=${encodeURIComponent(`cftc_contract_market_code in (${inList})`)}` +
    "&$order=report_date_as_yyyy_mm_dd%20DESC&$limit=6000";

  const raw = await getJson<Record<string, string>[]>(url);
  const map = new Map<string, CotRow[]>();
  if (!raw) return map;

  const n = (v?: string) => Number(v ?? 0) || 0;
  for (const row of raw) {
    const code = row["cftc_contract_market_code"];
    const item: CotRow = {
      code,
      date: row["report_date_as_yyyy_mm_dd"],
      oi: n(row["open_interest_all"]),
      nc: { l: n(row["noncomm_positions_long_all"]), s: n(row["noncomm_positions_short_all"]) },
      cm: { l: n(row["comm_positions_long_all"]), s: n(row["comm_positions_short_all"]) },
      rt: { l: n(row["nonrept_positions_long_all"]), s: n(row["nonrept_positions_short_all"]) },
    };
    const arr = map.get(code) ?? [];
    arr.push(item);
    map.set(code, arr);
  }
  for (const arr of map.values()) arr.sort((a, b) => (a.date < b.date ? 1 : -1));
  return map;
}

function cotWeeks(rows: CotRow[], group: "noncommercial" | "commercial" | "retail"): CotWeekReal[] {
  const pick = (r: CotRow) => (group === "noncommercial" ? r.nc : group === "commercial" ? r.cm : r.rt);
  return rows.slice(0, 6).map((r, i) => {
    const cur = pick(r);
    const prev = rows[i + 1] ? pick(rows[i + 1]) : cur;
    const total = cur.l + cur.s || 1;
    return {
      date: fmtDate(r.date),
      longChange: cur.l - prev.l,
      longPct: Math.round((cur.l / total) * 10000) / 100,
      longOi: cur.l,
      openInterest: r.oi,
      shortOi: cur.s,
      shortPct: Math.round((cur.s / total) * 10000) / 100,
      shortChange: cur.s - prev.s,
      net: cur.l - cur.s,
    };
  });
}

function cotPositions(rows: CotRow[]): InstrumentDetailReal["cot"] {
  return {
    noncommercial: cotWeeks(rows, "noncommercial"),
    commercial: cotWeeks(rows, "commercial"),
    retail: cotWeeks(rows, "retail"),
  };
}

/** Group net position as a share of open interest and historical percentile. */
function cotStats(rows: CotRow[] | undefined, group: "commercial" | "noncommercial" = "noncommercial") {
  if (!rows || rows.length === 0) return null;
  const nets = rows.map((r) => {
    const positions = group === "commercial" ? r.cm : r.nc;
    return positions.l - positions.s;
  });
  const latest = nets[0];
  const prev = nets[1] ?? latest;
  const sorted = [...nets].sort((a, b) => a - b);
  const rank = sorted.filter((v) => v <= latest).length;
  return {
    net: latest,
    change: latest - prev,
    pctOfOi: rows[0].oi ? latest / rows[0].oi : 0,
    percentile: Math.round((rank / sorted.length) * 100),
    date: rows[0].date,
  };
}

/* ------------------------------------------------------------------ */
/* FRED — central bank policy rates and prices (public CSV, no key)  */
/* ------------------------------------------------------------------ */

const FRED_RATE: Record<Ccy, string> = {
  USD: "DFF", EUR: "ECBDFR", GBP: "IRSTCI01GBM156N", JPY: "IRSTCI01JPM156N",
  CHF: "IRSTCI01CHM156N", AUD: "IRSTCI01AUM156N", CAD: "IRSTCI01CAM156N", NZD: "IR3TIB01NZM156N",
};

type FredObs = { date: string; v: number };

async function fetchFredSeries(id: string, start: string): Promise<FredObs[]> {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(id)}&cosd=${start}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return [];
    const text = await res.text();
    const out: FredObs[] = [];
    for (const line of text.split("\n").slice(1)) {
      const [date, raw] = line.trim().split(",");
      const v = Number(raw);
      if (date && raw && raw !== "." && Number.isFinite(v)) out.push({ date, v });
    }
    return out;
  } catch {
    return [];
  }
}

/** Latest policy rate per currency, keyed by currency code. */
async function fetchPolicyRates(): Promise<Record<string, number>> {
  const start = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 10);
  const ccys = Object.keys(FRED_RATE) as Ccy[];
  const rows = await Promise.all(ccys.map((c) => fetchFredSeries(FRED_RATE[c], start)));
  const out: Record<string, number> = {};
  ccys.forEach((c, i) => {
    const last = rows[i].at(-1);
    if (last) out[c] = last.v;
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* World Bank — inflation and GDP growth                                    */
/* ------------------------------------------------------------------ */

async function fetchWorldBank(indicator: string): Promise<Record<string, { v: number; year: string }>> {
  const out: Record<string, { v: number; year: string }> = {};
  const isos = Object.values(CCY).map((c) => c.wb);

  const results = await Promise.all(isos.map(async (iso) => {
    const url = `https://api.worldbank.org/v2/country/${iso}/indicator/${indicator}?format=json&per_page=10&mrv=4`;
    const data = await getJson<[unknown, { value: number | null; date: string }[]]>(url);
    return { iso, rows: Array.isArray(data?.[1]) ? data[1] : [] };
  }));
  for (const { iso, rows } of results) {
    for (const row of rows) {
      if (row.value == null) continue;
      const existing = out[iso];
      if (!existing || row.date > existing.year) out[iso] = { v: row.value, year: row.date };
    }
  }
  return out;
}



/** Monthly US inflation (CPI y/y) from FRED. */
async function fetchFredCpi(): Promise<{ v: number; date: string } | null> {
  const start = new Date(Date.now() - 800 * 86400000).toISOString().slice(0, 10);
  const obs = await fetchFredSeries("CPIAUCSL", start);
  if (obs.length < 13) return null;
  const last = obs[obs.length - 1];
  const yearAgo = obs[obs.length - 13];
  return { v: Math.round(((last.v / yearAgo.v - 1) * 100) * 100) / 100, date: last.date };
}

/* ------------------------------------------------------------------ */
/* FRED — prices                                                       */
/* ------------------------------------------------------------------ */

type Bar = { t: number; o: number; h: number; l: number; c: number };

/** Builds bars from FRED closes. interval "1d" = daily, "1mo" = month-end closes. */
type PriceSeries = (id: string) => Promise<FredObs[]>;

function yearsAgo(years: number, now: number) {
  return new Date(now - years * 365.25 * 86400000).toISOString().slice(0, 10);
}

async function fetchBars(series: PriceSeries, now: number, id: string, years: number, interval: "1d" | "1mo", invert = false): Promise<Bar[]> {
  const start = yearsAgo(years, now);
  let obs = (await series(id)).filter(({ date }) => date >= start);
  if (invert) obs = obs.map((o) => ({ date: o.date, v: 1 / o.v }));
  if (interval === "1mo") {
    const byMonth = new Map<string, FredObs>();
    for (const o of obs) byMonth.set(o.date.slice(0, 7), o);
    obs = [...byMonth.values()];
  }
  const out: Bar[] = [];
  obs.forEach((o, i) => {
    const prev = i > 0 ? obs[i - 1].v : o.v;
    out.push({ t: Date.parse(o.date + "T00:00:00Z") / 1000, o: prev, h: o.v, l: o.v, c: o.v });
  });
  return out;
}

function seasonalityFrom(bars: Bar[]) {
  const buckets: number[][] = Array.from({ length: 12 }, () => []);
  for (let i = 1; i < bars.length; i++) {
    const m = new Date(bars[i].t * 1000).getUTCMonth();
    buckets[m].push(((bars[i].c - bars[i - 1].c) / bars[i - 1].c) * 100);
  }
  return SK_MONTHS.map((month, i) => ({
    month,
    value:
      buckets[i].length > 0
        ? Math.round((buckets[i].reduce((a, b) => a + b, 0) / buckets[i].length) * 100) / 100
        : 0,
  }));
}

function zonesFrom(bars: Bar[], pair: string, digits: number) {
  const look = 5;
  const out: MarketAnalysis["zones"] = [];
  const last = bars[bars.length - 1]?.c ?? 0;
  for (let i = bars.length - look - 1; i >= look && out.length < 2; i--) {
    const c = bars[i];
    const left = bars.slice(i - look, i);
    const right = bars.slice(i + 1, i + 1 + look);
    const isHigh = left.every((x) => x.h < c.h) && right.every((x) => x.h < c.h);
    const isLow = left.every((x) => x.l > c.l) && right.every((x) => x.l > c.l);
    if (!isHigh && !isLow) continue;
    const from = isHigh ? Math.min(c.o, c.c) : c.l;
    const to = isHigh ? c.h : Math.max(c.o, c.c);
    const tested = bars.slice(i + 1).some((x) => x.h >= from && x.l <= to);
    const dist = Math.abs(((isHigh ? to : from) - last) / last) * 100;
    out.push({
      pair,
      tf: "D1",
      type: isHigh ? "Supply" : "Demand",
      from: from.toFixed(digits),
      to: to.toFixed(digits),
      score: Math.max(35, Math.round(95 - dist * 6 - (tested ? 20 : 0))),
      status: tested ? "Tested" : "Fresh",
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Scoring                                                          */
/* ------------------------------------------------------------------ */

const bias = (s: number) => (s >= 2 ? "Bullish" : s <= -2 ? "Bearish" : "Neutral");

function mkRow(
  pair: string,
  category: FundamentCategory,
  rate: string,
  infl: string,
  gdp: string,
  rateScore: number,
  inflScore: number,
  gdpScore: number,
  cotScore: number,
): FundamentRow {
  const score = r1((rateScore + inflScore + gdpScore + cotScore) / 4);
  return {
    pair,
    category,
    score,
    bias: bias(score),
    rate,
    infl,
    gdp,
    rateScore: r1(rateScore),
    inflScore: r1(inflScore),
    gdpScore: r1(gdpScore),
    cotScore: r1(cotScore),
  };
}

/* ------------------------------------------------------------------ */
/* Main build (with in-memory cache)                                    */
/* ------------------------------------------------------------------ */

let cache: { at: number; data: MarketAnalysis } | null = null;
const TTL = 15 * 60_000;

/** Never throws — on failure returns an empty analysis with a warning. */
export async function buildMarketAnalysisSafe(): Promise<MarketAnalysis> {
  try {
    return await buildMarketAnalysis();
  } catch (error) {
    console.error(error);
    return {
      updatedAt: new Date().toISOString(),
      cotReportDate: "—",
      fundament: [],
      details: {},
      cotSummary: [],
      seasonality: SK_MONTHS.map((month) => ({ month, value: 0 })),
      seasonalityNote: "Real data unavailable.",
      zones: [],
      sources: [],
      warnings: ["External data sources are currently unavailable — sample values are shown."],
    };
  }
}

let inflight: Promise<MarketAnalysis> | null = null;

/** Deduplicates concurrent builds and serves stale data while refreshing. */
export async function buildMarketAnalysis(): Promise<MarketAnalysis> {
  if (cache && Date.now() - cache.at < TTL) return cache.data;
  if (!inflight) {
    inflight = buildFresh().finally(() => {
      inflight = null;
    });
  }
  if (cache) {
    inflight.catch(() => {});
    return cache.data; // stale-while-revalidate
  }
  return inflight;
}

const CRYPTO_COT = { ETHUSD: "146021", SOLUSD: "177741" } as const;

async function buildFresh(): Promise<MarketAnalysis> {
  const now = Date.now();
  const prices = new Map<string, Promise<FredObs[]>>();
  const longHistoryStart = yearsAgo(10, now);
  const series: PriceSeries = (id) => {
    const pending = prices.get(id);
    if (pending) return pending;
    const start = id === "SP500" ? yearsAgo(11, now) : longHistoryStart;
    const request = fetchFredSeries(id, start);
    prices.set(id, request);
    return request;
  };
  const codes = [
    ...Object.values(CCY).map((c) => c.cot),
    ...NON_FX.map((n) => n.cot),
    ...Object.values(CRYPTO_COT),
  ].filter((v, i, a) => a.indexOf(v) === i);

  const [
    cot, rates, fredCpi, cpi, gdpG, spxMonthly, eurBars, jpyBars, gbpBars, enrichment,
  ] = await Promise.all([
    fetchCot(codes),
    fetchPolicyRates(),
    fetchFredCpi(),
    fetchWorldBank("FP.CPI.TOTL.ZG"),
    fetchWorldBank("NY.GDP.MKTP.KD.ZG"),

    fetchBars(series, now, "SP500", 11, "1mo"),
    fetchBars(series, now, "DEXUSEU", 0.5, "1d"),
    fetchBars(series, now, "DEXJPUS", 0.5, "1d"),
    fetchBars(series, now, "DEXUSUK", 0.5, "1d"),
    loadFactorInputs(series, now).catch((error: unknown) => {
      console.error("Could not load extended macro inputs", error);
      return null;
    }),
  ]);


  if (!cot.size && !Object.keys(rates).length && !fredCpi &&
      !Object.keys(cpi).length && !Object.keys(gdpG).length) {
    throw new Error("Core macro sources unavailable.");
  }
  const warnings: string[] = [];
  if (cot.size === 0) warnings.push("Could not load CFTC COT data.");
  if (Object.keys(rates).length === 0) warnings.push("Could not load FRED policy rates.");
  if (Object.keys(cpi).length === 0) warnings.push("Could not load World Bank inflation.");
  if (!fredCpi) warnings.push("Could not load FRED CPI — using annual World Bank inflation.");

  const rateOf = (c: Ccy) => rates[c];
  const inflOf = (c: Ccy) => {
    if (c === "USD" && fredCpi) return { v: fredCpi.v, year: fredCpi.date.slice(0, 7) };
    return cpi[CCY[c].wb];
  };
  const gdpOf = (c: Ccy) => gdpG[CCY[c].wb];
  const cotOf = (c: Ccy) => cotStats(cot.get(CCY[c].cot));

  const cotDate = (() => {
    for (const rows of cot.values()) if (rows[0]) return rows[0].date;
    return new Date().toISOString();
  })();

  const fundament: FundamentRow[] = [];
  const details: Record<string, InstrumentDetailReal> = {};

  const num = (v?: number) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const pct = (v: number | null, digits = 2) => (v == null ? "n/a" : `${v.toFixed(digits)} %`);

  // ---- Forex ----
  for (const [b, q] of FX_PAIRS) {
    const rb = num(rateOf(b));
    const rq = num(rateOf(q));
    const ib = num(inflOf(b)?.v);
    const iq = num(inflOf(q)?.v);
    const gb = num(gdpOf(b)?.v);
    const gq = num(gdpOf(q)?.v);
    const cb = cotOf(b);
    const cq = cotOf(q);

    const rateScore = rb != null && rq != null ? clamp((rb - rq) * 2) : 0;
    const inflScore = ib != null && iq != null ? clamp((ib - iq) * 1.5) : 0;
    const gdpScore = gb != null && gq != null ? clamp((gb - gq) * 2) : 0;
    // USD "net" is the dollar index - other currencies are computed inversely against it
    const netPct = (c: Ccy, s: ReturnType<typeof cotStats>) => (s ? s.pctOfOi * 20 : 0);
    const cotScore = clamp(netPct(b, cb) - netPct(q, cq));

    const pair = `${b}${q}`;
    fundament.push(
      mkRow(
        pair,
        "Forex",
        rb != null && rq != null ? `${rb.toFixed(2)} / ${rq.toFixed(2)} %` : "n/a",
        `${pct(ib, 1)} / ${pct(iq, 1)}`,
        `${pct(gb, 1)} / ${pct(gq, 1)}`,
        rateScore,
        inflScore,
        gdpScore,
        cotScore,
      ),
    );

    const rowsB = cot.get(CCY[b].cot);
    const rowsQ = cot.get(CCY[q].cot);
    const rows = rowsB ?? rowsQ ?? [];
    const cotCcy = rowsB ? b : q;

    details[pair] = {
      cotSource: `CFTC Legacy report — ${b} and ${q} futures (CME/ICE)`,
      cot: cotPositions(rows),
      cotCurrencies: [b, q].map((currency) => ({
        currency,
        code: CCY[currency].cot,
        source: `CFTC Legacy report — ${currency === "USD" ? "U.S. Dollar Index" : `${currency} futures`} (CME/ICE)`,
        cot: cotPositions(cot.get(CCY[currency].cot) ?? []),
      })),
      macro: [
        {
          label: "Interest rate (differential)",
          value: rb != null && rq != null ? `${rb.toFixed(2)} % − ${rq.toFixed(2)} %` : "n/a",
          score: r1(rateScore),
          source: `FRED Policy Rates — ${CCY[b].bank} vs. ${CCY[q].bank}`,
          updated: "latest FRED record",
          note: "A positive rate differential supports the base currency (carry).",
        },
        {
          label: "Inflation (y/y)",
          value: `${pct(ib, 1)} vs. ${pct(iq, 1)}`,
          score: r1(inflScore),
          source:
            b === "USD" && fredCpi
              ? "FRED CPIAUCSL + World Bank FP.CPI.TOTL.ZG"
              : "World Bank — FP.CPI.TOTL.ZG",
          updated: inflOf(b)?.year ?? "n/a",
          note: "Higher base currency inflation pushes toward tighter policy.",
        },
        {
          label: "Rast HDP (r/r)",
          value: `${pct(gb, 1)} vs. ${pct(gq, 1)}`,
          score: r1(gdpScore),
          source: "World Bank — NY.GDP.MKTP.KD.ZG",
          updated: gdpOf(b)?.year ?? "n/a",
          note: "Relatively stronger growth supports the currency.",
        },
        {
          label: "COT positioning",
          value: cb
            ? `${cotCcy} netto ${cb.net.toLocaleString("sk-SK")} (${cb.percentile}. percentil)`
            : "n/a",
          score: r1(cotScore),
          source: "CFTC — Commitments of Traders (Non-Commercial)",
          updated: fmtDate(cotDate),
          note: "Net position of large speculators as % of open interest.",
        },
      ],
    };
  }

  // ---- Commodities and indices ----
  const usRate = num(rateOf("USD")) ?? 0;
  const usInfl = num(inflOf("USD")?.v) ?? 0;
  const usGdp = num(gdpOf("USD")?.v) ?? 0;

  for (const item of NON_FX) {
    const rows = cot.get(item.cot) ?? [];
    const group = cotScoringGroup(item.category, item.pair);
    const st = cotStats(rows, group);
    const cotScore = st ? clamp(st.pctOfOi * 25) : 0;
    const real = usRate - usInfl;
    const rateScore =
      item.kind === "commodity" ? clamp(-real * 2) : clamp((3 - usRate) * 1.5);
    const inflScore =
      item.kind === "commodity" ? clamp((usInfl - 2) * 1.5) : clamp(-(usInfl - 2) * 1.5);
    const gdpScore = clamp((usGdp - 1.5) * 2);

    fundament.push(
      mkRow(
        item.pair,
        item.category,
        `${usRate.toFixed(2)} % (Fed)`,
        pct(usInfl, 1),
        pct(usGdp, 1),
        rateScore,
        inflScore,
        gdpScore,
        cotScore,
      ),
    );

    details[item.pair] = {
      cotSource: `CFTC Legacy report — ${item.pair} futures`,
      cot: cotPositions(rows),
      macro: [
        {
          label: "US real rate",
          value: `${real.toFixed(2)} % (${usRate.toFixed(2)} − ${usInfl.toFixed(1)})`,
          score: r1(rateScore),
          source: "FRED policy rates + inflation (World Bank/FRED)",
          updated: "latest available record",
          note:
            item.kind === "commodity"
              ? "Lower real rates support commodities (especially precious metals)."
              : "Lower rates lift equity index valuations.",
        },
        {
          label: "US inflation (y/y)",
          value: pct(usInfl, 1),
          score: r1(inflScore),
          source: fredCpi ? "FRED — CPIAUCSL (r/r)" : "World Bank — FP.CPI.TOTL.ZG",
          updated: fredCpi ? fredCpi.date : (inflOf("USD")?.year ?? "n/a"),
          note: "Inflation is positive for commodities, negative for indices.",
        },
        {
          label: "Rast HDP USA",
          value: pct(usGdp, 1),
          score: r1(gdpScore),
          source: "World Bank — NY.GDP.MKTP.KD.ZG",
          updated: gdpOf("USD")?.year ?? "n/a",
          note: "Stronger growth supports cyclical assets.",
        },
        {
          label: "COT positioning",
          value: st
            ? `netto ${st.net.toLocaleString("sk-SK")} (${st.percentile}. percentil)`
            : "n/a",
          score: r1(cotScore),
          source: `CFTC — Commitments of Traders (${group === "commercial" ? "Commercial" : "Non-Commercial"})`,
          updated: fmtDate(cotDate),
          note: group === "commercial" ? "Net position of commercial traders as % of open interest." : "Net position of large speculators as % of open interest.",
        },
      ],
    };
  }

  for (const [instrument, code] of Object.entries(CRYPTO_COT)) {
    details[instrument] = {
      cotSource: `CFTC Legacy report — ${instrument} futures (CME)`,
      cot: cotPositions(cot.get(code) ?? []),
      macro: [],
    };
  }

  // ---- Extended factors (OECD, FRED, CFTC retail) ----
  try {
    if (!enrichment) throw new Error("Extended macro inputs unavailable.");
    enrichFactors(fundament, details, cot, enrichment);
  } catch (e) {
    console.error("enrichFactors failed", e);
    warnings.push("Some extended factors (OECD / trend) could not be loaded.");
  }

  // ---- COT overview ----
  const summaryList: { asset: string; code: string; group?: "commercial" }[] = [
    { asset: "EUR", code: CCY.EUR.cot },
    { asset: "GBP", code: CCY.GBP.cot },
    { asset: "JPY", code: CCY.JPY.cot },
    { asset: "USD index", code: CCY.USD.cot },
    { asset: "GOLD", code: "088691", group: "commercial" },
    { asset: "WTI", code: "067651", group: "commercial" },
    { asset: "S&P 500", code: "13874A" },
  ];
  const cotSummary = summaryList
    .map((s) => {
      const st = cotStats(cot.get(s.code), s.group);
      return st ? { asset: s.asset, net: st.net, change: st.change, extreme: st.percentile, group: s.group ?? "noncommercial" } : null;
    })
    .filter(Boolean) as MarketAnalysis["cotSummary"];

  // ---- Seasonality and zones ----
  const seasonality =
    spxMonthly.length > 24
      ? seasonalityFrom(spxMonthly)
      : SK_MONTHS.map((month) => ({ month, value: 0 }));

  const zones = [
    ...zonesFrom(eurBars, "EURUSD", 5),
    ...zonesFrom(jpyBars, "USDJPY", 3),
    ...zonesFrom(gbpBars, "GBPUSD", 5),
  ];

  const data: MarketAnalysis = {
    updatedAt: new Date().toISOString(),
    cotReportDate: fmtDate(cotDate),
    fundament,
    details,
    cotSummary,
    seasonality,
    seasonalityNote: `Average monthly change of the S&P 500 over ${Math.round(spxMonthly.length / 12)} years — source FRED.`,
    zones,
    sources: [
      "CFTC — Commitments of Traders (publicreporting.cftc.gov)",
      "FRED — Central bank policy rates (fred.stlouisfed.org)",
      "World Bank — inflation and GDP growth (api.worldbank.org)",
      fredCpi ? "FRED — CPIAUCSL" : null,
      "FRED — prices for seasonality, trend and S&D zones",
    ].filter(Boolean) as string[],
    warnings,
  };

  cache = { at: Date.now(), data };
  return data;
}

/* ------------------------------------------------------------------ */
/* Extended factors: Trend, Seasonality, Retail Sales, mPMI, sPMI,     */
/* Employment, Retail positioning                                      */
/* ------------------------------------------------------------------ */

const OECD_AREA: Record<Ccy, string> = {
  USD: "USA", EUR: "EA20", GBP: "GBR", JPY: "JPN", CHF: "CHE", AUD: "AUS", CAD: "CAN", NZD: "NZL",
};
const OECD_AREAS = Object.values(OECD_AREA).join("+");

type OecdObs = { area: string; measure: string; period: string; value: number };

async function fetchOecd(path: string): Promise<OecdObs[]> {
  try {
    const res = await fetch(`https://sdmx.oecd.org/public/rest/data/${path}&format=csv`, {
      headers: { "User-Agent": "MarketMind/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return [];
    const lines = (await res.text()).trim().split(/\r?\n/);
    const head = lines[0].split(",");
    const ia = head.indexOf("REF_AREA");
    const im = head.indexOf("MEASURE");
    const ip = head.indexOf("TIME_PERIOD");
    const iv = head.indexOf("OBS_VALUE");
    return lines.slice(1).map((l) => {
      const c = l.split(",");
      return { area: c[ia], measure: c[im], period: c[ip], value: Number(c[iv]) };
    }).filter((o) => Number.isFinite(o.value));
  } catch {
    return [];
  }
}

/** Latest + value N periods back per area. */
function seriesBy(obs: OecdObs[], measure?: string) {
  const out: Record<string, { last: number; prev: number; period: string }> = {};
  const grouped: Record<string, OecdObs[]> = {};
  for (const o of obs) {
    if (measure && o.measure !== measure) continue;
    (grouped[o.area] ??= []).push(o);
  }
  for (const [a, arr] of Object.entries(grouped)) {
    arr.sort((x, y) => (x.period < y.period ? 1 : -1));
    out[a] = { last: arr[0].value, prev: arr[Math.min(3, arr.length - 1)].value, period: arr[0].period };
  }
  return out;
}

type PriceStats = { trend: number; season: number; years: number };

async function priceStats(series: PriceSeries, now: number, symbol: string, invert = false): Promise<PriceStats | null> {
  const bars = await fetchBars(series, now, symbol, 10, "1mo", invert);
  if (bars.length < 24) return null;
  const closes = bars.map((b) => b.c);
  const last = closes[closes.length - 1];
  const sma = closes.slice(-10).reduce((a, b) => a + b, 0) / Math.min(10, closes.length);
  const month = new Date().getUTCMonth();
  const rets: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    if (new Date(bars[i].t * 1000).getUTCMonth() === month)
      rets.push(((closes[i] - closes[i - 1]) / closes[i - 1]) * 100);
  }
  return {
    trend: ((last - sma) / sma) * 100,
    season: rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0,
    years: Math.round(bars.length / 12),
  };
}

// FRED price series: [series id, invert to get USD per unit of currency]
const CCY_FRED: Record<Exclude<Ccy, "USD">, [string, boolean]> = {
  EUR: ["DEXUSEU", false], GBP: ["DEXUSUK", false], AUD: ["DEXUSAL", false],
  NZD: ["DEXUSNZ", false], JPY: ["DEXJPUS", true], CHF: ["DEXSZUS", true], CAD: ["DEXCAUS", true],
};
// FRED has no gold/silver/platinum or Russell price series; those show n/a.
const NONFX_FRED: Record<string, string> = {
  COPPER: "PCOPPUSDM", "WTI (US Oil)": "DCOILWTICO", NATGAS: "DHHNGSP", WHEAT: "PWHEAMTUSDM",
  "US500 (S&P 500)": "SP500", "US100 (Nasdaq)": "NASDAQ100", "US30 (Dow)": "DJIA",
  "US_DXY (Dollar index)": "DTWEXBGS",
};

async function loadFactorInputs(series: PriceSeries, now: number) {
  const ccyList = Object.keys(CCY_FRED) as Exclude<Ccy, "USD">[];
  const nonFxNames = Object.keys(NONFX_FRED);
  const [cli, une, kei, ccyStats, nfStats] = await Promise.all([
    fetchOecd(`OECD.SDD.STES,DSD_STES@DF_CLI,4.1/${OECD_AREAS}.M.BCICP+CCICP.......?lastNObservations=4`),
    fetchOecd(`OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,1.0/${OECD_AREAS}..._Z.Y._T.Y_GE15..M?lastNObservations=4`),
    fetchOecd(`OECD.SDD.STES,DSD_KEI@DF_KEI,/${OECD_AREAS}.M.TOVM.GR..Y.GY?lastNObservations=2`),
    Promise.all(ccyList.map((c) => priceStats(series, now, CCY_FRED[c][0], CCY_FRED[c][1]))),
    Promise.all(nonFxNames.map((n) => priceStats(series, now, NONFX_FRED[n]))),
  ]);
  return { cli, une, kei, ccyList, nonFxNames, ccyStats, nfStats };
}

function enrichFactors(
  fundament: FundamentRow[],
  details: Record<string, InstrumentDetailReal>,
  cot: Map<string, CotRow[]>,
  { cli, une, kei, ccyList, nonFxNames, ccyStats, nfStats }: Awaited<ReturnType<typeof loadFactorInputs>>,
) {
  const bci = seriesBy(cli, "BCICP");
  const cci = seriesBy(cli, "CCICP");
  const unemp = seriesBy(une);
  const retail = seriesBy(kei);
  const px: Partial<Record<Ccy, PriceStats>> = { USD: { trend: 0, season: 0, years: 10 } };
  ccyList.forEach((c, i) => { if (ccyStats[i]) px[c] = ccyStats[i]!; });
  const pxNon: Record<string, PriceStats> = {};
  nonFxNames.forEach((n, i) => { if (nfStats[i]) pxNon[n] = nfStats[i]!; });

  const retailPos = (rows?: CotRow[]) => {
    const r = rows?.[0];
    if (!r || !r.oi) return null;
    return (r.rt.l - r.rt.s) / r.oi;
  };
  const f = (v: number | null | undefined, d = 1, suf = "") => (v == null || !Number.isFinite(v) ? "n/a" : `${v.toFixed(d)}${suf}`);
  const area = (c: Ccy) => OECD_AREA[c];

  type Factor = NonNullable<FundamentRow["factors"]>[number];

  const finalize = (row: FundamentRow, extra: Factor[]) => {
    const commercial = cotScoringGroup(row.category, row.pair) === "commercial";
    const commercialValue = details[row.pair]?.macro.find(({ label }) => label === "COT positioning")?.value;
    const core: Factor[] = [
      { key: "cot", label: commercial ? "COT · Commercial" : "COT", value: commercial ? commercialValue ?? "n/a" : "Non-commercial net", score: row.cotScore, source: "CFTC COT" },
      { key: "gdp", label: "GDP", value: row.gdp, score: row.gdpScore, source: "World Bank" },
      { key: "rates", label: "Interest rates", value: row.rate, score: row.rateScore, source: "FRED policy rates" },
      { key: "infl", label: "Inflation", value: row.infl, score: row.inflScore, source: "World Bank / FRED" },
    ];
    const applicable = commercial ? extra.filter(({ key }) => key !== "retailpos") : extra;
    const all = [...core, ...applicable].map((x) => ({ ...x, score: r1(clamp(x.score)) }));
    const order = ["cot", "gdp", "season", "trend", "retail", "retailpos", "mpmi", "spmi", "rates", "infl", "emp"];
    all.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
    row.factors = all;
    const valid = all.filter((x) => x.value !== "n/a" && !x.value.startsWith("n/a"));
    row.score = r1(valid.reduce((a, b) => a + b.score, 0) / (valid.length || 1));
    row.bias = bias(row.score);
    const d = details[row.pair];
    if (d) {
      for (const x of applicable) {
        d.macro.push({ label: x.label, value: x.value, score: x.score, source: x.source, updated: "latest available", note: "" });
      }
    }
  };

  const diffNum = (a?: number | null, b?: number | null) => (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b) ? null : a - b);

  for (const [b, q] of FX_PAIRS) {
    const row = fundament.find((r) => r.pair === `${b}${q}`);
    if (!row) continue;
    const tr = diffNum(px[b]?.trend, px[q]?.trend);
    const se = diffNum(px[b]?.season, px[q]?.season);
    const rs = diffNum(retail[area(b)]?.last, retail[area(q)]?.last);
    const mp = diffNum(bci[area(b)]?.last, bci[area(q)]?.last);
    const sp = diffNum(cci[area(b)]?.last, cci[area(q)]?.last);
    const ub = unemp[area(b)], uq = unemp[area(q)];
    const em = ub && uq ? (uq.last - uq.prev) - (ub.last - ub.prev) : null;
    const rpB = retailPos(cot.get(CCY[b].cot)), rpQ = retailPos(cot.get(CCY[q].cot));
    const rp = diffNum(rpB, rpQ);
    finalize(row, [
      { key: "season", label: "Seasonality", value: se == null ? "n/a" : `${f(se, 2)} % avg this month`, score: se == null ? 0 : se * 4, source: `FRED — ${px[b]?.years ?? px[q]?.years ?? 10}y monthly` },
      { key: "trend", label: "Trend", value: tr == null ? "n/a" : `${f(tr, 2)} % vs 10M avg`, score: tr == null ? 0 : tr * 2, source: "FRED — price vs 10-month SMA" },
      { key: "retail", label: "Retail Sales", value: rs == null ? "n/a" : `${f(retail[area(b)]?.last)} / ${f(retail[area(q)]?.last)} % y/y`, score: rs == null ? 0 : rs * 1.5, source: "OECD KEI — retail trade volume" },
      { key: "retailpos", label: "Retail positioning", value: rp == null ? "n/a" : `${f((rpB ?? 0) * 100)} / ${f((rpQ ?? 0) * 100)} % OI`, score: rp == null ? 0 : -rp * 25, source: "CFTC non-reportables (contrarian)" },
      { key: "mpmi", label: "mPMI", value: mp == null ? "n/a" : `${f(bci[area(b)]?.last)} / ${f(bci[area(q)]?.last)}`, score: mp == null ? 0 : mp * 3, source: "OECD business confidence (manufacturing)" },
      { key: "spmi", label: "sPMI", value: sp == null ? "n/a" : `${f(cci[area(b)]?.last)} / ${f(cci[area(q)]?.last)}`, score: sp == null ? 0 : sp * 3, source: "OECD consumer confidence (services proxy)" },
      { key: "emp", label: "Employment", value: em == null ? "n/a" : `Unemp. ${f(ub?.last)} / ${f(uq?.last)} %`, score: em == null ? 0 : em * 10, source: "OECD monthly unemployment (3M change)" },
    ]);
  }

  const us = area("USD");
  for (const item of NON_FX) {
    const row = fundament.find((r) => r.pair === item.pair);
    if (!row) continue;
    const p = pxNon[item.pair];
    const gold = ["XAUUSD", "XAGUSD"].includes(item.pair);
    const growthSign = gold ? -0.5 : 1;
    const rsv = retail[us]?.last;
    const ue = unemp[us];
    const rp = retailPos(cot.get(item.cot));
    finalize(row, [
      { key: "season", label: "Seasonality", value: p ? `${f(p.season, 2)} % avg this month` : "n/a", score: p ? p.season * 3 : 0, source: `FRED — ${p?.years ?? 10}y monthly` },
      { key: "trend", label: "Trend", value: p ? `${f(p.trend, 2)} % vs 10M avg` : "n/a", score: p ? p.trend * 1.2 : 0, source: "FRED — price vs 10-month SMA" },
      { key: "retail", label: "Retail Sales", value: rsv == null ? "n/a" : `US ${f(rsv)} % y/y`, score: rsv == null ? 0 : (rsv - 2) * 1.5 * growthSign, source: "OECD KEI — US retail trade volume" },
      { key: "retailpos", label: "Retail positioning", value: rp == null ? "n/a" : `${f(rp * 100)} % OI`, score: rp == null ? 0 : -rp * 25, source: "CFTC non-reportables (contrarian)" },
      { key: "mpmi", label: "mPMI", value: bci[us] ? `US ${f(bci[us].last)}` : "n/a", score: bci[us] ? (bci[us].last - 100) * 4 * growthSign : 0, source: "OECD business confidence (manufacturing)" },
      { key: "spmi", label: "sPMI", value: cci[us] ? `US ${f(cci[us].last)}` : "n/a", score: cci[us] ? (cci[us].last - 100) * 4 * growthSign : 0, source: "OECD consumer confidence (services proxy)" },
      { key: "emp", label: "Employment", value: ue ? `US unemp. ${f(ue.last)} %` : "n/a", score: ue ? -(ue.last - ue.prev) * 10 * growthSign : 0, source: "OECD monthly unemployment (3M change)" },
    ]);
  }
}
