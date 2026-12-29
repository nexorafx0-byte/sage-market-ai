import { REFERENCE_INSTRUMENTS, type ReferenceCandle } from "./reference-charts";

export const LIVE_FRAMES = ["1m","5m","15m","30m","1h","4h","1d"] as const;
export type LiveFrame = typeof LIVE_FRAMES[number];
export const LIVE_SYMBOLS = [
  ...REFERENCE_INSTRUMENTS.map(({id,label})=>({id,label,group:"Forex"})),
  {id:"XAUUSD",label:"Gold / USD",group:"Metals"},
  {id:"XAGUSD",label:"Silver / USD",group:"Metals"},
  {id:"BTCUSD",label:"Bitcoin / USD",group:"Crypto CFDs"},
  {id:"ETHUSD",label:"Ethereum / USD",group:"Crypto CFDs"},
  {id:"US500",label:"S&P 500 CFD",group:"Index CFDs"},
  {id:"USTEC",label:"Nasdaq 100 CFD",group:"Index CFDs"},
  {id:"US30",label:"Dow Jones CFD",group:"Index CFDs"},
  {id:"DE30",label:"DAX CFD",group:"Index CFDs"},
  {id:"AUS200",label:"ASX 200 CFD",group:"Index CFDs"},
];
export type LiveTick = {symbol:string;mid:number;bid:number;ask:number;timestamp:string;source:string;marketState:string;stale:boolean};
export type LiveBar = {time:string;open:number;high:number;low:number;close:number;isOpen:boolean};
export type LiveSnapshot = {tick:LiveTick|null;bars:LiveBar[];receivedAt:string;quoteError:boolean;historyError:boolean};
export const LIVE_FRAME_MS:Record<LiveFrame,number>={"1m":60e3,"5m":300e3,"15m":900e3,"30m":1800e3,"1h":3600e3,"4h":14400e3,"1d":86400e3};
const isPrice=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>0;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object";
const time=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;

export function parseLiveTick(raw:unknown,symbol:string):LiveTick|null{
  if(!record(raw)||raw.symbol!==symbol||!isPrice(raw.mid)||!isPrice(raw.bid)||!isPrice(raw.ask)||raw.bid>raw.ask||raw.mid<raw.bid||raw.mid>raw.ask)return null;
  const timestamp=time(raw.timestamp);
  if(!timestamp)return null;
  return {symbol,mid:raw.mid,bid:raw.bid,ask:raw.ask,timestamp,source:typeof raw.source==="string"?raw.source.slice(0,100):"Biquote",marketState:typeof raw.marketState==="string"?raw.marketState:"unknown",stale:raw.stale!==false};
}
export function parseLiveBars(raw:unknown,symbol:string,interval:LiveFrame):LiveBar[]{
  if(!record(raw)||raw.symbol!==symbol||raw.interval!==interval||!Array.isArray(raw.bars))return [];
  const bars=new Map<string,LiveBar>();
  for(const bar of raw.bars.slice(0,1000)){
    if(!record(bar))continue;
    const timestamp=time(bar.openTime),{open,high,low,close}=bar;
    if(!timestamp||![open,high,low,close].every(isPrice))continue;
    if(!isPrice(open)||!isPrice(high)||!isPrice(low)||!isPrice(close)||low>Math.min(open,close)||high<Math.max(open,close)||low>high)continue;
    bars.set(timestamp,{time:timestamp,open,high,low,close,isOpen:bar.isOpen===true});
  }
  return [...bars.values()].sort((a,b)=>a.time.localeCompare(b.time));
}
export function quoteIsFresh(tick:LiveTick|null,now:number){
  if(!tick||tick.stale||tick.marketState!=="open")return false;
  const age=now-Date.parse(tick.timestamp);
  return age>=-5000&&age<=60_000;
}
// An observed quote may update only a source-supplied forming bar in the same interval.
// No synthetic history, no stale/closed ticks, no invention of missing bars.
export function liveChartCandles(bars:LiveBar[],tick:LiveTick|null,frame:LiveFrame,now:number):ReferenceCandle[]{
  return bars.map((bar,i)=>{
    const date=Date.parse(bar.time),t=tick?Date.parse(tick.timestamp):NaN;
    const update=i===bars.length-1&&bar.isOpen&&quoteIsFresh(tick,now)&&t>=date&&t<date+LIVE_FRAME_MS[frame];
    const close=update&&tick?tick.mid:bar.close;
    const high=Math.max(bar.high,close),low=Math.min(bar.low,close);
    return {date:bar.time,firstObservation:bar.time,lastObservation:bar.time,open:bar.open,high,low,close,wick:[low,high]};
  });
}


