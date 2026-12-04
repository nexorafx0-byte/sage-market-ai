import { describe, expect, it } from "vitest";

import { COT_GROUPS, cotCurrencyPanels, forexPairCurrencies } from "./instrument-detail";
import { fundamentScore } from "./mock-data";
import type { CotCurrencyReal } from "./market-types";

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

  it("keeps EUR and USD separate and never substitutes EUR positions for missing USD data", () => {
    const row = fundamentScore.find((item) => item.pair === "EURUSD");
    if (!row) throw new Error("EURUSD fixture missing");
    const eur: CotCurrencyReal = {
      currency: "EUR", code: "099741", source: "CFTC",
      cot: { commercial: [], noncommercial: [], retail: [] },
    };
    const panels = cotCurrencyPanels(row, { macro: [], cot: eur.cot, cotSource: "CFTC", cotCurrencies: [eur] });
    expect(panels.map((panel) => panel.currency)).toEqual(["EUR", "USD"]);
    expect(panels[0]).toBe(eur);
    expect(panels[1]?.cot).toEqual({ commercial: [], noncommercial: [], retail: [] });
    expect(panels[1]?.code).toBe("—");
  });

  it("returns CFTC panels in forex pair order rather than response order", () => {
    const row = fundamentScore.find((item) => item.pair === "EURUSD");
    if (!row) throw new Error("EURUSD fixture missing");
    const cot = { commercial: [], noncommercial: [], retail: [] };
    const panels = cotCurrencyPanels(row, {
      macro: [], cot, cotSource: "CFTC",
      cotCurrencies: [
        { currency: "USD", code: "098662", source: "CFTC", cot },
        { currency: "EUR", code: "099741", source: "CFTC", cot },
      ],
    });
    expect(panels.map((panel) => [panel.currency, panel.code])).toEqual([["EUR", "099741"], ["USD", "098662"]]);
  });
});
