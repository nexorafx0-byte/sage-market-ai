import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const accessStatus = z.object({
  kind: z.enum(["owner", "lifetime", "paid", "trial", "expired", "eligible"]),
  trialEndsAt: z.string().nullable(),
  paidUntil: z.string().nullable(),
  hasBilling: z.boolean(),
});

export const getAccessStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("marketmind_access_status");
    if (error) throw new Error("Unable to verify MARKETMIND access.");
    return accessStatus.parse(data);
  });

export const startTrial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { error } = await context.supabase.rpc("start_marketmind_trial");
    if (error) throw new Error("Could not start the trial. Verify your sign-in email first.");
  });

export const createCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.enum(["monthly", "yearly", "lifetime"]).parse(data))
  .handler(async ({ context, data }) => {
    const status = await context.supabase.rpc("marketmind_access_status");
    if (status.error) throw new Error("Unable to verify MARKETMIND access.");
    if (["owner", "lifetime"].includes(accessStatus.parse(status.data).kind)) {
      throw new Error("Your account already has permanent access.");
    }
    const { purchasePlan } = await import("./billing.server");
    return purchasePlan(context.userId, data);
  });

export const manageBilling = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { openBillingPortal } = await import("./billing.server");
    return openBillingPortal(context.userId);
  });