// Retain previously observed completed bars within the current authenticated browser cache.
// A previously forming bar that was never received as closed is not manufactured.
export function mergeLiveBars(previous:readonly LiveBar[], incoming:readonly LiveBar[]):LiveBar[]{
  const byTime=new Map(previous.filter(b=>!b.isOpen).map(b=>[b.time,b]));
  for(const bar of incoming)byTime.set(bar.time,bar);
  return [...byTime.values()].sort((a,b)=>a.time.localeCompare(b.time)).slice(-2000);
}


// User-provided historical files are displayed separately from the live broker feed.
export function parseHistoricalCsv(text:string,symbol:string,frame:LiveFrame,now=Date.now()):LiveBar[]{
  if(new TextEncoder().encode(text).length>5_000_000)throw new Error("Historical CSV exceeds 5 MB.");
  if(!LIVE_SYMBOLS.some(s=>s.id===symbol)||!LIVE_FRAMES.includes(frame))throw new Error("Select a supported symbol and timeframe.");
  const lines=text.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
  const fields=(lines[0]??"").split(",").map(f=>f.trim().toLowerCase().replace(/^"|"$/g,""));
  const timeField=fields.includes("time")?"time":fields.includes("opentime")?"opentime":"timestamp";
  if(![timeField,"open","high","low","close"].every(f=>fields.includes(f))||new Set(fields).size!==fields.length)throw new Error("CSV needs time,open,high,low,close (UTC ISO timestamps or Unix seconds/milliseconds).");
  const frameAliases:Record<LiveFrame,string>={"1m":"M1","5m":"M5","15m":"M15","30m":"M30","1h":"H1","4h":"H4","1d":"D1"};
  const bars:LiveBar[]=[];
  for(const [index,line] of lines.slice(1).entries()){
    if(!line.trim())continue;
    const cells=line.split(",").map(x=>x.trim().replace(/^"|"$/g,""));
    const read=(name:string)=>cells[fields.indexOf(name)]??"";
    const raw=read(timeField);
    const stamp=/^\d{10}$/.test(raw)?Number(raw)*1000:/^\d{13}$/.test(raw)?Number(raw):/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(raw)?Date.parse(raw):NaN;
    const [open,high,low,close]=["open","high","low","close"].map(k=>read(k)?Number(read(k)):NaN);
    const csvSymbol=read("instrument")||read("symbol"),csvFrame=read("timeframe")||read("interval");
    if(!Number.isFinite(stamp)||stamp<=0||![open,high,low,close].every(isPrice)||low>Math.min(open,close)||high<Math.max(open,close)||
      (csvSymbol&&csvSymbol.replace("/","").toUpperCase()!==symbol)||(csvFrame&&csvFrame.toUpperCase()!==frameAliases[frame]&&csvFrame.toLowerCase()!==frame)){
      throw new Error(`Invalid or mismatched CSV row ${index+2}. Check instrument, timeframe, UTC timestamp and OHLC.`);
    }
    if(stamp+LIVE_FRAME_MS[frame]>now)continue;
    bars.push({time:new Date(stamp).toISOString(),open,high,low,close,isOpen:false});
  }
  bars.sort((a,b)=>a.time.localeCompare(b.time));
  if(!bars.length)throw new Error("No completed historical candles in the file.");
  if(bars.some((b,i)=>i>0&&Date.parse(b.time)-Date.parse(bars[i-1].time)<LIVE_FRAME_MS[frame]))throw new Error("Duplicate or overlapping candles: check the selected timeframe.");
  if(bars.length>20_000)throw new Error("Historical CSV may contain at most 20,000 completed candles.");
  return bars;
}
