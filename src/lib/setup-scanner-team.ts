import type { KeyLevelSetup } from "./setup-scanner-key-level";
import type { ReferencePoint } from "./reference-charts";
import type { evaluateSetup, SetupStrategy } from "./setup-scanner";

export const SCAN_AGENTS = [
  {
    id: "strategy",
    name: "Strategy Agent",
    specialty: "Checks that the interpreted rules match your original strategy.",
  },
  {
    id: "technical",
    name: "Technical Agent",
    specialty: "Examines price evidence, indicators and failed conditions.",
  },
  {
    id: "macro",
    name: "Macro & Positioning Agent",
    specialty: "Reviews public macro, COT, seasonality and company evidence required by your strategy.",
  },
  {
    id: "risk",
    name: "Risk & Challenge Agent",
    specialty: "Challenges the setup and identifies missing evidence and limitations.",
  },
] as const;

export const MAX_TEAM_BATCH = 6;
export type AgentId = (typeof SCAN_AGENTS)[number]["id"];
export type ScanCheck = ReturnType<typeof evaluateSetup>[number];
export type ScanRow = {
  instrument: string;
  direction?: "long" | "short";
  setups?: KeyLevelSetup[];
  latest: ReferencePoint | null;
  status: "match" | "no match" | "unavailable";
  checks: ScanCheck[];
};
export type AgentOpinion = {
  agent: AgentId;
  verdict: "supports" | "caution" | "reject" | "unavailable";
  explanation: string;
  ruleNumbers: number[];
};
export type TeamReview = {
  instrument: string;
  opinions: AgentOpinion[];
  consensus: "candidate" | "attention" | "no-match" | "unavailable";
  explanation: string;
  synthesis?: string;
};

export function buildTeamReview(
  row: ScanRow,
  direction: SetupStrategy["direction"],
  opinions: AgentOpinion[],
): TeamReview {
  // Always maintain one distinct opinion per role. Missing roles cannot approve a setup.
  const complete = SCAN_AGENTS.map(({ id }) =>
    opinions.find((opinion) => opinion.agent === id) ?? {
      agent: id,
      verdict: "unavailable" as const,
      explanation: "This agent did not return a valid review.",
      ruleNumbers: [],
    },
  );
  const base = { instrument: row.instrument, opinions: complete };
  if (row.status === "unavailable" || !row.checks.length || row.checks.some((c) => c.passed === null)) {
    return { ...base, consensus: "unavailable", explanation: "A required strategy condition is unresolved or market evidence is missing or outdated. No candidate can be verified." };
  }
  if (row.status !== "match" || row.checks.some((c) => c.passed !== true)) {
    return { ...base, consensus: "no-match", explanation: "At least one required strategy rule failed. AI opinions cannot override this result." };
  }
  if (direction === "unspecified") {
    return { ...base, consensus: "attention", explanation: "The measured rules passed, but the strategy does not specify a trade direction." };
  }
  if (complete.some((opinion) => opinion.verdict !== "supports")) {
    return { ...base, consensus: "attention", explanation: "The measured rules passed, but the AI team raised concerns or could not complete its review. Inspect the individual opinions." };
  }
  return { ...base, consensus: "candidate", explanation: "Every measured entry rule passed and all four agents support classifying this as a research candidate. Verify live conditions and your own risk rules before acting." };
}

/** Review matches first, then measurable misses, or diagnose incomplete setups if neither exists. */
export function automaticReviewSelection(rows: ScanRow[]): string[] {
  const available = rows.filter((row) => row.status !== "unavailable");
  const matches = available.filter((row) => row.status === "match");
  if (matches.length) return matches.slice(0, MAX_TEAM_BATCH).map((row) => row.instrument);
  return [...(available.length ? available : rows)]
    .sort((a, b) => b.checks.filter((c) => c.passed === true).length - a.checks.filter((c) => c.passed === true).length)
    .slice(0, 3)
    .map((row) => row.instrument);
}


