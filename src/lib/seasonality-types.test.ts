import { describe, expect, it } from "vitest";

import { MARKET_SYMBOLS, SEASONALITY_SYMBOLS } from "./seasonality-types";

const FOREX_GROUPS = new Set([
  "USD pairs",
  "EUR crosses",
  "GBP crosses",
  "JPY crosses",
  "AUD / NZD / CAD crosses",
  "Exotic pairs",
]);

describe("seasonality instrument coverage", () => {
  it("offers every configured forex pair", () => {
    const expected = MARKET_SYMBOLS.filter((symbol) => FOREX_GROUPS.has(symbol.group)).map(
      (symbol) => symbol.id,
    );
    const available = new Set<string>(SEASONALITY_SYMBOLS.map((symbol) => symbol.id));

    expect(expected).toHaveLength(34);
    expect(expected.filter((id) => !available.has(id))).toEqual([]);
  });

  it("uses a free public source for USDTRY and USDPLN", () => {
    expect(SEASONALITY_SYMBOLS.find((symbol) => symbol.id === "USDTRY")?.fred).toBe("ECB:USDTRY");
    expect(SEASONALITY_SYMBOLS.find((symbol) => symbol.id === "USDPLN")?.fred).toBe("ECB:USDPLN");
  });
});
