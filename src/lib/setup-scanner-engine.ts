import type { Operand, SetupRule } from "./setup-scanner";
import type { ReferencePoint } from "./reference-charts";
import type { OhlcBar, PublicReading, ScanFrame } from "./setup-scanner-instruments";

export type ScanEvidence = {
  reference: readonly ReferencePoint[];
  candles: Partial<Record<ScanFrame, readonly OhlcBar[]>>;
  publicReadings: Record<string, PublicReading>;
  missingReasons?: Record<string, string>;
};
export const operandKey = (value: Operand) => JSON.stringify(value);
export const isContext = (value: Operand) => ["cot", "macro", "seasonality", "company"].includes(value.kind);

const tf = (v: { timeframe?: ScanFrame }) => v.timeframe ?? "ECB daily reference";
export function describeOperand(v: Operand): string {
  switch (v.kind) {
    case "rate": return "Latest ECB reference rate";
    case "price": return `${v.timeframe} ${v.field}`;
    case "level": return String(v.value);
    case "ema": case "sma": case "rsi": case "atr": return `${tf(v)} ${v.kind.toUpperCase()} ${v.period}`;
    case "high": case "low": return `${tf(v)} prior ${v.period} ${v.kind}`;
    case "fib": return `${tf(v)} Fibonacci ${v.ratio} from ${v.from}, prior ${v.period} observations`;
    case "volume": return `${v.timeframe} reported volume`;
    case "round": return `${tf(v)} nearest round level (step ${v.step})`;
    case "swing": case "trendline": return `${v.timeframe} confirmed swing ${v.side} ${v.kind} (pivot ${v.pivot}, lookback ${v.lookback})`;
    case "zone": return `${v.timeframe} ${v.freshness} ${v.side} zone ${v.edge} (pivot ${v.pivot}, lookback ${v.lookback})`;
    case "cot": return `CFTC ${v.scope} ${v.group} ${v.metric}${v.weeks ? ` (${v.weeks} weeks)` : ""}`;
    case "macro": return `World Bank annual ${v.scope} ${v.metric}`;
    case "seasonality": return `${v.years} completed years · month ${v.month} · ${v.metric}`;
    case "company": return `SEC annual ${v.metric} ${v.measure}`;
  }
}
export function describeSetupRule(rule: SetupRule) {
  const ops = { above: ">", below: "<", atOrAbove: "≥", atOrBelow: "≤", crossesAbove: "crosses above", crossesBelow: "crosses below", near: `within ${rule.tolerancePct}% of` };
  return `${describeOperand(rule.left)} ${ops[rule.operator]} ${describeOperand(rule.right)}`;
}

function average(a: number[]) { return a.reduce((s, v) => s + v, 0) / a.length; }
function ema(a: number[], p: number) {
  if (a.length < p) return undefined;
  let v = average(a.slice(0, p));
  for (const n of a.slice(p)) v += (2 / (p + 1)) * (n - v);
  return v;
}
function rsi(a: number[], p: number) {
  if (a.length <= p) return undefined;
  const changes = a.slice(1).map((v, i) => v - a[i]);
  let gain = average(changes.slice(0, p).map((v) => Math.max(v, 0)));
  let loss = average(changes.slice(0, p).map((v) => Math.max(-v, 0)));
  for (const d of changes.slice(p)) {
    gain = (gain * (p - 1) + Math.max(d, 0)) / p;
    loss = (loss * (p - 1) + Math.max(-d, 0)) / p;
  }
  return gain === 0 && loss === 0 ? 50 : loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
}
/** Confirmed pivots only; exclude the current bar and never use bars after evaluation time. */
function pivots(bars: readonly OhlcBar[], side: "high" | "low", pivot: number, lookback: number) {
  const found: number[] = [];
  if (bars.length <= 2 * pivot + 1) return found;
  for (let i = Math.max(pivot, bars.length - 1 - lookback); i + pivot < bars.length - 1; i++) {
    const v = bars[i][side];
    const neighbors = [...bars.slice(i - pivot, i), ...bars.slice(i + 1, i + pivot + 1)];
    if (neighbors.every((b) => side === "high" ? b.high < v : b.low > v)) found.push(i);
  }
  return found;
}
function candleIndicator(v: Operand, bars: readonly OhlcBar[]): number | undefined {
  const last = bars.at(-1);
  if (!last) return undefined;
  if (v.kind === "price") return last[v.field];
  if (v.kind === "volume") return last.volume;
  const prices = bars.map((x) => x.close);
  if (v.kind === "ema") return ema(prices, v.period);
  if (v.kind === "rsi") return rsi(prices, v.period);
  if (v.kind === "sma") return prices.length >= v.period ? average(prices.slice(-v.period)) : undefined;
  if (v.kind === "round") return Math.round(last.close / v.step) * v.step;
  if (v.kind === "atr") {
    if (bars.length <= v.period) return undefined;
    const tr = bars.slice(1).map((b, i) => Math.max(b.high - b.low, Math.abs(b.high - bars[i].close), Math.abs(b.low - bars[i].close)));
    let out = average(tr.slice(0, v.period));
    for (const n of tr.slice(v.period)) out = (out * (v.period - 1) + n) / v.period;
    return out;
  }
  if (v.kind === "high" || v.kind === "low" || v.kind === "fib") {
    if (bars.length <= v.period) return undefined;
    const past = bars.slice(-v.period - 1, -1);
    const high = Math.max(...past.map((b) => b.high));
    const low = Math.min(...past.map((b) => b.low));
    return v.kind === "high" ? high : v.kind === "low" ? low : v.from === "low" ? low + v.ratio * (high - low) : high - v.ratio * (high - low);
  }
  if (v.kind === "swing" || v.kind === "trendline" || v.kind === "zone") {
    if (bars.length <= v.lookback + v.pivot) return undefined;
    const side = v.kind === "zone" ? (v.side === "supply" ? "high" : "low") : v.side;
    const found = pivots(bars, side, v.pivot, v.lookback);
    if (v.kind === "zone") {
      for (const i of [...found].reverse()) {
        const c = bars[i];
        const lower = side === "high" ? Math.max(c.open, c.close) : c.low;
        const upper = side === "high" ? c.high : Math.min(c.open, c.close);
        if (upper <= lower) continue;
        const prior = bars.slice(i + v.pivot + 1, -1);
        // An invalidated zone is never a candidate; freshness excludes prior revisits.
        if (prior.some((b) => side === "high" ? b.close > upper : b.close < lower)) continue;
        if (v.freshness === "fresh" && prior.some((b) => b.high >= lower && b.low <= upper)) continue;
        return v.edge === "lower" ? lower : upper;
      }
    } else {
      const b = found.at(-1);
      if (b === undefined) return undefined;
      if (v.kind === "swing") return bars[b][side];
      const a = found.at(-2);
      if (a === undefined || a === b) return undefined;
      return bars[b][side] + (bars[b][side] - bars[a][side]) / (bars[b].time - bars[a].time) * (last.time - bars[b].time);
    }
  }
  return undefined;
}

