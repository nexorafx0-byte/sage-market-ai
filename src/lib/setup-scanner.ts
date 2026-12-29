import { z } from "zod";
import { SCAN_FRAMES } from "./setup-scanner-instruments";

const period = z.number().int().min(2).max(400);
const timeframe = z.enum(SCAN_FRAMES);
const optionalFrame = timeframe.optional();
const scope = z.enum(["base", "quote", "difference", "us"]);
const cotScope = z.enum(["base", "quote", "relative", "asset"]);
const pivot = z.number().int().min(2).max(20);
const operand = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("rate") }),
  z.object({ kind: z.literal("price"), timeframe, field: z.enum(["open", "high", "low", "close"]) }),
  z.object({ kind: z.literal("ema"), period, timeframe: optionalFrame }),
  z.object({ kind: z.literal("sma"), period, timeframe: optionalFrame }),
  z.object({ kind: z.literal("level"), value: z.number().finite() }),
  z.object({ kind: z.literal("high"), period, timeframe: optionalFrame }),
  z.object({ kind: z.literal("low"), period, timeframe: optionalFrame }),
  z.object({ kind: z.literal("fib"), period, ratio: z.number().min(0).max(1), from: z.enum(["high", "low"]), timeframe: optionalFrame }),
  z.object({ kind: z.literal("rsi"), period, timeframe: optionalFrame }),
  z.object({ kind: z.literal("atr"), period, timeframe }),
  z.object({ kind: z.literal("volume"), timeframe }),
  z.object({ kind: z.literal("round"), step: z.number().finite().positive(), timeframe: optionalFrame }),
  z.object({ kind: z.literal("swing"), timeframe, side: z.enum(["high", "low"]), pivot, lookback: period }),
  z.object({ kind: z.literal("trendline"), timeframe, side: z.enum(["high", "low"]), pivot, lookback: period }),
  z.object({ kind: z.literal("zone"), timeframe, side: z.enum(["supply", "demand"]), edge: z.enum(["lower", "upper"]), pivot, lookback: period, freshness: z.enum(["fresh", "any"]) }),
  z.object({ kind: z.literal("cot"), scope: cotScope, group: z.enum(["auto", "commercial", "noncommercial", "retail"]), metric: z.enum(["net", "netPctOi", "longPct", "shortPct", "openInterest", "netChange", "index"]), weeks: z.number().int().min(4).max(104).optional() }),
  z.object({ kind: z.literal("macro"), scope, metric: z.enum(["gdp", "inflation", "unemployment", "openScore"]) }),
  z.object({ kind: z.literal("seasonality"), years: z.number().int().min(3).max(25), month: z.union([z.literal("current"), z.number().int().min(1).max(12)]), metric: z.enum(["averageReturn", "positivePct"]) }),
  z.object({ kind: z.literal("company"), metric: z.enum(["revenue", "operatingIncome", "netIncome", "operatingCashFlow"]), measure: z.enum(["value", "growthPct"]) }),
]);

const rule = z.object({
  left: operand,
  right: operand,
  operator: z.enum(["above", "below", "atOrAbove", "atOrBelow", "crossesAbove", "crossesBelow", "near"]),
  tolerancePct: z.number().positive().max(10).optional(),
}).refine((value) => value.operator !== "near" || value.tolerancePct !== undefined).refine((value) => value.left.kind !== "level" || value.right.kind !== "level");

export const setupStrategy = z.object({
  direction: z.enum(["long", "short", "unspecified"]),
  keyLevelPreset: z.object({
    frame: z.enum(["H1", "H4", "both"]),
    side: z.enum(["long", "short", "both"]),
    tolerancePct: z.number().min(0.001).max(2),
    bufferPct: z.number().min(0.001).max(2),
  }).optional(),
  rules: z.array(rule).max(20),
  unresolved: z.array(z.string().trim().min(1).max(300)).max(20),
}).refine(value => !value.keyLevelPreset || (value.rules.length === 0 && value.unresolved.length === 0), "Preset cannot be combined with unrelated mandatory conditions.");
export type SetupStrategy = z.infer<typeof setupStrategy>;
export type Operand = z.infer<typeof operand>;
export type SetupRule = SetupStrategy["rules"][number];
export { describeSetupRule, evaluateSetup } from "./setup-scanner-engine";

