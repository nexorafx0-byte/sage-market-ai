export function cotScoringGroup(category: string, pair: string) {
  // Bitcoin also appears in the legacy commodity list.
  return category === "Commodities" && pair !== "BTCUSD" ? "commercial" : "noncommercial";
}
