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
const duration:Record<LiveFrame,number>={"1m":60e3,"5m":300e3,"15m":900e3,"30m":1800e3,"1h":3600e3,"4h":14400e3,"1d":86400e3};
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
    const update=i===bars.length-1&&bar.isOpen&&quoteIsFresh(tick,now)&&t>=date&&t<date+duration[frame];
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
