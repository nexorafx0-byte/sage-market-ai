import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { REFERENCE_INSTRUMENTS } from "./reference-charts";
import { evaluateSetup, setupStrategy, type SetupStrategy } from "./setup-scanner";

const requestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("compile"),
    text: z.string().trim().min(12).max(3000),
    token: z.string().min(1),
  }),
  z.object({
    action: z.literal("scan"),
    strategy: setupStrategy,
    instruments: z
      .array(z.string().refine((id) => REFERENCE_INSTRUMENTS.some((item) => item.id === id)))
      .min(1)
      .max(REFERENCE_INSTRUMENTS.length),
    token: z.string().min(1),
  }),
]);

const setupRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => requestSchema.parse(data))
  .handler(async ({ data }) => {
    const { hasPaidAccess } = await import("./paid-access.server");
    if (!(await hasPaidAccess(data.token))) throw new Error("Setup Scanner requires a paid plan.");

    if (data.action === "compile") {
      const { compileSetupStrategy } = await import("./setup-scanner.server");
      return { action: data.action, strategy: await compileSetupStrategy(data.text) } as const;
    }

    if (!data.strategy.rules.length || data.strategy.unresolved.length) {
      throw new Error("Resolve the strategy rules before scanning.");
    }

    const { getReferenceChartData } = await import("./reference-charts.server");
    const rows = await Promise.all(
      [...new Set(data.instruments)].map(async (instrument) => {
        const { points, stale } = await getReferenceChartData(instrument, []);
        const checks = evaluateSetup(data.strategy.rules, points);
        const latest = points.at(-1);
        const age = latest ? Date.now() - Date.parse(`${latest.date}T00:00:00Z`) : Infinity;
        const status =
          !latest || age > 7 * 86400000 || stale || checks.some(({ passed }) => passed === null)
            ? "unavailable"
            : checks.every(({ passed }) => passed)
              ? "match"
              : "no match";
        return { instrument, latest: latest ?? null, status, checks };
      }),
    );
    return { action: data.action, rows } as const;
  });

export async function runSetupRequest(
  input:
    | { action: "compile"; text: string }
    | { action: "scan"; strategy: SetupStrategy; instruments: string[] },
) {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) throw new Error("Sign in to use Setup Scanner.");
  return setupRequest({ data: { ...input, token } });
}
