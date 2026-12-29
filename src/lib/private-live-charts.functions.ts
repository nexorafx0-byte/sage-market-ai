import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { LIVE_SYMBOLS, LIVE_FRAMES } from "./private-live-charts";

const request = z.discriminatedUnion("action",[
  z.object({action:z.literal("access"),token:z.string().min(1).max(8192)}),
  z.object({action:z.literal("quote"),token:z.string().min(1).max(8192),symbol:z.string().refine(v=>LIVE_SYMBOLS.some(s=>s.id===v)),frame:z.enum(LIVE_FRAMES)}),
  z.object({action:z.literal("history"),token:z.string().min(1).max(8192),symbol:z.string().refine(v=>LIVE_SYMBOLS.some(s=>s.id===v)),frame:z.enum(LIVE_FRAMES)}),
]);
export const privateLiveRequest=createServerFn({method:"POST"})
  .inputValidator((data:unknown)=>request.parse(data))
  .handler(async({data})=>{
    const {hasPrivateLiveAccess,loadPrivateQuote,loadPrivateHistory}=await import("./private-live-charts.server");
    // Authorization is enforced on every request server-side, including both data endpoints.
    const allowed=await hasPrivateLiveAccess(data.token);
    if(data.action==="access")return {action:data.action,allowed} as const;
    if(!allowed)throw new Error("Private chart access denied.");
    if(data.action==="quote")return {action:data.action,tick:await loadPrivateQuote(data.symbol)} as const;
    return {action:data.action,bars:await loadPrivateHistory(data.symbol,data.frame)} as const;
  });
