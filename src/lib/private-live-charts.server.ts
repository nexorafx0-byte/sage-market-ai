import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { parseLiveBars, parseLiveTick, type LiveFrame } from "./private-live-charts";

// The owner confirmed this account; the same address is already public on the app's support page.
// Never trust a client-supplied email or mutable user metadata.
export async function hasPrivateLiveAccess(token:string){
  const {data:{user},error}=await supabaseAdmin.auth.getUser(token);
  const owner=(process.env["MARKETMIND_LIVE_OWNER_EMAIL"]??"nexorafx0@gmail.com").trim().toLowerCase();
  return !error&&!!user?.email_confirmed_at&&user.email?.toLowerCase()===owner;
}
async function get(path:string){
  // Only symbol/timeframe reach the provider, never auth credentials or account metadata.
  const response=await fetch(`https://biquote.io/api/${path}`,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(8000),redirect:"error",cache:"no-store"});
  if(!response.ok)throw new Error(`Quote provider unavailable (HTTP ${response.status}).`);
  return response.json();
}
export async function loadPrivateQuote(symbol:string){
  const raw=await get(encodeURIComponent(symbol)+"?allowStale=true");
  const tick=parseLiveTick(raw,symbol);
  if(!tick)throw new Error("No valid quote for this instrument.");
  return tick;
}
export async function loadPrivateHistory(symbol:string,frame:LiveFrame){
  const raw=await get(encodeURIComponent(symbol)+"/ohlc?"+new URLSearchParams({interval:frame,limit:"1000"}));
  const bars=parseLiveBars(raw,symbol,frame);
  if(!bars.length)throw new Error("No valid candles for this instrument/timeframe.");
  return bars;
}

