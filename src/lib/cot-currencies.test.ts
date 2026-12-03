import { describe, expect, it } from "vitest";

import { COT_GROUPS, forexPairCurrencies } from "./instrument-detail";

describe("COT currency breakdown", () => {
  it("splits EURUSD into EUR and USD in pair order", () => {
    expect(forexPairCurrencies("EURUSD")).toEqual(["EUR", "USD"]);
    expect(forexPairCurrencies("USDJPY")).toEqual(["USD", "JPY"]);
    expect(forexPairCurrencies("XAUUSD")).toEqual([]);
  });

  it("includes all three CFTC trader groups", () => {
    expect(COT_GROUPS.map((group) => group.key)).toEqual([
      "noncommercial",
      "commercial",
      "retail",
    ]);
    expect(COT_GROUPS.map((group) => group.label)).toEqual([
      "Non-Commercial",
      "Commercial",
      "Small Traders",
    ]);
  });
});
