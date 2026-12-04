import { createMiddleware } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const requireMarketmindAccess = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    const { data, error } = await context.supabase.rpc("marketmind_has_access");
    if (error || data !== true) throw new Response("MARKETMIND access required", { status: 403 });
    return next();
  });
