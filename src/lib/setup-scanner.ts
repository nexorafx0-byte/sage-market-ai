import { z } from "zod";
import type { ReferencePoint } from "./reference-charts";

const period = z.number().int().min(2).max(400);
const operand = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("rate") }),
  z.object({ kind: z.literal("ema"), period }),
  z.object({ kind: z.literal("level"), value: z.number().finite().positive() }),
  z.object({ kind: z.literal("high"), period }),
  z.object({ kind: z.literal("low"), period }),
  z.object({
    kind: z.literal("fib"),
    period,
    ratio: z.number().min(0).max(1),
    from: z.enum(["high", "low"]),
  }),
]);

const rule = z
  .object({
    left: operand,
    right: operand,
    operator: z.enum(["above", "below", "crossesAbove", "crossesBelow", "near"]),
    tolerancePct: z.number().positive().max(10).optional(),
  })
  .refine((value) => value.operator !== "near" || value.tolerancePct !== undefined);

export const setupStrategy = z.object({
  direction: z.enum(["long", "short", "unspecified"]),
  rules: z.array(rule).max(12),
  unresolved: z.array(z.string().trim().min(1).max(300)).max(12),
});

export type SetupStrategy = z.infer<typeof setupStrategy>;
type Operand = z.infer<typeof operand>;
type Rule = SetupStrategy["rules"][number];

function label(value: Operand): string {
  switch (value.kind) {
    case "rate":
      return "Latest reference rate";
    case "ema":
      return `EMA ${value.period}`;
    case "level":
      return String(value.value);
    case "high":
      return `High of prior ${value.period} observations`;
    case "low":
      return `Low of prior ${value.period} observations`;
    case "fib":
      return `${value.ratio * 100}% Fibonacci from ${value.from} of prior ${value.period} observations`;
  }
}

const operators = {
  above: "is above",
  below: "is below",
  crossesAbove: "crosses above",
  crossesBelow: "crosses below",
};

export function describeSetupRule(rule: Rule) {
  const operation =
    rule.operator === "near" ? `is within ${rule.tolerancePct}% of` : operators[rule.operator];
  return `${label(rule.left)} ${operation} ${label(rule.right)}`;
}

function reading(
  value: Operand,
  points: readonly ReferencePoint[],
  index: number,
): number | undefined {
  if (index < 0) return undefined;
  if (value.kind === "rate") return points[index]?.rate;
  if (value.kind === "level") return value.value;
  if (value.kind === "ema") {
    if (index + 1 < value.period) return undefined;
    let average =
      points.slice(0, value.period).reduce((sum, point) => sum + point.rate, 0) / value.period;
    const alpha = 2 / (value.period + 1);
    for (let i = value.period; i <= index; i++) average += alpha * (points[i].rate - average);
    return average;
  }
  if (index < value.period) return undefined;
  const window = points.slice(index - value.period, index).map(({ rate }) => rate);
  const low = Math.min(...window);
  const high = Math.max(...window);
  if (value.kind === "high") return high;
  if (value.kind === "low") return low;
  return value.from === "low"
    ? low + value.ratio * (high - low)
    : high - value.ratio * (high - low);
}

export function evaluateSetup(rules: SetupStrategy["rules"], points: readonly ReferencePoint[]) {
  const index = points.length - 1;
  return rules.map((rule) => {
    const left = reading(rule.left, points, index);
    const right = reading(rule.right, points, index);
    let passed: boolean | null = null;
    if (left !== undefined && right !== undefined) {
      switch (rule.operator) {
        case "above":
          passed = left > right;
          break;
        case "below":
          passed = left < right;
          break;
        case "near":
          if (rule.tolerancePct !== undefined && right !== 0)
            passed = Math.abs((left - right) / right) * 100 <= rule.tolerancePct;
          break;
        case "crossesAbove":
        case "crossesBelow": {
          const previousLeft = reading(rule.left, points, index - 1);
          const previousRight = reading(rule.right, points, index - 1);
          if (previousLeft !== undefined && previousRight !== undefined) {
            passed =
              rule.operator === "crossesAbove"
                ? previousLeft <= previousRight && left > right
                : previousLeft >= previousRight && left < right;
          }
          break;
        }
      }
    }
    return { label: describeSetupRule(rule), passed, left: left ?? null, right: right ?? null };
  });
}
