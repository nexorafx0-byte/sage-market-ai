import { requireMarketmindAccess } from "./access-middleware";
import { createServerFn } from "@tanstack/react-start";

import { buildMarketAnalysisSafe } from "./real-market.server";

export const getMarketAnalysis = createServerFn({ method: "GET" })
  .middleware([requireMarketmindAccess])
  .handler(async () => {
    return await buildMarketAnalysisSafe();
  });
