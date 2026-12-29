import { useEffect, useMemo, useRef, useState } from "react";
import { CandlestickSeries, ColorType, CrosshairMode, LineSeries, createChart, type IChartApi, type ISeriesApi, type LogicalRange, type MouseEventParams, type Time, type UTCTimestamp } from "lightweight-charts";
import { MousePointer2, TrendingUp, RectangleHorizontal, Undo2, Trash2, ZoomIn, ZoomOut, Maximize2, ListFilter } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReferenceCandle } from "@/lib/reference-charts";
import { emaSeries, fibonacciLevels, HISTORY_RANGES, historyRange, findHistoryDate, type ChartDrawing, type ChartPoint, type DrawingMode } from "@/lib/live-chart-tools";

// TradingView Lightweight Charts™ — Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/
const GREEN="#2bd68c", RED="#ef6b73", FIB="#a99aff", BLUE="#64b5f6", GOLD="#fbbf24";
type Candle={time:UTCTimestamp;open:number;high:number;low:number;close:number};
const tools=[
  {id:"pan",label:"Move",icon:MousePointer2},
  {id:"trendline",label:"Trendline",icon:TrendingUp},
  {id:"fibonacci",label:"Fibonacci",icon:ListFilter},
  {id:"zone",label:"Zone box",icon:RectangleHorizontal},
] as const;
type Props={candles:ReferenceCandle[];symbol:string;frame:string};
export function InteractiveLiveChart({candles,symbol,frame}:Props){
  const host=useRef<HTMLDivElement>(null),overlay=useRef<HTMLCanvasElement>(null);
  const api=useRef<IChartApi|null>(null);
  const series=useRef<ISeriesApi<"Candlestick">|null>(null);
  const e100=useRef<ISeriesApi<"Line">|null>(null),e200=useRef<ISeriesApi<"Line">|null>(null);
  const old=useRef<Candle[]>([]);
  const modeRef=useRef<DrawingMode>("pan");
  const anchor=useRef<ChartPoint|null>(null),preview=useRef<ChartPoint|null>(null);
  const drawings=useRef<ChartDrawing[]>([]);
  const [mode,setMode]=useState<DrawingMode>("pan"),[count,setCount]=useState(0),[placing,setPlacing]=useState(false);
  const [date,setDate]=useState(""),[navigationNote,setNavigationNote]=useState("");
  const [show100,setShow100]=useState(true),[show200,setShow200]=useState(true);
  const data=useMemo<Candle[]>(()=>candles.map(c=>({time:Math.floor(Date.parse(c.date)/1000) as UTCTimestamp,open:c.open,high:c.high,low:c.low,close:c.close})),[candles]);
  const ema100=useMemo(()=>emaSeries(data,100).map(p=>({...p,time:p.time as UTCTimestamp})),[data]);
  const ema200=useMemo(()=>emaSeries(data,200).map(p=>({...p,time:p.time as UTCTimestamp})),[data]);

  const choose=(tool:DrawingMode)=>{
    modeRef.current=tool;setMode(tool);anchor.current=null;preview.current=null;setPlacing(false);
  };
  const cancel=()=>choose("pan");
  const undo=()=>{if(!anchor.current){drawings.current.pop();setCount(drawings.current.length);}anchor.current=null;preview.current=null;setPlacing(false);};
  const clear=()=>{drawings.current=[];setCount(0);cancel();};
  const zoom=(factor:number)=>{
    const scale=api.current?.timeScale(),range=scale?.getVisibleLogicalRange();
    if(!scale||!range)return;
    const center=(range.from+range.to)/2,half=Math.max(2,Math.min(800,(range.to-range.from)*factor/2));
    scale.setVisibleLogicalRange({from:center-half,to:center+half} as LogicalRange);
  };

  function showRange(days:number){
    const scale=api.current?.timeScale(),range=historyRange(data.map(c=>Number(c.time)),days);
    if(!scale||!range)return;
    scale.setVisibleRange({from:range.from as UTCTimestamp,to:range.to as UTCTimestamp});
    setNavigationNote(range.limited?"Only the available provider/archive history is shown for this range.":"");
  }
  function jumpToDate(){
    const scale=api.current?.timeScale(),i=findHistoryDate(data.map(c=>Number(c.time)),date);
    if(!scale||i<0){setNavigationNote("That date is outside the available history.");return;}
    const half=30;
    scale.setVisibleLogicalRange({from:Math.max(0,i-half),to:Math.min(data.length-1,i+half)} as LogicalRange);
    setNavigationNote("Showing the nearest actual trading candle to the selected date.");
  }
  useEffect(()=>{
    const root=host.current,canvas=overlay.current;
    if(!root||!canvas)return;
    const chart=createChart(root,{
      autoSize:true,layout:{background:{type:ColorType.Solid,color:"#11161c"},textColor:"#a5b0bf",attributionLogo:true},
      grid:{vertLines:{color:"#202832"},horzLines:{color:"#202832"}},
      crosshair:{mode:CrosshairMode.Normal},
      rightPriceScale:{borderColor:"#303a47",scaleMargins:{top:0.1,bottom:0.1}},
      timeScale:{borderColor:"#303a47",timeVisible:true,secondsVisible:false,rightOffset:5,barSpacing:7},
      handleScroll:true,handleScale:true,
    });
    const precision=/JPY$/.test(symbol)?3:/^[A-Z]{6}$/.test(symbol)&&! /^(XAU|XAG|BTC|ETH)/.test(symbol)?5:3;
    const main=chart.addSeries(CandlestickSeries,{upColor:GREEN,downColor:RED,borderVisible:false,wickUpColor:GREEN,wickDownColor:RED,priceFormat:{type:"price",precision,minMove:10**-precision}});
    const line100=chart.addSeries(LineSeries,{color:BLUE,lineWidth:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});
    const line200=chart.addSeries(LineSeries,{color:GOLD,lineWidth:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});
    api.current=chart;series.current=main;e100.current=line100;e200.current=line200;
    function snap(event:MouseEventParams<Time>):ChartPoint|null{
      if(typeof event.time!=="number"||!event.point)return null;
      const price=main.coordinateToPrice(event.point.y);
      return price!==null&&Number.isFinite(price)&&price>0?{time:event.time,price}:null;
    }
    const click=(event:MouseEventParams<Time>)=>{
      const tool=modeRef.current;
      if(tool==="pan")return;
      const p=snap(event);
      if(!p)return;
      if(!anchor.current){anchor.current=p;preview.current=p;setPlacing(true);return;}
      if(p.time===anchor.current.time&&p.price===anchor.current.price)return;
      drawings.current.push({mode:tool,a:anchor.current,b:p});
      setCount(drawings.current.length);anchor.current=null;preview.current=null;setPlacing(false);
      modeRef.current="pan";setMode("pan");
    };
    const move=(event:MouseEventParams<Time>)=>{if(anchor.current)preview.current=snap(event);};
    chart.subscribeClick(click);chart.subscribeCrosshairMove(move);
    const ctx=canvas.getContext("2d");
    let animation=0,lastPaint=0;
    function paint(stamp:number){
      animation=requestAnimationFrame(paint);
      if(!ctx||stamp-lastPaint<35)return;lastPaint=stamp;
      const context=ctx;
      const w=root!.clientWidth,h=root!.clientHeight,dpr=Math.min(window.devicePixelRatio||1,2);
      if(canvas!.width!==Math.round(w*dpr)||canvas!.height!==Math.round(h*dpr)){
        canvas!.width=Math.round(w*dpr);canvas!.height=Math.round(h*dpr);
      }
      context.setTransform(dpr,0,0,dpr,0,0);context.clearRect(0,0,w,h);
      const chartW=chart.timeScale().width(),chartH=h-chart.timeScale().height();
      context.save();context.beginPath();context.rect(0,0,chartW,chartH);context.clip();
      const items=drawings.current.slice();
      if(anchor.current&&preview.current&&modeRef.current!=="pan")items.push({mode:modeRef.current,a:anchor.current,b:preview.current});
      const line=(x1:number,y1:number,x2:number,y2:number,color:string)=>{context.strokeStyle=color;context.lineWidth=1.6;context.beginPath();context.moveTo(x1,y1);context.lineTo(x2,y2);context.stroke();};
      const dot=(x:number,y:number,color:string)=>{context.fillStyle=color;context.beginPath();context.arc(x,y,3,0,Math.PI*2);context.fill();};
      for(const drawing of items){
        const x1=chart.timeScale().timeToCoordinate(drawing.a.time as UTCTimestamp),x2=chart.timeScale().timeToCoordinate(drawing.b.time as UTCTimestamp);
        const y1=main.priceToCoordinate(drawing.a.price),y2=main.priceToCoordinate(drawing.b.price);
        if(x1===null||x2===null||y1===null||y2===null)continue;
        if(drawing.mode==="trendline"){line(x1,y1,x2,y2,BLUE);dot(x1,y1,BLUE);dot(x2,y2,BLUE);}
        else if(drawing.mode==="zone"){
          const x=Math.min(x1,x2),y=Math.min(y1,y2),ww=Math.abs(x2-x1),hh=Math.abs(y2-y1);
          context.fillStyle="rgba(43,214,140,0.13)";context.fillRect(x,y,ww,hh);context.strokeStyle=GREEN;context.lineWidth=1.5;context.strokeRect(x,y,ww,hh);
          dot(x1,y1,GREEN);dot(x2,y2,GREEN);
        }else{
          const x=Math.min(x1,x2),end=Math.max(x1,x2);
          context.font="11px system-ui";context.textBaseline="bottom";
          for(const level of fibonacciLevels(drawing.a.price,drawing.b.price)){
            const y=main.priceToCoordinate(level.price);
            if(y===null)continue;
            const c=level.ratio===0.618?GOLD:FIB;
            line(x,y,end,y,c);
            context.fillStyle=c;context.fillText(`${(level.ratio*100).toFixed(1)}%  ${Number(level.price.toPrecision(8))}`,Math.max(4,x+4),y-2);
          }
          dot(x1,y1,FIB);dot(x2,y2,FIB);
        }
      }
      context.restore();
    }
    animation=requestAnimationFrame(paint);
    return ()=>{
      cancelAnimationFrame(animation);chart.unsubscribeClick(click);chart.unsubscribeCrosshairMove(move);
      chart.remove();api.current=null;series.current=null;e100.current=null;e200.current=null;old.current=[];
    };
  },[]);
  useEffect(()=>{
    const main=series.current,chart=api.current;
    if(!main||!chart)return;
    const previous=old.current;
    if(!data.length){main.setData([]);old.current=[];return;}
    // Updating one forming candle does not reset zoom/scroll. Rebuild only when history changes.
    const samePrefix=previous.length>0&&data.length>=previous.length&&data.length<=previous.length+1&&previous.slice(0,-1).every((p,i)=>{
      const n=data[i];return n&&p.time===n.time&&p.open===n.open&&p.high===n.high&&p.low===n.low&&p.close===n.close;
    });
    if(samePrefix&&data[previous.length-1]?.time===previous.at(-1)?.time){
      for(const bar of data.slice(previous.length-1))main.update(bar);
    }else{
      const range=chart.timeScale().getVisibleRange();
      main.setData(data);
      if(!previous.length)chart.timeScale().fitContent();
      else if(range&&typeof range.from==="number"&&typeof range.to==="number"&&range.to>=data[0].time&&range.from<=data[data.length-1].time)chart.timeScale().setVisibleRange(range);
    }
    old.current=data;
  },[data]);
  useEffect(()=>{e100.current?.setData(ema100);e100.current?.applyOptions({visible:show100});},[ema100,show100]);
  useEffect(()=>{e200.current?.setData(ema200);e200.current?.applyOptions({visible:show200});},[ema200,show200]);

  return <section className="overflow-hidden rounded-xl border border-border bg-[#11161c]" onKeyDown={e=>{if(e.key==="Escape")cancel();}} aria-label="Interactive price chart">
    <div className="flex flex-wrap items-center gap-1 border-b border-[#303a47] p-2 text-slate-200">
      {tools.map(({id,label,icon:Icon})=><Button type="button" key={id} size="sm" variant={mode===id?"secondary":"ghost"} aria-pressed={mode===id} onClick={()=>choose(id)} className="gap-1.5"><Icon className="size-4"/>{label}</Button>)}
      <div className="ml-auto flex flex-wrap gap-1">
        <Button type="button" size="icon" variant="ghost" title="Undo drawing" aria-label="Undo drawing" disabled={!count&&!placing} onClick={undo}><Undo2 className="size-4"/></Button>
        <Button type="button" size="icon" variant="ghost" title="Clear drawings" aria-label="Clear drawings" disabled={!count&&!placing} onClick={clear}><Trash2 className="size-4"/></Button>
        <Button type="button" size="icon" variant="ghost" aria-label="Zoom in" onClick={()=>zoom(0.65)}><ZoomIn className="size-4"/></Button>
        <Button type="button" size="icon" variant="ghost" aria-label="Zoom out" onClick={()=>zoom(1.5)}><ZoomOut className="size-4"/></Button>
        <Button type="button" size="icon" variant="ghost" aria-label="Fit chart" onClick={()=>api.current?.timeScale().fitContent()}><Maximize2 className="size-4"/></Button>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs text-slate-300">
      <strong className="text-sm text-white">{symbol} · {frame.toUpperCase()}</strong>
      <button type="button" className="rounded border border-[#303a47] px-2 py-1" aria-pressed={show100} onClick={()=>setShow100(v=>!v)}><span style={{color:BLUE}}>EMA 100</span> {show100?(ema100.length?ema100.at(-1)!.value.toPrecision(7):`(${data.length}/100 bars)`):"Off"}</button>
      <button type="button" className="rounded border border-[#303a47] px-2 py-1" aria-pressed={show200} onClick={()=>setShow200(v=>!v)}><span style={{color:GOLD}}>EMA 200</span> {show200?(ema200.length?ema200.at(-1)!.value.toPrecision(7):`(${data.length}/200 bars)`):"Off"}</button>
      <span className="ml-auto">{mode==="pan"?"Drag to move · scroll/pinch to zoom":placing?"Select second point":"Select first point"}</span>
    </div>
    <div className="flex flex-wrap items-center gap-2 border-t border-[#303a47] px-3 py-2 text-xs text-slate-300">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Historical range">
        {HISTORY_RANGES.map(r=><Button key={r.label} type="button" size="sm" variant="ghost" disabled={data.length<2} onClick={()=>showRange(r.days)}>{r.label}</Button>)}
      </div>
      <label className="flex flex-wrap items-center gap-1">Go to date <input type="date" aria-label="Jump to historical date" value={date} min={candles[0]?.date.slice(0,10)} max={candles.at(-1)?.date.slice(0,10)} onChange={e=>setDate(e.target.value)} className="rounded border border-[#303a47] bg-[#11161c] px-2 py-1 text-slate-200"/></label>
      <Button type="button" size="sm" variant="outline" disabled={!date||data.length<2} onClick={jumpToDate}>Go</Button>
      <Button type="button" size="sm" variant="ghost" disabled={!data.length} onClick={()=>{api.current?.timeScale().scrollToRealTime();setNavigationNote("");}}>Latest</Button>
      <span className="ml-auto">{data.length? `${data.length} candles · ${candles[0].date.slice(0,10)} → ${candles.at(-1)!.date.slice(0,10)} UTC`:"No historical candles received"}</span>
      {navigationNote&&<p role="status" className="w-full text-slate-400">{navigationNote}</p>}
    </div>
    <div className="relative h-[clamp(23rem,65vh,48rem)] min-w-0">
      <div ref={host} className="absolute inset-0"/>
      <canvas ref={overlay} className="pointer-events-none absolute inset-0 z-10 h-full w-full" aria-hidden="true"/>
      {!data.length&&<div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center text-sm text-slate-400">Waiting for provider candles</div>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#303a47] px-3 py-2 text-[11px] text-slate-400"><span>Choose two points to draw. Drawings stay on this chart while open.</span><a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">Chart engine: TradingView Lightweight Charts™ · © 2025 TradingView, Inc.</a></div>
  </section>;
}

