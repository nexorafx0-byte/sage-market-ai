export type PineMeteredAction = "Create" | "Edit" | "Fix" | "Save";

const PRO_PLANS = new Set(["pro", "monthly", "yearly", "lifetime"]);

export function hasProPineAccess(plan: unknown): boolean {
  return PRO_PLANS.has(String(plan ?? "").toLowerCase());
}

export function pineMonthlyCap(action: PineMeteredAction, pro: boolean): number {
  if (!pro) return 0;
  if (action === "Save") return 0;
  return action === "Create" ? 50 : 100;
}
