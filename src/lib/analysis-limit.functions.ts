import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const analysisLimit = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ token: z.string().min(1), open: z.boolean() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { checkAnalysisLimit } = await import("./analysis-limit.server");
    return checkAnalysisLimit(data.token, data.open);
  });
