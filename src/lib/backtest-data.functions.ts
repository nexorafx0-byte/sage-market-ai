import { supabase } from "@/integrations/supabase/client";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { BACKTEST_SYMBOLS, BACKTEST_TIMEFRAMES } from "./backtest-types";

const inputSchema = z.object({
  symbol: z.enum(
    BACKTEST_SYMBOLS.map((item) => item.id) as [
      "EURUSD",
      "GBPUSD",
      "USDJPY",
      "EURJPY",
      "XAUUSD",
      "NASDAQ",
      "US30",
    ],
  ),
  timeframe: z.enum(
    BACKTEST_TIMEFRAMES.map((item) => item.id) as ["M1", "M5", "M15", "M30", "H1", "H4", "D1"],
  ),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const paidHistory = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inputSchema.extend({ token: z.string().min(1) }).parse(data))
  .handler(async ({ data }) => {
    const { hasPaidAccess } = await import("./paid-access.server");
    const { token, ...config } = data;
    if (!(await hasPaidAccess(token))) throw new Error("Backtesting requires a paid plan.");
    const { fetchBacktestHistory } = await import("./backtest-data.server");
    return fetchBacktestHistory(config);
  });

export async function getBacktestHistory({ data }: { data: z.input<typeof inputSchema> }) {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) throw new Error("Sign in to use Backtesting.");
  return paidHistory({ data: { ...data, token } });
}
