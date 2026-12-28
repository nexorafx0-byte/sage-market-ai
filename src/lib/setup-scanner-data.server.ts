import { getReferenceChartData } from "./reference-charts.server";
import { evaluateSetup, type SetupStrategy } from "./setup-scanner";
import type { ScanRow } from "./setup-scanner-team";

export async function scanPairs(strategy: SetupStrategy, instruments: string[]): Promise<ScanRow[]> {
  return Promise.all(
    [...new Set(instruments)].map(async (instrument): Promise<ScanRow> => {
      try {
        const { points, stale } = await getReferenceChartData(instrument, []);
        const checks = evaluateSetup(strategy.rules, points);
        const latest = points.at(-1);
        const age = latest ? Date.now() - Date.parse(`${latest.date}T00:00:00Z`) : Infinity;
        const status =
          !latest || !Number.isFinite(age) || age < 0 || age > 7 * 86400000 || stale || checks.some(({ passed }) => passed === null)
            ? "unavailable"
            : checks.every(({ passed }) => passed)
              ? "match"
              : "no match";
        return { instrument, latest: latest ?? null, status, checks };
      } catch {
        return { instrument, latest: null, status: "unavailable", checks: evaluateSetup(strategy.rules, []) };
      }
    }),
  );
}

