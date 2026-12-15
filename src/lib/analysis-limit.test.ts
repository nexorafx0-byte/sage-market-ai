import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkAnalysisLimit } from "./analysis-limit.server";

type UsageRow = { owner: string; period: string; action: string; used: number };

const state = vi.hoisted(() => ({ rows: [] as UsageRow[] }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: {
      getUser: async (token: string) =>
        token === "invalid"
          ? { data: { user: null }, error: Error("Invalid test session") }
          : {
              data: { user: { id: `${token}-test-user`, app_metadata: { plan: token } } },
              error: null,
            },
    },
    from: (table: string) => {
      if (table !== "pine_usage") throw Error("Unexpected test table");
      let owner = "";
      let period = "";
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          if (column === "owner") owner = value;
          if (column === "period") period = value;
          return query;
        },
        in: async (column: string, actions: string[]) => ({
          data:
            column === "action"
              ? state.rows.filter(
                  (row) =>
                    row.owner === owner && row.period === period && actions.includes(row.action),
                )
              : [],
          error: null,
        }),
        insert: async (row: UsageRow) => {
          if (
            state.rows.some(
              (existing) =>
                existing.owner === row.owner &&
                existing.period === row.period &&
                existing.action === row.action,
            )
          )
            return { error: { code: "23505" } };
          state.rows.push(row);
          return { error: null };
        },
      };
      return query;
    },
  },
}));

describe("Free daily instrument-detail opens", () => {
  beforeEach(() => {
    state.rows.length = 0;
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows three total opens including repeats and denies the fourth", async () => {
    expect(await checkAnalysisLimit("free", false)).toEqual({ allowed: true, remaining: 3 });

    // The server deliberately receives no instrument identity: reopening the same
    // instrument consumes another slot, exactly like opening a different one.
    await expect(checkAnalysisLimit("free", true)).resolves.toEqual({
      allowed: true,
      remaining: 2,
    });
    await expect(checkAnalysisLimit("free", true)).resolves.toEqual({
      allowed: true,
      remaining: 1,
    });
    await expect(checkAnalysisLimit("free", true)).resolves.toEqual({
      allowed: true,
      remaining: 0,
    });
    await expect(checkAnalysisLimit("free", true)).resolves.toEqual({
      allowed: false,
      remaining: 0,
    });
    expect(state.rows).toHaveLength(3);
  });

  it("resets at midnight in Bratislava rather than midnight UTC", async () => {
    vi.setSystemTime(new Date("2026-12-15T22:30:00Z")); // 23:30 in Bratislava
    for (let open = 0; open < 3; open++) await checkAnalysisLimit("free", true);
    await expect(checkAnalysisLimit("free", true)).resolves.toEqual({
      allowed: false,
      remaining: 0,
    });

    vi.setSystemTime(new Date("2026-12-15T23:00:00Z")); // 00:00 next day in Bratislava
    await expect(checkAnalysisLimit("free", true)).resolves.toEqual({
      allowed: true,
      remaining: 2,
    });
    expect(new Set(state.rows.map((row) => row.period))).toEqual(
      new Set(["2026-12-15", "2026-12-16"]),
    );
  });

  it.each(["monthly", "yearly", "lifetime", "pro"])(
    "keeps %s opens unlimited without consuming Free slots",
    async (plan) => {
      for (let open = 0; open < 5; open++) {
        await expect(checkAnalysisLimit(plan, true)).resolves.toEqual({
          allowed: true,
          remaining: null,
        });
      }
      expect(state.rows).toHaveLength(0);
    },
  );

  it("rejects an invalid authenticated session", async () => {
    await expect(checkAnalysisLimit("invalid", true)).rejects.toThrow("Session expired");
  });
});
