import { describe, expect, it } from "vitest";
import { findHistoryDate, historyRange } from "./live-chart-tools";
import { parseHistoricalCsv } from "./private-live-charts";

const stamp = (day: string) => Date.parse(day + "T00:00:00Z") / 1000;
const times = ["2025-01-03","2025-01-06","2025-01-07"].map(stamp);
const header = "time,open,high,low,close,symbol,timeframe\n";
const row = (date: string,symbol="EURUSD",frame="H4") => date+"T00:00:00Z,1,1.2,0.9,1.1,"+symbol+","+frame;
describe("historical chart navigation",()=>{
  it("clamps requested range to available prices",()=>{
    expect(historyRange(times,365)).toEqual({from:times[0],to:times[2],limited:true});
    expect(historyRange(times,1)).toEqual({from:times[1],to:times[2],limited:false});
    expect(historyRange(times,0)?.limited).toBe(false);
  });
  it("jumps to observed candles even on closed days",()=>{
    expect(findHistoryDate(times,"2025-01-04")).toBe(0);
    expect(findHistoryDate(times,"2025-01-06")).toBe(1);
    expect(findHistoryDate(times,"2025-01-08")).toBe(-1);
  });
  it("sorts completed CSV bars and excludes future candles",()=>{
    const bars=parseHistoricalCsv(header+[row("2025-01-06"),row("2025-01-03"),row("2025-01-08")].join("\n"),"EURUSD","4h",stamp("2025-01-08")*1000);
    expect(bars.map(b=>b.time.slice(0,10))).toEqual(["2025-01-03","2025-01-06"]);
    expect(bars.every(b=>!b.isOpen)).toBe(true);
  });
  it("rejects mismatched and overlapping archive files",()=>{
    expect(()=>parseHistoricalCsv(header+row("2025-01-03","GBPUSD"),"EURUSD","4h")).toThrow();
    expect(()=>parseHistoricalCsv(header+row("2025-01-03","EURUSD","H1"),"EURUSD","4h")).toThrow();
    expect(()=>parseHistoricalCsv(header+[row("2025-01-03"),row("2025-01-03")].join("\n"),"EURUSD","4h")).toThrow();
  });
});
