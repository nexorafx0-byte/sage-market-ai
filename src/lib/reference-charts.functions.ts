import { requireMarketmindAccess } from "./access-middleware";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { REFERENCE_INSTRUMENTS } from "./reference-charts";

const instrument = z
  .string()
  .refine((value) => REFERENCE_INSTRUMENTS.some(({ id }) => id === value));
const input = z.object({
  instrument,
  watch: z.array(instrument).max(REFERENCE_INSTRUMENTS.length),
});

export const getReferenceChart = createServerFn({ method: "GET" })
  .middleware([requireMarketmindAccess])
  .inputValidator((data: z.input<typeof input>) => input.parse(data))
  .handler(async ({ data }) => {
    const { getReferenceChartData } = await import("./reference-charts.server");
    return getReferenceChartData(data.instrument, data.watch);
  });
