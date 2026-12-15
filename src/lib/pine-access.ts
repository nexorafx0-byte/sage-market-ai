export type PineMeteredAction = "Create" | "Edit" | "Fix" | "Save";

const PRO_PLANS = new Set(["pro", "monthly", "yearly", "lifetime"]);

export function hasProPineAccess(plan: unknown): boolean {
  return PRO_PLANS.has(String(plan ?? "").toLowerCase());
}

export function pineMonthlyCap(action: PineMeteredAction, pro: boolean): number {
  if (action === "Save") return pro ? 0 : 2;
  if (action === "Create") return pro ? 50 : 2;
  return pro ? 100 : 3;
}
