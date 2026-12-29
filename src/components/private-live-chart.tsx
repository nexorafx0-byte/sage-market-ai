import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Radio, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, Panel } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { InteractiveLiveChart } from "@/components/interactive-live-chart";
import { privateLiveRequest } from "@/lib/private-live-charts.functions";
import { LIVE_FRAMES,LIVE_SYMBOLS,liveChartCandles,mergeLiveBars,parseHistoricalCsv,quoteIsFresh,type LiveBar,type LiveFrame } from "@/lib/private-live-charts";

const fmt=(n:number)=>n.toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:8});
export function PrivateLiveChart({fallback}: {fallback:ReactNode}){
  const [authReady,setAuthReady]=useState(false);
  const [session,setSession]=useState<{token:string;userId:string}|null>(null);
  const token=session?.token;
  const userId=session?.userId;
  const [symbol,setSymbol]=useState("EURUSD");
  const [frame,setFrame]=useState<LiveFrame>("1h");
  const [running,setRunning]=useState(true);
  const [archive,setArchive]=useState<{symbol:string;frame:LiveFrame;name:string;bars:LiveBar[]}|null>(null);
  const [archiveMode,setArchiveMode]=useState(false);
  const [archiveAllowed,setArchiveAllowed]=useState(false);
  const [archiveError,setArchiveError]=useState("");
  const archiveSelected=archiveMode&&archive?.symbol===symbol&&archive?.frame===frame;
  async function importArchive(file:File|undefined){
    if(!file||!archiveAllowed)return;
    setArchiveError("");
    try{
      if(file.size>5_000_000)throw new Error("CSV exceeds 5 MB.");
      const bars=parseHistoricalCsv(await file.text(),symbol,frame);
      setArchive({symbol,frame,name:file.name,bars});setArchiveMode(true);
    }catch(error){setArchiveError(error instanceof Error?error.message:"Unable to parse CSV.");}
  }
  const [now,setNow]=useState(Date.now);
  const request=useServerFn(privateLiveRequest);
  const queryClient=useQueryClient();
  useEffect(()=>{
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_,current)=>{setSession(current?{token:current.access_token,userId:current.user.id}:null);setAuthReady(true);if(!current){setArchive(null);setArchiveMode(false);setArchiveAllowed(false);}});
    return ()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(t);},[]);
  const access=useQuery({queryKey:["private-live-access",userId],enabled:!!token,queryFn:async()=>{
    const result=await request({data:{action:"access",token:token!}});
    return result.action==="access"&&result.allowed;
  },retry:false,staleTime:60_000});
  const enabled=!!token&&access.data===true&&running&&!archiveSelected;
  const quote=useQuery({queryKey:["private-live-quote",userId,symbol],enabled,queryFn:async()=>{
    const result=await request({data:{action:"quote",token:token!,symbol,frame}});
    if(result.action!=="quote")throw new Error("Quote unavailable");
    return result.tick;
  },refetchInterval:5000,refetchIntervalInBackground:false,retry:false,staleTime:4000});
  const history=useQuery({queryKey:["private-live-history",userId,symbol,frame],enabled,queryFn:async()=>{
    const result=await request({data:{action:"history",token:token!,symbol,frame}});
    if(result.action!=="history")throw new Error("Candles unavailable");
    return mergeLiveBars(queryClient.getQueryData<LiveBar[]>(["private-live-history",userId,symbol,frame])??[],result.bars);
  },refetchInterval:15000,refetchIntervalInBackground:false,retry:false,staleTime:10000,gcTime:60*60_000});
  const tick=quote.data??null;
  const fresh=running&&!quote.isError&&quoteIsFresh(tick,now);
  const candles=useMemo(()=>archiveSelected&&archive?liveChartCandles(archive.bars,null,frame,Date.now()):liveChartCandles(history.data??[],fresh?tick:null,frame,Date.now()),[archiveSelected,archive,history.data,fresh,tick,frame]);
  if(!authReady||(token&&access.isPending))return <p className="p-6 text-sm text-muted-foreground">Checking chart access…</p>;
  if(!token||access.data!==true||access.isError)return <>{fallback}</>;
  const state=!running?"Paused":quote.isError?"Feed unavailable":tick?.marketState==="closed"?"Market closed":fresh?"Live quote · 5s refresh":tick?"Delayed / stale":"Waiting for quote";
  return (
    <>
    <PageHeader title="Charts" subtitle="Private live market workspace" />
    <div className="min-w-0 p-3 sm:p-6">
    <Panel title="Private live chart" hint="Owner only · experimental feed">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Live instrument" value={symbol} onChange={e=>{setSymbol(e.target.value);setArchiveMode(false);setArchiveAllowed(false);setArchiveError("");setRunning(true);}} className="h-9 max-w-full rounded-md border bg-card px-2 text-sm">
            {[...new Set(LIVE_SYMBOLS.map(s=>s.group))].map(group=><optgroup key={group} label={group}>{LIVE_SYMBOLS.filter(s=>s.group===group).map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</optgroup>)}
          </select>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Live candle timeframe">
            {LIVE_FRAMES.map(f=><Button key={f} type="button" size="sm" variant={frame===f?"secondary":"ghost"} aria-pressed={frame===f} onClick={()=>{setFrame(f);setArchiveMode(false);setArchiveAllowed(false);setArchiveError("");setRunning(true);}}>{f.toUpperCase()}</Button>)}
          </div>
          <Button type="button" size="sm" variant="outline" className="sm:ml-auto" onClick={()=>setRunning(v=>!v)} disabled={archiveSelected}>{running?"Pause":"Resume"}</Button>
        </div>
        <section className="space-y-2 rounded-lg border p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant={!archiveSelected?"secondary":"outline"} onClick={()=>setArchiveMode(false)}>Live + provider history</Button>
            <Button type="button" size="sm" variant={archiveSelected?"secondary":"outline"} disabled={!(archive&&archive.symbol===symbol&&archive.frame===frame)} onClick={()=>setArchiveMode(true)}>CSV historical archive</Button>
            <span className="text-muted-foreground">Biquote returns a limited rolling history. Date range controls show actual available candles.</span>
          </div>
          <details>
            <summary className="cursor-pointer font-medium">Import more historical candles (optional)</summary>
            <div className="mt-2 space-y-2 text-muted-foreground">
              <p>Download permitted OHLC data from <a className="underline" href="https://www.dukascopy.com/swiss/english/marketwatch/historical/" target="_blank" rel="noreferrer">Dukascopy</a> or your broker, then select the matching {symbol} / {frame.toUpperCase()} chart. Format: <code>time,open,high,low,close</code>, explicit UTC ISO timestamp or Unix time. Up to 20,000 completed candles. Archive data is read locally and never combined with live quotes.</p>
              <label className="flex items-start gap-2"><input type="checkbox" checked={archiveAllowed} onChange={e=>setArchiveAllowed(e.target.checked)}/>I have permission to use this file and confirm the symbol/timeframe.</label>
              <input aria-label="Import historical OHLC CSV" type="file" accept=".csv,text/csv" disabled={!archiveAllowed} onChange={e=>{void importArchive(e.target.files?.[0]);e.target.value="";}}/>
              {archive&&<p>{archive.name} · {archive.symbol} {archive.frame.toUpperCase()} · {archive.bars.length} candles</p>}
              {archiveError&&<p role="alert" className="text-destructive">{archiveError}</p>}
            </div>
          </details>
        </section>
        {archiveSelected&&<p className="text-sm font-medium">Historical archive · {archive?.name} · live quotes paused</p>}
        {!archiveSelected&&<div className="flex flex-wrap items-baseline gap-3">
          {tick&&<strong className="font-mono text-3xl tabular-nums">{fmt(tick.mid)}</strong>}
          <span className={`inline-flex items-center gap-1 text-xs font-medium ${fresh?"text-primary":"text-muted-foreground"}`}><Radio className="size-4"/>{state}</span>
          {tick&&<span className="text-xs text-muted-foreground">{new Date(tick.timestamp).toLocaleString("en-GB",{timeZone:"UTC"})} UTC</span>}
        </div>}
        {!archiveSelected&&tick&&<div className="flex flex-wrap gap-4 text-xs text-muted-foreground"><span>Bid <strong className="text-foreground tabular-nums">{fmt(tick.bid)}</strong></span><span>Ask <strong className="text-foreground tabular-nums">{fmt(tick.ask)}</strong></span><span>Spread <strong className="text-foreground tabular-nums">{fmt(tick.ask-tick.bid)}</strong></span></div>}
        <InteractiveLiveChart key={`${symbol}-${frame}-${archiveSelected?"archive":"live"}`} candles={candles} symbol={symbol} frame={frame} />
        {!archiveSelected&&!candles.length&&<div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><p>{history.isFetching?"Loading market candles…":history.isError?"Candle feed unavailable; no synthetic history is shown.":"No candle data yet."}</p>{running&&<Button size="sm" variant="outline" onClick={()=>{void quote.refetch();void history.refetch();}}><RefreshCw className="size-4"/> Retry</Button>}</div>}
        {!archiveSelected&&history.isError&&candles.length>0&&<p className="text-xs text-muted-foreground">History refresh failed · showing last received provider candles.</p>}
        {archiveSelected?<p className="text-xs text-muted-foreground">Source: locally imported CSV. Prices are not independently verified; live quotes are paused. No data uploaded. Private test only.</p>:<p className="text-xs text-muted-foreground">Source: <a className="underline" href="https://biquote.io/docs/" target="_blank" rel="noreferrer">Biquote</a>{tick?` · quote feed: ${tick.source}`:""}. Broker indicative midpoint quotes / CFDs, not official exchange or executable prices. Historical candles may include provider backfills from other data sources. Quotes refresh every 5 seconds and OHLC every 15 seconds while this page is active. The open candle updates only from a fresh quote in the same interval. EMA lines require 100/200 real bars; additional received closed candles are kept in the current browser session cache. No orders; private test only.</p>}
      </div>
    </Panel>
    </div>
    </>
  );
}


