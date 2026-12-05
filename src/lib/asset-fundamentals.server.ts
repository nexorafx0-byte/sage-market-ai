import { STOCK_METRICS } from "./asset-fundamentals";

type Fact = { start?: string; end: string; val: number; form: string; filed: string };
type CompanyFacts = { facts?: { "us-gaap"?: Record<string, { units?: { USD?: Fact[] } }> } };

export function annualMetrics(data: CompanyFacts) {
  const gaap = data.facts?.["us-gaap"];
  return STOCK_METRICS.flatMap(({ label, tags }) => {
    const latest = tags
      .flatMap((tag) => gaap?.[tag]?.units?.USD ?? [])
      .filter((fact) => {
        if (fact.form !== "10-K" || !fact.start || !Number.isFinite(fact.val)) return false;
        const days = (Date.parse(fact.end) - Date.parse(fact.start)) / 86400000;
        return days >= 350 && days <= 380;
      })
      .sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed))[0];

    return latest ? [{ label, value: latest.val, periodEnd: latest.end }] : [];
  });
}

const cache = new Map<
  string,
  { expires: number; request: Promise<ReturnType<typeof annualMetrics>> }
>();

export async function getCompanyFacts(cik: string) {
  const existing = cache.get(cik);
  if (existing && existing.expires > Date.now()) return existing.request;
  const request = (async () => {
    const response = await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, {
      headers: { Accept: "application/json", "User-Agent": "MARKETMIND nexorafx0@gmail.com" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("SEC filings are temporarily unavailable");
    return annualMetrics(await response.json());
  })();
  cache.set(cik, { expires: Date.now() + 60 * 60 * 1000, request });
  try {
    return await request;
  } catch (error) {
    if (cache.get(cik)?.request === request) cache.delete(cik);
    throw error;
  }
}
