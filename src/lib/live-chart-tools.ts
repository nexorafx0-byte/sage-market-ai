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
