import { createServerFn } from "@tanstack/react-start";
import { STOCKS } from "./asset-fundamentals";

export const getStockFundamentals = createServerFn({ method: "GET" })
  .inputValidator((symbol: string) => {
    const stock = STOCKS.find((item) => item.symbol === symbol);
    if (!stock) throw new Error("Unsupported stock");
    return stock.cik;
  })
  .handler(async ({ data }) => {
    const { getCompanyFacts } = await import("./asset-fundamentals.server");
    return getCompanyFacts(data);
  });
