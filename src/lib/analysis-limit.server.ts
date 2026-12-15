import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hasProPineAccess } from "./pine-access";

export async function checkAnalysisLimit(token: string, open: boolean) {
  const db = supabaseAdmin as unknown as SupabaseClient;
  const {
    data: { user },
    error,
  } = await db.auth.getUser(token);
  if (error || !user) throw Error("Session expired");
  if (hasProPineAccess(user.app_metadata.plan)) return { allowed: true, remaining: null };
  const period = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Bratislava" }).format(
    new Date(),
  );
  // Separate daily slots from the monthly Pine actions. The primary key on
  // (owner, period, action) also serializes simultaneous opens across devices.
  const slots = ["AnalysisOpen1", "AnalysisOpen2", "AnalysisOpen3"];
  const { data, error: readError } = await db
    .from("pine_usage")
    .select("action")
    .eq("owner", user.id)
    .eq("period", period)
    .in("action", slots);
  if (readError || !data) throw Error("Usage unavailable");
  const available = slots.filter((action) => !data.some((row) => row.action === action));
  if (!open) return { allowed: available.length > 0, remaining: available.length };
  for (const [index, action] of available.entries()) {
    const { error } = await db
      .from("pine_usage")
      .insert({ owner: user.id, period, action, used: 1 });
    if (!error) return { allowed: true, remaining: available.length - index - 1 };
    if (error.code !== "23505") throw Error("Usage unavailable");
  }
  return { allowed: false, remaining: 0 };
}
