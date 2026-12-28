import { REFERENCE_CURRENCIES } from "./reference-charts";
import type { ReferencePoint } from "./reference-charts";
import { STOCKS } from "./asset-fundamentals";
import { SCANNER_INSTRUMENTS, type PublicReading } from "./setup-scanner-instruments";
import type { Operand } from "./setup-scanner";

const DAY = 86400000;
const cache = new Map<string, { expires: number; request: Promise<unknown> }>();
function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const existing = cache.get(key);
  if (existing && existing.expires > Date.now()) return existing.request as Promise<T>;
  const request = load();
  if (cache.size >= 24) { const first = cache.keys().next().value; if (first) cache.delete(first); }
  cache.set(key, { expires: Date.now() + ttl, request });
  request.catch(() => { if (cache.get(key)?.request === request) cache.delete(key); });
  return request;
}
async function response(url: string) {
  // A transient timeout or server error must not turn a recoverable public-feed glitch
  // into a false absence of evidence. Never retry a long rate-limit cooldown.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { Accept: "*/*" } });
      if (res.ok) return res;
      if (res.status < 500 && res.status !== 429) throw new Error(`Open data source returned HTTP ${res.status}.`);
      if (res.status === 429) {
        const retryAfter = res.headers.get("Retry-After");
        if (retryAfter && (!/^\d+$/.test(retryAfter) || Number(retryAfter) > 2))
          throw new Error("Open data source rate limited.");
      }
    } catch (error) {
      if (attempt === 1 || (error instanceof Error && (error.message.startsWith("Open data source returned") || error.message.includes("rate limited")))) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error("Open data source unavailable.");
}
type EcbRates = Map<string, Map<string, number>>;

