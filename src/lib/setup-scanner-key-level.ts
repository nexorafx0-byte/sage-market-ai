import type { OhlcBar, ScanFrame } from "./setup-scanner-instruments";
import type { ScanCheck } from "./setup-scanner-team";

export const KEY_LEVEL_TEXT = "Key level musí byť otestovaný z oboch strán. Fibonacci z posledného pohybu, starší pohyb ponechať, kým nie je prerazená 61.8 % úroveň. H4 a H1. Trendová čiara s tromi dotykmi je doplnková. EMA 100 a 200 sú doplnkové. Stop loss mierne za zónou; take profit 1:1 alebo 1:2.";
export type KeyLevelConfig = { frame: "H1" | "H4" | "both"; side: "long" | "short" | "both"; tolerancePct: number; bufferPct: number };
export const DEFAULT_KEY_LEVEL: KeyLevelConfig = { frame: "both", side: "both", tolerancePct: 0.1, bufferPct: 0.05 };
type Side = "long" | "short";
type Pivot = { i: number; price: number; side: "high" | "low" };
export type KeyLevelSetup = {
  direction: Side;
  timeframe: "H1" | "H4";
  candleClosedAt: string;
  entry: number;
  stopLoss: number;
  targets: [{ratio: 1; price: number}, {ratio: 2; price: number}];
  riskDistance: number;
  zone: {lower: number; upper: number; firstTestAt: string; secondTestAt: string};
  fibonacci: {startPrice: number; endPrice: number; startAt: string; endAt: string; level382: number; level50: number; level618: number; overlapsZone: boolean};
  ema100: number | null;
  ema200: number | null;
  trendlineTouches: number;
};
export type KeyLevelResult = { direction: Side; checks: ScanCheck[]; frame: "H1" | "H4"; status: "match" | "no match" | "unavailable"; setups: KeyLevelSetup[] };

function swingPoints(bars: readonly OhlcBar[]): Pivot[] {
  const out: Pivot[] = [];
  for (let i = Math.max(2, bars.length - 120); i < bars.length - 3; i++) {
    const neighbors = [bars[i-2], bars[i-1], bars[i+1], bars[i+2]];
    const high = neighbors.every(b => b.high < bars[i].high);
    const low = neighbors.every(b => b.low > bars[i].low);
    if (high !== low) out.push({i, price: high ? bars[i].high : bars[i].low, side: high ? "high" : "low"});
  }
  return out;
}
function ema(bars: readonly OhlcBar[], n: number) {
  if (bars.length < n) return null;
  let value = bars.slice(0,n).reduce((sum,b)=>sum+b.close,0)/n;
  for (const b of bars.slice(n)) value += 2/(n+1)*(b.close-value);
  return value;
}
const fmt = (n: number | null) => n === null ? "unavailable" : Number(n.toPrecision(8)).toString();
function check(label: string, passed: boolean | null, note: string, left: number | null = null, right: number | null = null): ScanCheck {
  return {label, passed, left, right, note};
}

