import { describe, expect, it } from "vitest";

import { hasProPineAccess, pineMonthlyCap } from "./pine-access";

describe("Pine plan mapping", () => {
  it("maps Monthly, Yearly, Lifetime and the legacy Pro label to paid access", () => {
    for (const plan of ["monthly", "Monthly", "YEARLY", "lifetime", "pro"]) {
      expect(hasProPineAccess(plan)).toBe(true);
    }
  });

  it("treats Free, missing and unrecognized plans as free access", () => {
    for (const plan of ["free", "basic", "", null, undefined]) {
      expect(hasProPineAccess(plan)).toBe(false);
    }
  });

  it("keeps the free monthly creation, edit, fix and two-script limits", () => {
    expect(pineMonthlyCap("Create", false)).toBe(2);
    expect(pineMonthlyCap("Edit", false)).toBe(3);
    expect(pineMonthlyCap("Fix", false)).toBe(3);
    expect(pineMonthlyCap("Save", false)).toBe(2);
  });

  it("keeps paid generation limits and unlimited saved scripts", () => {
    expect(pineMonthlyCap("Create", true)).toBe(50);
    expect(pineMonthlyCap("Edit", true)).toBe(100);
    expect(pineMonthlyCap("Fix", true)).toBe(100);
    expect(pineMonthlyCap("Save", true)).toBe(0);
  });
});
