import { describe, expect, it } from "vitest";
import { DEFAULT_KEY_LEVEL, evaluateKeyLevelFrame, evaluateKeyLevelPreset } from "./setup-scanner-key-level";
import type { OhlcBar } from "./setup-scanner-instruments";

function fixture(): OhlcBar[] {
  const values = Array.from({length:200},()=>95);
  const recent = [95,96,98,99,100,98,94,90,98,101,103,106,108,106,104,102,100,102,104,103,102,100.2];
  values.splice(200-recent.length,recent.length,...recent);
  return values.map((close,i)=>({time:i*3600,open:close,close,high:close+0.02,low:i===199?99.99:close-0.02}));
}
const config={...DEFAULT_KEY_LEVEL,frame:"H1" as const,side:"long" as const};
describe("key level strategy",()=>{
  it("does not mistake reference prices or insufficient candles for a match",()=>{
    expect(evaluateKeyLevelPreset({},DEFAULT_KEY_LEVEL).status).toBe("unavailable");
    expect(evaluateKeyLevelFrame(fixture().slice(1),"H1","long",config).status).toBe("unavailable");
  });
  it("rejects flat candles without two-sided evidence",()=>{
    const bars=fixture().map(b=>({...b,open:100,close:100,high:100.02,low:99.98}));
    expect(evaluateKeyLevelFrame(bars,"H1","long",config).status).toBe("no match");
  });
  it("does not make missing trendline confirmation mandatory",()=>{
    const result=evaluateKeyLevelFrame(fixture(),"H1","long",config);
    expect(result.status).toBe("match");
    expect(result.checks).toHaveLength(2);
    expect(result.checks[1].note).toContain("not required");
    expect(result.checks[0].note).toContain("TP 1:2");
  });
  it("supports mirrored resistance retests for shorts",()=>{
    const bars=fixture().map(b=>({...b,open:200-b.open,close:200-b.close,high:200-b.low,low:200-b.high}));
    const result=evaluateKeyLevelFrame(bars,"H1","short",config);
    expect(result.status).toBe("match");
    expect(result.checks[0].note).toContain("TP 1:2");
  });
  it("rejects a close through the key level and active Fibonacci anchor",()=>{
    const bars=fixture();
    bars[199]={...bars[199],open:95,high:95.02,low:94.98,close:95};
    expect(evaluateKeyLevelFrame(bars,"H1","long",config).status).toBe("no match");
  });
  it("keeps unavailable alternatives explicit when other timeframes are missing",()=>{
    const bars=fixture().map(b=>({...b,open:100,close:100,high:100.02,low:99.98}));
    expect(evaluateKeyLevelPreset({H1:bars},DEFAULT_KEY_LEVEL).status).toBe("unavailable");
  });
  it("returns structured prices and evidence for a long setup",()=>{
    const result=evaluateKeyLevelFrame(fixture(),"H1","long",config);
    const setup=result.setups[0];
    expect(setup.direction).toBe("long");
    expect(setup.timeframe).toBe("H1");
    expect(setup.stopLoss).toBeLessThan(setup.zone.lower);
    expect(setup.entry).toBeGreaterThan(setup.zone.upper);
    expect(setup.targets[0].price-setup.entry).toBeCloseTo(setup.riskDistance);
    expect(setup.targets[1].price-setup.entry).toBeCloseTo(2*setup.riskDistance);
    expect(setup.fibonacci.level618).toBeLessThan(setup.entry);
    expect(setup.ema100).not.toBeNull();
    expect(setup.ema200).not.toBeNull();
    expect(setup.candleClosedAt).toBe(new Date(200*3600*1000).toISOString());
  });
  it("returns correctly oriented short targets and stop",()=>{
    const bars=fixture().map(b=>({...b,open:200-b.open,close:200-b.close,high:200-b.low,low:200-b.high}));
    const setup=evaluateKeyLevelFrame(bars,"H1","short",config).setups[0];
    expect(setup.stopLoss).toBeGreaterThan(setup.zone.upper);
    expect(setup.entry-setup.targets[0].price).toBeCloseTo(setup.riskDistance);
    expect(setup.entry-setup.targets[1].price).toBeCloseTo(2*setup.riskDistance);
  });
  it("includes every matching timeframe without fabricating a setup for unavailable data",()=>{
    const bars=fixture();
    const result=evaluateKeyLevelPreset({H1:bars,H4:bars.map(b=>({...b,time:b.time*4}))},DEFAULT_KEY_LEVEL);
    expect(result.setups.map(s=>s.timeframe).sort()).toEqual(["H1","H4"]);
    expect(evaluateKeyLevelPreset({},DEFAULT_KEY_LEVEL).setups).toEqual([]);
    const flat=bars.map(b=>({...b,open:100,close:100,high:100.02,low:99.98}));
    expect(evaluateKeyLevelFrame(flat,"H1","long",config).setups).toEqual([]);
  });
});