function referenceIndicator(v: Operand, points: readonly ReferencePoint[]) {
  const prices = points.map((p) => p.rate);
  const last = prices.at(-1);
  if (last === undefined) return undefined;
  if (v.kind === "rate") return last;
  if (v.kind === "ema") return ema(prices, v.period);
  if (v.kind === "sma") return prices.length >= v.period ? average(prices.slice(-v.period)) : undefined;
  if (v.kind === "rsi") return rsi(prices, v.period);
  if (v.kind === "round") return Math.round(last / v.step) * v.step;
  if ((v.kind === "high" || v.kind === "low" || v.kind === "fib") && prices.length > v.period) {
    const past = prices.slice(-v.period - 1, -1);
    const lo = Math.min(...past), hi = Math.max(...past);
    return v.kind === "high" ? hi : v.kind === "low" ? lo : v.from === "low" ? lo + v.ratio * (hi - lo) : hi - v.ratio * (hi - lo);
  }
}
function reading(v: Operand, evidence: ScanEvidence, previous = false): PublicReading | undefined {
  if (v.kind === "level") return { value: v.value, source: "Strategy threshold", asOf: "" };
  if (isContext(v)) return previous ? undefined : evidence.publicReadings[operandKey(v)];
  if ("timeframe" in v && v.timeframe) {
    const all = evidence.candles[v.timeframe] ?? [];
    const bars = previous ? all.slice(0, -1) : all;
    const value = candleIndicator(v, bars);
    const latest = bars.at(-1);
    if (value !== undefined && latest && Number.isFinite(value)) return { value, source: "User-supplied OHLC CSV (not independently verified)", asOf: new Date(latest.time * 1000).toISOString(), detail: describeOperand(v) };
    return undefined;
  }
  const points = previous ? evidence.reference.slice(0, -1) : evidence.reference;
  const value = referenceIndicator(v, points);
  if (value !== undefined && Number.isFinite(value)) return { value, source: "ECB daily reference rate · MARKETMIND calculation", asOf: points.at(-1)?.date ?? "" };
}

function timeDomain(v: Operand): string {
  if (v.kind === "level") return "constant";
  if (isContext(v)) return "context";
  return "timeframe" in v && v.timeframe ? v.timeframe : "reference";
}
export function evaluateSetup(rules: SetupRule[], data: readonly ReferencePoint[] | ScanEvidence) {
  const evidence: ScanEvidence = Array.isArray(data) ? { reference: data, candles: {}, publicReadings: {} } : data as ScanEvidence;
  return rules.map((rule) => {
    const left = reading(rule.left, evidence), right = reading(rule.right, evidence);
    let passed: boolean | null = null;
    let note: string | undefined;
    if (left && right) {
      const l = left.value, r = right.value;
      switch (rule.operator) {
        case "above": passed = l > r; break;
        case "below": passed = l < r; break;
        case "atOrAbove": passed = l >= r; break;
        case "atOrBelow": passed = l <= r; break;
        case "near":
          if (r !== 0 && rule.tolerancePct !== undefined) passed = Math.abs((l - r) / r) * 100 <= rule.tolerancePct;
          else note = "Relative tolerance cannot be calculated from zero.";
          break;
        case "crossesAbove": case "crossesBelow": {
          const a = timeDomain(rule.left), b = timeDomain(rule.right);
          if (a === "context" || b === "context" || (a !== b && a !== "constant" && b !== "constant")) {
            note = "Crossovers require aligned observations on the same timeframe.";
            break;
          }
          const pL = reading(rule.left, evidence, true), pR = reading(rule.right, evidence, true);
          if (pL && pR) passed = rule.operator === "crossesAbove" ? pL.value <= pR.value && l > r : pL.value >= pR.value && l < r;
          else note = "Previous observation is unavailable.";
          break;
        }
      }
    } else note = [!left ? evidence.missingReasons?.[operandKey(rule.left)] ?? `Missing ${describeOperand(rule.left)} (source or history insufficient).` : "", !right ? evidence.missingReasons?.[operandKey(rule.right)] ?? `Missing ${describeOperand(rule.right)} (source or history insufficient).` : ""].filter(Boolean).join(" ");
    return { label: describeSetupRule(rule), passed, left: left?.value ?? null, right: right?.value ?? null, ...(left ? {leftEvidence: left} : {}), ...(right ? {rightEvidence: right} : {}), ...(note ? {note} : {}) };
  });
}
