import { describe, expect, it } from "vitest";
import { parseScannerCsv } from "./setup-scanner-csv";
import { evaluateSetup } from "./setup-scanner-engine";
import { cotReading, deriveEcbPair, macroReading, parseEcbArchive, seasonReading } from "./setup-scanner-open-data.server";
import type { SetupRule } from "./setup-scanner";
import { scanPairs } from "./setup-scanner-data.server";

const now = Date.parse("2026-12-28T15:00:00Z");
const base = "instrument,timeframe,time,open,high,low,close,volume\n";
const csv = base + "EURUSD,H1,2026-12-28T12:00:00Z,1,1.3,0.9,1.2,50\nEURUSD,H1,2026-12-28T13:00:00Z,1.2,1.4,1.1,1.3,60\nEURUSD,H1,2026-12-28T14:00:00Z,1.3,1.5,1.2,1.4,70";
const rule = { left:{kind:"price",timeframe:"H1",field:"close"},right:{kind:"ema",timeframe:"H1",period:2},operator:"above" } as const satisfies SetupRule;

describe("free scanner sources and strategy evidence", () => {
  it("uses only completed, valid, non-overlapping candles and rejects ambiguous timestamps", () => {
    const rows = parseScannerCsv(csv + "\nEURUSD,H1,2026-12-28T15:00:00Z,1.4,1.6,1.3,1.5,80",now);
    expect(rows[0].bars).toHaveLength(3);
    expect(()=>parseScannerCsv(csv+"\nEURUSD,H1,2026-12-28T14:00:00Z,1.3,1.5,1.2,1.4,70",now)).toThrow();
    expect(()=>parseScannerCsv(base+"EURUSD,H1,2026-12-28 12:00:00,1,1.3,0.9,1.2,50",now)).toThrow();
    expect(()=>parseScannerCsv(base+"EURUSD,H1,2026-12-28T12:00:00Z,1,0.5,0.9,1.2,50",now)).toThrow();
  });
  it("calculates candle indicators without substituting ECB reference rates",()=>{
    const bars=parseScannerCsv(csv,now)[0].bars;
    expect(evaluateSetup([rule],{reference:[],candles:{H1:bars},publicReadings:{}})[0].passed).toBe(true);
    expect(evaluateSetup([rule],[{date:"2026-12-28",rate:1.2}])[0].passed).toBeNull();
    const wrong={...rule,right:{kind:"ema",period:2,timeframe:"H4"},operator:"crossesAbove"} as const satisfies SetupRule;
    expect(evaluateSetup([wrong],{reference:[],candles:{H1:bars,H4:bars},publicReadings:{}})[0].passed).toBeNull();
  });
  it("returns diagnostic rows for unresolved strategies rather than rejecting or approving them", async () => {
    const rows = await scanPairs({direction:"long",rules:[rule],unresolved:["Define the demand zone."]},["EURUSD"]);
    expect(rows[0].status).toBe("unavailable");
    expect(rows[0].checks).toHaveLength(2);
    expect(rows[0].checks[1]).toMatchObject({passed:null,note:"Define the demand zone."});
    expect(rows[0].checks[0].passed).toBeNull();
    const empty = await scanPairs({direction:"long",rules:[],unresolved:[]},["EURUSD"]);
    expect(empty[0].status).toBe("unavailable");
    expect(empty[0].checks[0]).toMatchObject({passed:null,label:"No measurable entry rules"});
    const fresh = Date.now();
    const bars = parseScannerCsv(base +
      [1,2,3].map((n)=>`EURUSD,H1,${Math.floor(fresh/3600000)*3600-(4-n)*3600},${n},${n+1},${n-0.1},${n+0.5},50`).join("\n"),fresh);
    const partial = await scanPairs({direction:"long",rules:[rule],unresolved:["Define the demand zone."]},["EURUSD"],bars);
    expect(partial[0].checks[0].passed).toBe(true);
    expect(partial[0].status).toBe("unavailable");
  });
  it("parses the ECB historical XML archive and ignores malformed or out-of-range observations", () => {
    const xml = `<Cube><Cube time="2026-12-24"><Cube currency="USD" rate="1.25"/><Cube rate="0.9" currency="GBP"/><Cube currency="JPY" rate="0"/></Cube><Cube time="2020-01-01"><Cube currency="USD" rate="0.5"/></Cube></Cube>`;
    const rates = parseEcbArchive(xml, "2025-01-01", ["USD", "GBP", "JPY"]);
    expect(deriveEcbPair(rates, "GBPUSD")).toEqual([{ date: "2026-12-24", rate: 1.25 / 0.9 }]);
    expect(rates.has("JPY")).toBe(false);
    expect(() => parseEcbArchive("<html>error</html>", "2025-01-01")).toThrow();
  });
  it("derives forex crosses only from matching observations on both sides",()=>{
    const rates=new Map([["USD",new Map([["2026-12-23",1.25],["2026-12-24",1.3]])],["GBP",new Map([["2026-12-23",0.9]])]]);
    expect(deriveEcbPair(rates,"GBPUSD")).toEqual([{date:"2026-12-23",rate:1.25/0.9}]);
    expect(deriveEcbPair(rates,"XAUUSD")).toEqual([]);
  });
  it("uses commercial commodity COT and aligned normalized forex positioning",()=>{
    const rows=[{date:"2026-12-22",oi:100,commercial:[30,20] as [number,number],noncommercial:[10,30] as [number,number]}];
    const v={kind:"cot",scope:"asset",group:"auto",metric:"netPctOi"} as const;
    expect(cotReading(v,"XAUUSD",new Map([["088691",rows]]),now)?.value).toBe(10);
    expect(cotReading({...v,scope:"relative"},"EURUSD",new Map([["099741",rows]]),now)).toBeUndefined();
    expect(cotReading(v,"XAUUSD",new Map([["088691",rows]]),now+30*86400000)).toBeUndefined();
  });
  it("compares annual macro readings from the same observation year only",()=>{
    const v={kind:"macro",scope:"difference",metric:"gdp"} as const;
    const gdp=new Map([["EMU",new Map([["2025",1],["2024",2]])],["USA",new Map([["2024",3]])]]);
    expect(macroReading(v,"EURUSD",{gdp},2026)).toMatchObject({value:-1,asOf:"2024"});
    expect(macroReading(v,"EURUSD",{gdp},2030)).toBeUndefined();
  });
  it("requires complete requested seasonal samples",()=>{
    const p=Array.from({length:3},(_,i)=>Array.from({length:24},(_,j)=>({date:`${2023+i}-01-${String(j+2).padStart(2,"0")}`,rate:1+j*0.01}))).flat();
    const v={kind:"seasonality",years:3,month:1,metric:"positivePct"} as const;
    expect(seasonReading(v,p,new Date("2026-12-28"))?.value).toBe(100);
    expect(seasonReading({...v,years:4},p,new Date("2026-12-28"))).toBeUndefined();
  });
});
