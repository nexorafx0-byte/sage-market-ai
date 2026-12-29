import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { SCANNER_INSTRUMENTS, MAX_CSV_BYTES } from "./setup-scanner-instruments";
import { setupStrategy, type SetupStrategy } from "./setup-scanner";
import { MAX_TEAM_BATCH } from "./setup-scanner-team";

const instrument = z.string().refine((id) => SCANNER_INSTRUMENTS.some((item) => item.id === id));
const strategyText = z.string().trim().min(1).max(3000);
const token = z.string().min(1);
const csv = z.string().max(MAX_CSV_BYTES).optional();
const csvPermitted = z.literal(true).optional();
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("compile"), text: strategyText, token }),
  z.object({
    action: z.literal("scan"),
    strategy: setupStrategy,
    instruments: z.array(instrument).min(1).max(SCANNER_INSTRUMENTS.length),
    token, csv, csvPermitted,
  }),
  z.object({
    action: z.literal("review"),
    text: strategyText,
    strategy: setupStrategy,
    instruments: z.array(instrument).min(1).max(MAX_TEAM_BATCH),
    token, csv, csvPermitted,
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

    if (data.action === "review" && data.strategy.keyLevelPreset) {
      throw new Error("External AI review is disabled for this preset. Local measured results remain available.");
    }

    // Always calculate market evidence on the server, including for follow-up team reviews.
    const { scanPairs } = await import("./setup-scanner-data.server");
    if (data.csv && !data.csvPermitted) throw new Error("Confirm you have permission to use the imported candles.");
    const { parseScannerCsv } = await import("./setup-scanner-csv");
    const uploads = data.csv ? parseScannerCsv(data.csv) : [];
    const rows = await scanPairs(data.strategy, data.instruments, uploads);
    if (data.action === "review") {
      const { reviewSetupTeam } = await import("./setup-scanner-agents.server");
      return { action: data.action, results: await reviewSetupTeam(data.text, data.strategy, rows) } as const;
    }
    return { action: data.action, rows } as const;
  });

export async function runSetupRequest(
  input:
    | { action: "compile"; text: string }
    | { action: "scan"; strategy: SetupStrategy; instruments: string[]; csv?: string; csvPermitted?: true }
    | { action: "review"; text: string; strategy: SetupStrategy; instruments: string[]; csv?: string; csvPermitted?: true },
) {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) throw new Error("Sign in to use Setup Scanner.");
  return setupRequest({ data: { ...input, token } });
}

