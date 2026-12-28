import { describe, expect, it } from "vitest";
import {
  SCAN_AGENTS,
  MAX_TEAM_BATCH,
  automaticReviewSelection,
  buildTeamReview,
  type AgentOpinion,
  type ScanRow,
} from "./setup-scanner-team";

const allSupport: AgentOpinion[] = SCAN_AGENTS.map(({ id }) => ({
  agent: id,
  verdict: "supports",
  explanation: "Measured rule passed.",
  ruleNumbers: [1],
}));
function row(instrument = "EURUSD", status: ScanRow["status"] = "match", passed: boolean | null = true): ScanRow {
  return {
    instrument,
    status,
    latest: { rate: 1.1, date: "2026-12-24" },
    checks: [{ label: "Rate is above EMA 200", left: 1.1, right: 1.05, passed }],
  };
}

describe("setup scanner team", () => {
  it("only identifies a research candidate with unanimous support and verified rules", () => {
    expect(buildTeamReview(row(), "long", allSupport).consensus).toBe("candidate");
  });
  it("does not allow agents to override a failed or missing required rule", () => {
    expect(buildTeamReview(row("EURUSD", "no match", false), "long", allSupport).consensus).toBe("no-match");
    expect(buildTeamReview(row("EURUSD", "match", false), "long", allSupport).consensus).toBe("no-match");
    expect(buildTeamReview(row("EURUSD", "unavailable", null), "long", allSupport).consensus).toBe("unavailable");
    expect(buildTeamReview(row("EURUSD", "match", null), "long", allSupport).consensus).toBe("unavailable");
    expect(buildTeamReview({ ...row(), checks: [] }, "long", allSupport).consensus).toBe("unavailable");
  });
  it("requires manual review if direction is unspecified or an agent challenges the match", () => {
    expect(buildTeamReview(row(), "unspecified", allSupport).consensus).toBe("attention");
    const disputed = allSupport.map((opinion): AgentOpinion => opinion.agent === "risk" ? { ...opinion, verdict: "caution" } : opinion);
    expect(buildTeamReview(row(), "short", disputed).consensus).toBe("attention");
  });
  it("does not treat a missing or duplicate agent as unanimous agreement", () => {
    const partial = buildTeamReview(row(), "long", [allSupport[0], allSupport[0], allSupport[1], allSupport[2]]);
    expect(partial.consensus).toBe("attention");
    expect(partial.opinions.find(({ agent }) => agent === "risk")?.verdict).toBe("unavailable");
  });
  it("auto-reviews up to the batch cap, preferring matches and excluding unavailable evidence", () => {
    const matches = Array.from({ length: 10 }, (_, i) => row(`PAIR${i}`));
    const selected = automaticReviewSelection([row("NO", "no match", false), row("UNAVAILABLE", "unavailable", null), ...matches]);
    expect(selected).toEqual(matches.slice(0, MAX_TEAM_BATCH).map(({ instrument }) => instrument));
  });
  it("auto-reviews closest misses when no match exists", () => {
    const near = { ...row("NEAR", "no match", false), checks: [...row().checks, ...row("NEAR", "no match", false).checks] };
    expect(automaticReviewSelection([row("FAR", "no match", false), row("MISSING", "unavailable", null), near])).toEqual(["NEAR", "FAR"]);
    expect(automaticReviewSelection([row("MISSING", "unavailable", null)])).toEqual(["MISSING"]);
  });
});
