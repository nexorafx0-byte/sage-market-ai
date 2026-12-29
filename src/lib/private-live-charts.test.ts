import { describe, expect, it } from "vitest";
import { parseLiveBars, parseLiveTick, quoteIsFresh, liveChartCandles } from "./private-live-charts";
const now=Date.parse("2026-12-29T12:05:00Z");
const raw={symbol:"EURUSD",bid:1.101,ask:1.103,mid:1.102,timestamp:"2026-12-29T12:04:59Z",source:"fixture",marketState:"open",stale:false};
const bars=parseLiveBars({symbol:"EURUSD",interval:"1h",bars:[{openTime:"2026-12-29T12:00:00Z",open:1.1,high:1.101,low:1.099,close:1.1005,isOpen:true},{openTime:"2026-12-29T11:00:00Z",open:1.09,high:1.11,low:1.08,close:1.1,isOpen:false}]},"EURUSD","1h");
describe("private live chart parsing and updates",()=>{
  it("uses only a fresh matching quote for the open bar",()=>{
    const quote=parseLiveTick(raw,"EURUSD")!;
    expect(quoteIsFresh(quote,now)).toBe(true);
    const candles=liveChartCandles(bars,quote,"1h",now);
    expect(candles[0].close).toBe(1.1);
    expect(candles[1].close).toBe(1.102);
    expect(candles[1].high).toBe(1.102);
  });
  it("does not move the candle with stale, closed, missing or different-interval ticks",()=>{
    for(const tick of [parseLiveTick({...raw,stale:true},"EURUSD"),parseLiveTick({...raw,marketState:"closed"},"EURUSD"),parseLiveTick({...raw,timestamp:"2026-12-29T13:00:00Z"},"EURUSD"),null]){
      expect(liveChartCandles(bars,tick,"1h",now)[1].close).toBe(1.1005);
    }
    expect(liveChartCandles([],parseLiveTick(raw,"EURUSD"),"1h",now)).toEqual([]);
  });
  it("rejects mismatched symbols and invalid OHLC geometry",()=>{
    expect(parseLiveTick(raw,"GBPUSD")).toBeNull();
    expect(parseLiveTick({...raw,bid:2},"EURUSD")).toBeNull();
    expect(parseLiveBars({symbol:"EURUSD",interval:"1h",bars:[{openTime:"2026-12-29T12:00:00Z",open:2,close:1,high:1,low:1}]},"EURUSD","1h")).toEqual([]);
    expect(bars[0].time).toBe("2026-12-29T11:00:00.000Z");
  });
});
