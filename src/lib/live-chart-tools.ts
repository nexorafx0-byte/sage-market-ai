export type ChartPoint = {time:number;price:number};
export type DrawingMode = "pan" | "trendline" | "fibonacci" | "zone";
export type ChartDrawing = {mode:Exclude<DrawingMode,"pan">;a:ChartPoint;b:ChartPoint};
export const FIB_RATIOS=[0,0.236,0.382,0.5,0.618,0.786,1] as const;
export function fibonacciLevels(a:number,b:number){
  return FIB_RATIOS.map(ratio=>({ratio,price:b+(a-b)*ratio}));
}

// EMA starts with an SMA seed after the full requested history, never from fake data.
export function emaSeries(bars:readonly {time:number;close:number}[],period:number){
  if(period<1||bars.length<period)return [];
  let value=bars.slice(0,period).reduce((s,b)=>s+b.close,0)/period;
  const output=[{time:bars[period-1].time,value}];
  for(let i=period;i<bars.length;i++){
    value+=(bars[i].close-value)*2/(period+1);
    output.push({time:bars[i].time,value});
  }
  return output;
}


export const HISTORY_RANGES=[{label:"1D",days:1},{label:"1W",days:7},{label:"1M",days:30},{label:"3M",days:90},{label:"6M",days:180},{label:"1Y",days:365},{label:"ALL",days:0}] as const;
// Ranges are clamped to existing observations, and never extend prices into missing history.
export function historyRange(times:readonly number[],days:number){
  if(times.length<2)return null;
  const to=times[times.length-1],target=days>0?to-days*86400:times[0];
  const index=Math.max(0,times.findIndex(t=>t>=target));
  return {from:times[Math.min(index,times.length-2)],to,limited:days>0&&target<times[0]};
}
export function findHistoryDate(times:readonly number[],day:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!times.length)return -1;
  const stamp=Date.parse(day+"T00:00:00Z")/1000;
  if(!Number.isFinite(stamp)||new Date(stamp*1000).toISOString().slice(0,10)!==day)return -1;
  const end=stamp+86400;
  if(end<=times[0]||stamp>times[times.length-1])return -1;
  // First actual candle of the day; if market was closed use prior observed candle.
  const i=times.findIndex(t=>t>=stamp);
  return i>=0&&times[i]<end?i:Math.max(0,i<0?times.length-1:i-1);
}