/** Parses the official ECB euro reference rate archive, not OHLC data. */
export function parseEcbArchive(xml: string, since: string, currencies: readonly string[] = REFERENCE_CURRENCIES): EcbRates {
  const rates: EcbRates = new Map();
  const allowed = new Set(currencies);
  let date = "";
  // The documented archive groups self-closing currency/rate Cube elements under a time Cube.
  // Read only recognized attributes, expected ISO dates, configured currencies, and positive rates.
  for (const tag of xml.matchAll(/<Cube\b[^>]*>/g)) {
    const attrs = Object.fromEntries([...tag[0].matchAll(/([A-Za-z]+)\s*=\s*(["'])(.*?)\2/g)].map((match) => [match[1], match[3]]));
    if (attrs.time !== undefined) {
      date = /^\d{4}-\d{2}-\d{2}$/.test(attrs.time) && attrs.time >= since ? attrs.time : "";
      continue;
    }
    const value = Number(attrs.rate);
    if (!date || !allowed.has(attrs.currency) || !Number.isFinite(value) || value <= 0) continue;
    const series = rates.get(attrs.currency) ?? new Map<string, number>();
    series.set(date, value);
    rates.set(attrs.currency, series);
  }
  if (!rates.size) throw new Error("ECB returned no usable rates.");
  return rates;
}

/** One cached official historical export serves every selected forex pair and seasonal window. */
export function loadEcbRates(_years: number, instruments: string[]) {
  if (!instruments.some((id) => SCANNER_INSTRUMENTS.some((s) => s.id === id && s.forex))) return Promise.resolve(new Map() as EcbRates);
  return cached<EcbRates>("ecb:archive:26y", 30 * 60_000, async () => {
    const start = new Date();
    start.setUTCFullYear(start.getUTCFullYear() - 26);
    const archive = await (await response("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml")).text();
    return parseEcbArchive(archive, start.toISOString().slice(0, 10));
  });
}
export function deriveEcbPair(rates: EcbRates, instrument: string): ReferencePoint[] {
  if (!SCANNER_INSTRUMENTS.some((s) => s.id === instrument && s.forex)) return [];
  const base = instrument.slice(0, 3), quote = instrument.slice(3);
  const a = rates.get(base), b = rates.get(quote);
  if (base !== "EUR" && !a || quote !== "EUR" && !b) return [];
  return [...(a ?? b ?? new Map<string, number>()).keys()].sort().flatMap((date) => {
    const x = base === "EUR" ? 1 : a?.get(date), y = quote === "EUR" ? 1 : b?.get(date);
    return x && y ? [{ date, rate: y / x }] : [];
  });
}
export function seasonReading(v: Extract<Operand, { kind: "seasonality" }>, points: ReferencePoint[], now = new Date()): PublicReading | undefined {
  const month = v.month === "current" ? now.getUTCMonth() + 1 : v.month;
  const year = now.getUTCFullYear();
  const returns: number[] = [];
  for (let y = year - v.years; y < year; y++) {
    const prefix = `${y}-${String(month).padStart(2, "0")}-`;
    const rows = points.filter(({ date }) => date.startsWith(prefix));
    const first = rows[0], last = rows.at(-1);
    // Require observations near both ends of a month, not an incomplete month.
    if (!first || !last || rows.length < 12 || Number(first.date.slice(-2)) > 7 || Number(last.date.slice(-2)) < 23) return undefined;
    returns.push((last.rate / first.rate - 1) * 100);
  }
  return { value: v.metric === "averageReturn" ? returns.reduce((a, b) => a + b, 0) / returns.length : 100 * returns.filter((x) => x > 0).length / returns.length, source: "ECB reference rates · MARKETMIND calculation", asOf: String(year - 1), detail: `${returns.length} completed years; first-to-last observation in month ${month}; historical, not predictive` };
}

const CCY_CODES: Record<string, string> = { USD:"098662", EUR:"099741", GBP:"096742", JPY:"097741", CHF:"092741", AUD:"232741", CAD:"090741", NZD:"112741" };
const ASSET_CODES: Record<string, string> = { XAUUSD:"088691", XAGUSD:"084691", XPTUSD:"076651", COPPER:"085692", WTI:"067651", NATGAS:"023651", WHEAT:"001602", SPX:"13874A", NDX:"209742", DJI:"124603", RUT:"239742", BTCUSD:"133741", ETHUSD:"146021", DXY:"098662", DXFUT:"098662", "6E":CCY_CODES.EUR, "6B":CCY_CODES.GBP, "6J":CCY_CODES.JPY, "6S":CCY_CODES.CHF, "6C":CCY_CODES.CAD, "6A":CCY_CODES.AUD, "6N":CCY_CODES.NZD };
type CotRow = { date: string; oi: number; commercial?: [number, number]; noncommercial?: [number, number]; retail?: [number, number] };
type CotData = Map<string, CotRow[]>;
function finite(raw: unknown) { return typeof raw === "number" && Number.isFinite(raw) ? raw : typeof raw === "string" && raw.trim() && Number.isFinite(Number(raw)) ? Number(raw) : undefined; }
export function loadCot() {
  return cached<CotData>("cftc", 2 * 60 * 60_000, async () => {
    const codes = [...new Set([...Object.values(CCY_CODES), ...Object.values(ASSET_CODES)])];
    const fields = ["cftc_contract_market_code","report_date_as_yyyy_mm_dd","open_interest_all","noncomm_positions_long_all","noncomm_positions_short_all","comm_positions_long_all","comm_positions_short_all","nonrept_positions_long_all","nonrept_positions_short_all"];
    const since = new Date(Date.now() - 3 * 366 * DAY).toISOString().slice(0, 10);
    const url = new URL("https://publicreporting.cftc.gov/resource/6dca-aqww.json");
    url.search = new URLSearchParams({ "$select": fields.join(","), "$where": `cftc_contract_market_code in (${codes.map((x) => `'${x}'`).join(",")}) AND report_date_as_yyyy_mm_dd >= '${since}T00:00:00'`, "$order":"report_date_as_yyyy_mm_dd DESC", "$limit":"6000" }).toString();
    const rows = await (await response(url.toString())).json() as Record<string, unknown>[];
    if (!Array.isArray(rows) || !rows.length) throw new Error("CFTC source unavailable.");
    const map: CotData = new Map();
    for (const r of rows) {
      const code = String(r.cftc_contract_market_code), date = String(r.report_date_as_yyyy_mm_dd).slice(0,10), oi = finite(r.open_interest_all);
      if (!codes.includes(code) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || oi === undefined || oi <= 0) continue;
      const pick = (a: string,b: string): [number,number] | undefined => { const l=finite(r[a]),s=finite(r[b]); return l !== undefined && s !== undefined && l >= 0 && s >= 0 ? [l,s] : undefined; };
      const list = map.get(code) ?? [];
      if (list.some((x) => x.date === date)) continue;
      list.push({ date, oi, commercial: pick("comm_positions_long_all","comm_positions_short_all"), noncommercial: pick("noncomm_positions_long_all","noncomm_positions_short_all"), retail: pick("nonrept_positions_long_all","nonrept_positions_short_all") });
      map.set(code,list);
    }
    for (const list of map.values()) list.sort((a,b)=>b.date.localeCompare(a.date));
    return map;
  });
}
export function cotReading(v: Extract<Operand,{kind:"cot"}>, instrument: string, data: CotData, now = Date.now()): PublicReading | undefined {
  const meta = SCANNER_INSTRUMENTS.find((x) => x.id === instrument);
  const isCommodity = meta?.group === "Commodities";
  const group = v.group === "auto" ? (isCommodity ? "commercial" : "noncommercial") : v.group;
  const compute = (name: string, code?: string): PublicReading | undefined => {
    const rows = code ? data.get(code) ?? [] : [];
    const last = rows[0], pos = last?.[group];
    if (!last || !pos || now - Date.parse(last.date) > 18 * DAY || Date.parse(last.date) > now) return undefined;
    const net = pos[0]-pos[1], prev = rows[1]?.[group];
    let value: number | undefined;
    switch (v.metric) {
      case "net": value = net; break;
      case "netPctOi": value=100*net/last.oi; break;
      case "longPct": case "shortPct": value=pos[0]+pos[1] > 0 ? 100*pos[v.metric==="longPct"?0:1]/(pos[0]+pos[1]) : undefined; break;
      case "openInterest": value=last.oi; break;
      case "netChange": if (prev && Date.parse(last.date)-Date.parse(rows[1].date)<=14*DAY) value=net-(prev[0]-prev[1]); break;
      case "index": {
        if (!v.weeks || rows.length<v.weeks) break;
        const window=rows.slice(0,v.weeks);
        if (window.some((r,i)=>!r[group] || i>0&&Date.parse(window[i-1].date)-Date.parse(r.date)>14*DAY)) break;
        const nets=window.map((r)=>r[group]![0]-r[group]![1]);
        const lo=Math.min(...nets),hi=Math.max(...nets);
        if (hi>lo) value=100*(net-lo)/(hi-lo);
      }
    }
    return value !== undefined && Number.isFinite(value) ? { value, source:"CFTC Legacy Futures Only · MARKETMIND calculation", asOf:last.date, detail:`${name} (CFTC contract ${code}, ${group}); weekly reported futures positions, not spot order flow` } : undefined;
  };
  if (v.scope === "asset") return !meta?.forex ? compute(instrument,ASSET_CODES[instrument]) : undefined;
  if (!meta?.forex) return undefined;
  const base=instrument.slice(0,3), quote=instrument.slice(3), a=compute(base,CCY_CODES[base]),b=compute(quote,CCY_CODES[quote]);
  if (v.scope==="base") return a;
  if (v.scope==="quote") return b;
  if (!a||!b||a.asOf!==b.asOf||!["netPctOi","longPct","shortPct","index"].includes(v.metric)) return undefined;
  return {...a,value:a.value-b.value,detail:`${a.detail} minus ${b.detail}; normalized difference`};
}

const COUNTRIES: Record<string,string> = { USD:"USA", EUR:"EMU", GBP:"GBR", JPY:"JPN", CHF:"CHE", AUD:"AUS", CAD:"CAN", NZD:"NZL", MXN:"MEX", ZAR:"ZAF", SEK:"SWE", NOK:"NOR", TRY:"TUR", PLN:"POL" };
const WB_METRICS = {
  gdp:{ id:"NY.GDP.MKTP.KD.ZG", credit:"World Bank WDI · national statistics/OECD/World Bank estimates" },
  inflation:{ id:"FP.CPI.TOTL.ZG", credit:"World Bank WDI · IMF International Financial Statistics" },
  unemployment:{ id:"SL.UEM.TOTL.ZS", credit:"World Bank WDI · ILO modelled estimates" },
} as const;
type WbMetric = keyof typeof WB_METRICS;
type WBData = Partial<Record<WbMetric, Map<string, Map<string,number>>>>;
export async function loadMacro(metrics: WbMetric[]): Promise<WBData> {
  const out: WBData={};
  await Promise.all([...new Set(metrics)].map(async(metric)=>{
    try {
      out[metric]=await cached(`wb:${metric}`,12*60*60_000,async()=>{
        const cfg=WB_METRICS[metric];
        const url=new URL(`https://api.worldbank.org/v2/country/${Object.values(COUNTRIES).join(";")}/indicator/${cfg.id}`);
        url.search=new URLSearchParams({format:"json",per_page:"1000",mrv:"5"}).toString();
        const raw=await (await response(url.toString())).json() as unknown[];
        if (!Array.isArray(raw?.[1])) throw new Error("World Bank data unavailable.");
        const map=new Map<string,Map<string,number>>();
        for (const r of raw[1] as {countryiso3code?:string;date?:string;value?:number|null}[]) {
          if (!r.countryiso3code||!r.date||!/^\d{4}$/.test(r.date)||typeof r.value!=="number"||!Number.isFinite(r.value)) continue;
          const values=map.get(r.countryiso3code)??new Map<string,number>();
          values.set(r.date,r.value);map.set(r.countryiso3code,values);
        }
        if(!map.size)throw new Error("No usable World Bank values.");
        return map;
      });
    } catch { /* Missing indicators stay unavailable. */ }
  }));
  return out;
}
export function macroReading(v: Extract<Operand,{kind:"macro"}>, instrument:string, data:WBData, year=new Date().getUTCFullYear()):PublicReading|undefined {
  const forex=SCANNER_INSTRUMENTS.some((s)=>s.id===instrument&&s.forex);
  const base=COUNTRIES[instrument.slice(0,3)],quote=COUNTRIES[instrument.slice(3)];
  const ids=v.scope==="us"?["USA"]:!forex?[]:v.scope==="base"?[base]:v.scope==="quote"?[quote]:[base,quote];
  if (!ids.length||ids.some((id)=>!id)) return undefined;
  const metrics:WbMetric[]=v.metric==="openScore"?["gdp","inflation","unemployment"]:[v.metric];
  const maps=ids.flatMap((id)=>metrics.map((metric)=>data[metric]?.get(id)));
  if(maps.some((m)=>!m))return undefined;
  const common=[...maps[0]!.keys()].filter((y)=>Number(y)<=year&&Number(y)>=year-3&&maps.every((m)=>m?.has(y))).sort().at(-1);
  if(!common)return undefined;
  const values=maps.map((m)=>m!.get(common)!);
  const clamp=(n:number)=>Math.max(-10,Math.min(10,n));
  // Relative annual macro heuristic; explicitly separate from the existing MarketMind score.
  let value:number;
  if(v.metric==="openScore"){
    if(ids.length!==2)return undefined;
    value=(clamp((values[0]-values[3])*2)+clamp((Math.abs(values[4]-2)-Math.abs(values[1]-2))*2)+clamp((values[5]-values[2])*2))/3;
  } else value=values.length===2?values[0]-values[1]:values[0];
  return {value,source:metrics.map((m)=>WB_METRICS[m].credit).join("; ")+" · CC BY 4.0",asOf:common,detail:v.metric==="openScore"?"Derived annual heuristic (−10 to +10): average of capped GDP growth, closeness to illustrative 2% inflation, and lower unemployment differentials. Not MARKETMIND overall score or weekly bias.":`${ids.join(" minus ")} · annual %, not a current release or policy interest rate`};
}

const COMPANY_LABELS = { revenue:"Revenue", operatingIncome:"Operating income", netIncome:"Net income", operatingCashFlow:"Operating cash flow" } as const;
export async function companyReading(v: Extract<Operand,{kind:"company"}>, instrument:string):Promise<PublicReading|undefined> {
  const stock=STOCKS.find((s)=>s.symbol===instrument);
  if(!stock)return undefined;
  try {
    const {getCompanyFacts}=await import("./asset-fundamentals.server");
    const rows=await getCompanyFacts(stock.cik);
    const metric=rows.find((x)=>x.label===COMPANY_LABELS[v.metric]);
    if(!metric||Date.now()-Date.parse(metric.periodEnd)>550*DAY||Date.parse(metric.periodEnd)>Date.now())return undefined;
    const prev=metric.history[1];
    const since=prev?Date.parse(metric.periodEnd)-Date.parse(prev.periodEnd):0;
    const value=v.measure==="value"?metric.value:prev&&prev.value>0&&since>=350*DAY&&since<=380*DAY?(metric.value/prev.value-1)*100:undefined;
    return value!==undefined&&Number.isFinite(value)?{value,source:"SEC EDGAR · reported annual XBRL financial facts",asOf:metric.periodEnd,detail:v.measure==="value"?"USD, annual filing":"Year-on-year change %, prior annual period must be positive"}:undefined;
  }catch{return undefined;}
}
