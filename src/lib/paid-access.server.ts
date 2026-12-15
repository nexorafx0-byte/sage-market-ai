import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hasProPineAccess } from "./pine-access";

export async function hasPaidAccess(token?: string) {
  if (!token) return false;
  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(token);
  return !error && !!user && hasProPineAccess(user.app_metadata.plan);
}
