import { evaluateSetup, type SetupStrategy, type Operand } from "./setup-scanner";
import { operandKey, type ScanEvidence } from "./setup-scanner-engine";
import { FRAME_SECONDS, type UploadedSeries } from "./setup-scanner-instruments";
import { loadEcbRates, deriveEcbPair, seasonReading, loadCot, cotReading, loadMacro, macroReading, companyReading } from "./setup-scanner-open-data.server";
import { evaluateKeyLevelPreset } from "./setup-scanner-key-level";
import type { ScanRow } from "./setup-scanner-team";

const DAY=86400000;
export async function scanPairs(strategy: SetupStrategy, instruments: string[], uploads: UploadedSeries[] = []): Promise<ScanRow[]> {
  const operands=strategy.rules.flatMap((rule)=>[rule.left,rule.right]);
  const unique=[...new Map(operands.map((v)=>[operandKey(v),v])).values()];
  const usesReference=unique.some((v)=>v.kind==="rate" || (["ema","sma","high","low","fib","rsi","round"].includes(v.kind)&&!("timeframe" in v && v.timeframe)));
  const seasonal=unique.filter((v):v is Extract<Operand,{kind:"seasonality"}>=>v.kind==="seasonality");
  const macro=unique.filter((v):v is Extract<Operand,{kind:"macro"}>=>v.kind==="macro");
  const macroMetrics: ("gdp"|"inflation"|"unemployment")[] = [];
  for(const v of macro) { if(v.metric==="openScore") macroMetrics.push("gdp","inflation","unemployment"); else macroMetrics.push(v.metric); }
  const [ecb,cot,wb]=await Promise.all([
    usesReference || seasonal.length ? loadEcbRates(Math.max(5,...seasonal.map((v)=>v.years)),instruments).catch(()=>new Map()) : Promise.resolve(new Map()),
    unique.some((v)=>v.kind==="cot") ? loadCot().catch(()=>new Map()) : Promise.resolve(new Map()),
    macro.length ? loadMacro(macroMetrics) : Promise.resolve({}),
  ]);
  const now=Date.now();
  return Promise.all([...new Set(instruments)].map(async(instrument):Promise<ScanRow>=>{
    const allReference=deriveEcbPair(ecb,instrument);
    const latestRef=allReference.at(-1);
    const freshReference=latestRef&&now-Date.parse(latestRef.date)>=0&&now-Date.parse(latestRef.date)<=7*DAY?allReference:[];
    const candles:ScanEvidence["candles"]={};
    for(const entry of uploads.filter((x)=>x.instrument===instrument)){
      const latest=entry.bars.at(-1);
      const duration=FRAME_SECONDS[entry.timeframe]*1000;
      const maxAge=entry.timeframe==="W1"?14*DAY:entry.timeframe==="D1"?7*DAY:3*duration;
      const age=latest?now-(latest.time*1000+duration):Infinity;
      if(age>=0&&age<=maxAge)candles[entry.timeframe]=entry.bars;
    }
    const evidence:ScanEvidence={reference:freshReference,candles,publicReadings:{},missingReasons:{}};
    await Promise.all(unique.map(async(v)=>{
      const key=operandKey(v);
      let value;
      if(v.kind==="cot")value=cotReading(v,instrument,cot,now);
      else if(v.kind==="macro")value=macroReading(v,instrument,wb);
      else if(v.kind==="seasonality")value=seasonReading(v,allReference);
      else if(v.kind==="company")value=await companyReading(v,instrument);
      else if("timeframe" in v&&v.timeframe&&!candles[v.timeframe]){
        evidence.missingReasons![key]=`No recent completed ${v.timeframe} candles for ${instrument}. Import permitted OHLC data; public reference rates cannot substitute.`;
      }
      if(value)evidence.publicReadings[key]=value;
      else if(["cot","macro","seasonality","company"].includes(v.kind))evidence.missingReasons![key]="Public source, required instrument, period or complete observations unavailable.";
    }));
    if (strategy.keyLevelPreset) {
      const result = evaluateKeyLevelPreset(candles, strategy.keyLevelPreset);
      const last = candles[result.frame]?.at(-1);
      return {instrument, direction: result.direction, setups: result.setups, latest: last ? {date:new Date(last.time*1000).toISOString(),rate:last.close}:null, status:result.status, checks:result.checks};
    }
    const checks=evaluateSetup(strategy.rules,evidence);
    // Unresolved mandatory prerequisites are explicit unknowns, never omitted from a partial scan.
    for(const issue of strategy.unresolved) checks.push({label:"Unresolved strategy condition",passed:null,left:null,right:null,note:issue});
    if(!strategy.rules.length) checks.push({label:"No measurable entry rules",passed:null,left:null,right:null,note:"Describe specific entry criteria, thresholds and timeframes so the scanner can measure them."});
    const status=checks.some(({passed})=>passed===null)?"unavailable":checks.every(({passed})=>passed)?"match":"no match";
    const latestCandle=Object.values(candles).flatMap((bars)=>bars?.slice(-1)??[]).sort((a,b)=>b.time-a.time)[0];
    const latest=latestCandle?{date:new Date(latestCandle.time*1000).toISOString(),rate:latestCandle.close}:freshReference.at(-1)??null;
    return {instrument,latest,status,checks};
  }));
}


