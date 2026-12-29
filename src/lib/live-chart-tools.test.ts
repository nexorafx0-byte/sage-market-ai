import { describe, expect, it } from "vitest";
import { emaSeries, fibonacciLevels } from "./live-chart-tools";
describe("interactive live chart tools",()=>{
  it("measures Fibonacci retracements from either direction",()=>{
    expect(fibonacciLevels(100,200).find(l=>l.ratio===0.618)?.price).toBeCloseTo(138.2);
    expect(fibonacciLevels(200,100).find(l=>l.ratio===0.618)?.price).toBeCloseTo(161.8);
    expect(fibonacciLevels(100,200).at(0)?.price).toBe(200);
    expect(fibonacciLevels(100,200).at(-1)?.price).toBe(100);
  });
  it("never fabricates an EMA200 with fewer than 200 real bars",()=>{
    const bars=Array.from({length:199},(_,i)=>({time:i,close:10}));
    expect(emaSeries(bars,200)).toEqual([]);
    expect(emaSeries(bars,100)).toHaveLength(100);
    expect(emaSeries([...bars,{time:199,close:10}],200)).toEqual([{time:199,value:10}]);
  });
  it("updates EMA with the standard smoothing factor",()=>{
    expect(emaSeries([{time:1,close:10},{time:2,close:14},{time:3,close:18}],2)).toEqual([{time:2,value:12},{time:3,value:16}]);
  });
});