export function evaluateKeyLevelFrame(bars: readonly OhlcBar[], frame: "H1" | "H4", direction: Side, config: KeyLevelConfig): KeyLevelResult {
  const label = `${frame} ${direction.toUpperCase()}`;
  if (bars.length < 200) return { frame, direction, status: "unavailable", setups: [], checks: [check(label, null, "Requires 200 recent completed OHLC candles (EMA 200 and swing history).")] };
  const last = bars[bars.length-1], points = swingPoints(bars);
  const tolerance = Math.abs(last.close) * config.tolerancePct / 100;
  const buffer = Math.abs(last.close) * config.bufferPct / 100;
  const long = direction === "long";
  const evidence = {value:last.close, source:"User-supplied OHLC CSV (not independently verified)",asOf:new Date(last.time*1000).toISOString()};
  const zones: {lower:number;upper:number; before:Pivot;after:Pivot}[] = [];
  // A resistance-to-support (or support-to-resistance) flip requires a prior reaction,
  // an intervening close through the full zone, and a distinct reaction on its other side.
  for (const after of points) {
    if (after.side !== (long ? "low" : "high")) continue;
    for (const before of points) {
      if (before.i >= after.i-2 || before.side === after.side || Math.abs(before.price-after.price)>tolerance) continue;
      const lower = Math.min(before.price,after.price)-tolerance/2;
      const upper = Math.max(before.price,after.price)+tolerance/2;
      if (!bars.slice(before.i+1,after.i).some(b=>long ? b.close>upper : b.close<lower)) continue;
      if (bars.slice(after.i+1,-1).some(b=>long ? b.close<lower : b.close>upper)) continue;
      zones.push({lower,upper,before,after});
    }
  }
  // Prefer a zone touched on the latest completed candle, then distance and recency.
  const isRetest = (z: typeof zones[number]) => last.high>=z.lower && last.low<=z.upper && (long ? last.close>=z.upper : last.close<=z.lower) && (long ? bars[bars.length-2].close>=z.upper : bars[bars.length-2].close<=z.lower);
  const distance = (z:typeof zones[number])=>Math.abs(last.close-(z.lower+z.upper)/2);
  zones.sort((a,b)=>Number(isRetest(b))-Number(isRetest(a)) || distance(a)-distance(b) || b.after.i-a.after.i);
  const zone = zones[0];
  const retest = !!zone && isRetest(zone);
  const key = check(`${label} · two-sided key level + retest`,retest, zone ? `Zone ${fmt(zone.lower)}–${fmt(zone.upper)}; opposite reactions ${new Date(bars[zone.before.i].time*1000).toISOString()} and ${new Date(bars[zone.after.i].time*1000).toISOString()}. ${retest?"Latest candle retests and closes outside on the expected side.":"No qualifying current retest."}` : "No confirmed opposite-side reactions with an intervening breakout in the last 120 candles.");
  key.leftEvidence=evidence;

  // Confirmed directional swing legs. Retain a still-valid larger leg over a nested leg.
  let active: {start:Pivot; end:Pivot; fib:number} | undefined;
  const valid = (leg: NonNullable<typeof active>, through: number) => !bars.slice(leg.end.i+1,through+1).some(b=>long ? b.close<leg.fib : b.close>leg.fib);
  for (let i=1;i<points.length;i++) {
    const start=points[i-1],end=points[i];
    if(start.side!==(long?"low":"high") || end.side!==(long?"high":"low") || (long?end.price<=start.price:end.price>=start.price)) continue;
    const fib=end.price+(start.price-end.price)*0.618;
    const leg={start,end,fib};
    if (!valid(leg,end.i+2)) continue; // wait until the pivot is confirmed
    if (active && valid(active,end.i+2) && (long ? end.price<=active.end.price && start.price>=active.start.price : end.price>=active.end.price && start.price<=active.start.price)) continue;
    active=leg;
  }
  if(active && !valid(active,bars.length-1)) active=undefined;
  const fibCheck=check(`${label} · active Fibonacci swing (61.8%)`,!!active,active? `Swing ${fmt(active.start.price)} → ${fmt(active.end.price)}; 38.2% ${fmt(active.end.price+(active.start.price-active.end.price)*0.382)}, 50% ${fmt((active.start.price+active.end.price)/2)}, 61.8% ${fmt(active.fib)}. ${zone && active.fib>=zone.lower && active.fib<=zone.upper?"61.8% overlaps key zone.":"61.8% overlap is not mandatory."}`:"No confirmed directional leg whose 61.8% retracement remains unbroken by a completed close.",last.close,active?.fib??null);
  fibCheck.leftEvidence=evidence;

  const e100=ema(bars,100),e200=ema(bars,200);
  const relevant=points.filter(p=>p.side===(long?"low":"high")).slice(-8);
  let touches=0;
  for(let i=0;i<relevant.length;i++) for(let j=i+1;j<relevant.length;j++){
    const a=relevant[i],b=relevant[j], slope=(b.price-a.price)/(b.i-a.i);
    if(long?slope<=0:slope>=0)continue;
    const line=(index:number)=>a.price+slope*(index-a.i);
    if(bars.slice(a.i,bars.length).some((bar,k)=>long?bar.close<line(a.i+k)-tolerance:bar.close>line(a.i+k)+tolerance))continue;
    touches=Math.max(touches,relevant.filter(p=>p.i>=a.i&&Math.abs(p.price-line(p.i))<=tolerance).length);
  }
  // Context only: no extra mandatory EMA alignment or trendline rule.
  fibCheck.note += ` Optional context: EMA 100 ${fmt(e100)}; EMA 200 ${fmt(e200)}; price ${last.close>=e100!?"above":"below"} EMA100 / ${last.close>=e200!?"above":"below"} EMA200; trendline contacts ${touches} (3+ preferred, not required).`;
  const setups: KeyLevelSetup[] = [];
  if(zone && retest && active){
    const stop=long?zone.lower-buffer:zone.upper+buffer;
    const risk=Math.abs(last.close-stop);
    const tp1=last.close+(long?risk:-risk),tp2=last.close+(long?2*risk:-2*risk);
    if (risk > 0 && [last.close, stop, tp1, tp2, risk].every(Number.isFinite)) {
      const timestamp = (i: number) => new Date(bars[i].time * 1000).toISOString();
      setups.push({
        direction, timeframe: frame,
        candleClosedAt: new Date((last.time+(frame==="H1"?3600:14400))*1000).toISOString(),
        entry:last.close, stopLoss:stop, targets:[{ratio:1,price:tp1},{ratio:2,price:tp2}], riskDistance:risk,
        zone:{lower:zone.lower,upper:zone.upper,firstTestAt:timestamp(zone.before.i),secondTestAt:timestamp(zone.after.i)},
        fibonacci:{startPrice:active.start.price,endPrice:active.end.price,startAt:timestamp(active.start.i),endAt:timestamp(active.end.i),
          level382:active.end.price+(active.start.price-active.end.price)*0.382,
          level50:(active.start.price+active.end.price)/2,level618:active.fib,
          overlapsZone:active.fib>=zone.lower&&active.fib<=zone.upper},
        ema100:e100,ema200:e200,trendlineTouches:touches,
      });
    }
    key.note += ` Illustrative geometry using candle close ${fmt(last.close)}: SL ${fmt(stop)}; TP 1:1 ${fmt(tp1)}; TP 1:2 ${fmt(tp2)}. Not an executable quote; spread/slippage excluded.`;
  }
  const checks=[key,fibCheck];
  return {frame,direction,checks,setups,status:checks.every(c=>c.passed===true)&&setups.length?"match":"no match"};
}

export function evaluateKeyLevelPreset(candles: Partial<Record<ScanFrame, readonly OhlcBar[]>>, config: KeyLevelConfig): KeyLevelResult {
  const frames: ("H1"|"H4")[]=config.frame==="both"?["H4","H1"]:[config.frame];
  const sides: Side[]=config.side==="both"?["long","short"]:[config.side];
  const results=frames.flatMap(frame=>sides.map(side=>evaluateKeyLevelFrame(candles[frame]??[],frame,side,config)));
  const rank={match:2,"no match":1,unavailable:0};
  results.sort((a,b)=>rank[b.status]-rank[a.status] || b.checks.filter(c=>c.passed).length-a.checks.filter(c=>c.passed).length);
  const result=results[0];
  // If no match and any requested combination lacks data, do not claim a complete scan.
  const status=result.status==="match"?"match":results.some(r=>r.status==="unavailable")?"unavailable":result.status;
  const summary=results.map(r=>`${r.frame} ${r.direction}: ${r.status}`).join("; ");
  return {...result,status,setups:results.flatMap(r=>r.status==="match"?r.setups:[]),checks:result.checks.map((c,i)=>i===0?{...c,note:`${c.note} Alternatives: ${summary}.`}:c)};
}

