import type { FundamentRow } from "./mock-data";

type Factor = NonNullable<FundamentRow["factors"]>[number];

export function instrumentBiasSummary(
  row: Pick<FundamentRow, "pair" | "category" | "bias">,
  factors: readonly Factor[],
) {
  const available = factors.filter((factor) =>
    Number.isFinite(factor.score) && factor.value.trim() &&
    !/^(?:n\/?a\b|[—–-]+$|unavailable\b|no data\b)/i.test(factor.value.trim()),
  );
  const support = available.filter(({ score }) => score > 0).sort((a, b) => b.score - a.score);
  const pressure = available.filter(({ score }) => score < 0).sort((a, b) => a.score - b.score);
  const bias = available.length === 0 ? "Unavailable" :
    row.bias === "Bullish" ? "Long bias" : row.bias === "Bearish" ? "Short bias" : "Neutral bias";
  const forex = row.category === "Forex" && /^[A-Z]{6}$/.test(row.pair);
  const subject = forex ? `${row.pair.slice(0, 3)} against ${row.pair.slice(3)}` : row.pair;
  const explanation = bias === "Unavailable"
    ? "There are no usable factor readings to explain the direction."
    : bias === "Long bias"
      ? `The overall score leans toward relative strength in ${subject}.`
      : bias === "Short bias"
        ? `The overall score leans toward relative weakness in ${subject}.`
        : `The overall score shows no clear directional bias for ${row.pair}.`;

  return {
    bias, explanation, support: support.slice(0, 3), pressure: pressure.slice(0, 3),
    unavailable: factors.length - available.length,
  };
}
