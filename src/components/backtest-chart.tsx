import { useEffect, useId, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";

import {
  fibonacciRetracement,
  formatPrice,
  getSymbolMeta,
  type BacktestSymbolId,
  type Candle,
  type Direction,
  type Drawing,
  type DrawingPoint,
  type DrawingType,
  type SimulatedTrade,
} from "@/lib/backtest-types";
import {
  BACKTEST_INDICATORS,
  backtestIndicatorLines,
  type BacktestIndicator,
} from "@/lib/backtest-indicators";
import { Button } from "@/components/ui/button";

export type ChartTool = "select" | DrawingType;
export type ChartLevels = {
  entry: number;
  stopLoss: number;
  takeProfit: number;
  direction: Direction;
};

type Props = {
  candles: Candle[];
  symbol: BacktestSymbolId;
  trades: SimulatedTrade[];
  drawings: Drawing[];
  indicators: BacktestIndicator[];
  tool: ChartTool;
  levels: ChartLevels | null;
  datasetKey: string;
  daily: boolean;
  onCreateDrawing: (drawing: Omit<Drawing, "id">) => void;
};

const token = (name: string) => {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!raw) return "rgba(0,0,0,0)";
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d");
  if (!ctx) return raw;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = raw;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgba(${r}, ${g}, ${b}, ${((a ?? 255) / 255).toFixed(3)})`;
};

export default function BacktestChart({
  candles,
  symbol,
  trades,
  drawings,
  indicators,
  tool,
  levels,
  datasetKey,
  daily,
  onCreateDrawing,
}: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const indicatorSeries = useRef(new Map<BacktestIndicator, ISeriesApi<"Line" | "Histogram">[]>());
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const createDrawingRef = useRef(onCreateDrawing);
  const clipId = useId();
  const colors = useRef({ drawing: "currentColor", cursor: "currentColor" });
  const activeDataset = useRef<string | null>(null);
  const lastBar = useRef<Candle | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [hovered, setHovered] = useState<Pick<
    Candle,
    "time" | "open" | "high" | "low" | "close"
  > | null>(null);
  const [, setOverlayVersion] = useState(0);
  const [draft, setDraft] = useState<DrawingPoint | null>(null);
  const [cursor, setCursor] = useState<DrawingPoint | null>(null);
  createDrawingRef.current = onCreateDrawing;

  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    const primary = token("--primary");
    const destructive = token("--destructive");
    colors.current = { drawing: primary, cursor: token("--muted-foreground") };
    const chart = createChart(element, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: token("--muted-foreground"),
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: token("--border") },
        horzLines: { color: token("--border") },
      },
      rightPriceScale: { borderColor: token("--border") },
      timeScale: {
        borderColor: token("--border"),
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 4,
      },
      crosshair: {
        vertLine: { color: colors.current.cursor, labelBackgroundColor: token("--popover") },
        horzLine: { color: colors.current.cursor, labelBackgroundColor: token("--popover") },
      },
      localization: { locale: "en-GB" },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: primary,
      downColor: destructive,
      wickUpColor: primary,
      wickDownColor: destructive,
      borderVisible: false,
      priceLineColor: primary,
    });
    chartRef.current = chart;
    seriesRef.current = series;
    markersRef.current = createSeriesMarkers(series, []);
    let frame = 0;
    const refreshOverlay = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setOverlayVersion((value) => value + 1);
      });
    };
    const crosshair = (
      param: Parameters<Parameters<IChartApi["subscribeCrosshairMove"]>[0]>[0],
    ) => {
      const row = param.seriesData.get(series);
      setHovered(
        row && "open" in row && typeof row.time === "number" ? { ...row, time: row.time } : null,
      );
      refreshOverlay();
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(refreshOverlay);
    chart.timeScale().subscribeSizeChange(refreshOverlay);
    chart.subscribeCrosshairMove(crosshair);
    const resize = new ResizeObserver(refreshOverlay);
    resize.observe(element);
    element.addEventListener("pointermove", refreshOverlay);
    element.addEventListener("wheel", refreshOverlay, { passive: true });
    setReady(true);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      element.removeEventListener("pointermove", refreshOverlay);
      element.removeEventListener("wheel", refreshOverlay);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(refreshOverlay);
      chart.timeScale().unsubscribeSizeChange(refreshOverlay);
      chart.unsubscribeCrosshairMove(crosshair);
      indicatorSeries.current.clear();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      markersRef.current = null;
      priceLinesRef.current = [];
      activeDataset.current = null;
      lastBar.current = undefined;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return;
    const { digits } = getSymbolMeta(symbol);
    series.applyOptions({
      priceFormat: { type: "price", precision: digits, minMove: 10 ** -digits },
    });
    chart.timeScale().applyOptions({ timeVisible: !daily });
  }, [symbol, daily]);

  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return;
    const scale = chart.timeScale();
    const previous = lastBar.current;
    const next = candles.at(-1);
    const changed = activeDataset.current !== datasetKey;
    const append = !changed && previous && next && candles.at(-2)?.time === previous.time;
    const updateRange = scale.getVisibleLogicalRange();
    const following = updateRange == null || updateRange.to >= candles.length - 2;
    if (append && next) series.update({ ...next, time: next.time as UTCTimestamp });
    else
      series.setData(candles.map((candle) => ({ ...candle, time: candle.time as UTCTimestamp })));
    if (changed) {
      setHovered(null);
      if (candles.length <= 100) scale.fitContent();
      else scale.setVisibleLogicalRange({ from: candles.length - 100, to: candles.length + 4 });
    } else if (following && next && previous && next.time > previous.time) {
      scale.scrollToRealTime();
    }
    activeDataset.current = datasetKey;
    lastBar.current = next;
    setOverlayVersion((value) => value + 1);
  }, [candles, datasetKey]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const seriesByIndicator = indicatorSeries.current;

    for (const { id, color } of BACKTEST_INDICATORS) {
      const existing = seriesByIndicator.get(id);
      if (!indicators.includes(id)) {
        existing?.forEach((series) => chart.removeSeries(series));
        seriesByIndicator.delete(id);
        continue;
      }

      if (id === "volume") {
        const volume =
          existing?.[0] ??
          chart.addSeries(HistogramSeries, {
            priceFormat: { type: "volume" },
            priceScaleId: "volume",
            lastValueVisible: false,
            priceLineVisible: false,
          });
        if (!existing) {
          volume.priceScale().applyOptions({ scaleMargins: { top: 0.83, bottom: 0 } });
          seriesByIndicator.set(id, [volume]);
        }
        volume.setData(
          candles.map(({ time, volume, open, close }) =>
            volume > 0
              ? {
                  time: time as UTCTimestamp,
                  value: volume,
                  color: close >= open ? "#22c55e80" : "#ef444480",
                }
              : { time: time as UTCTimestamp },
          ),
        );
        continue;
      }

      const lines = backtestIndicatorLines(candles, id);
      const series =
        existing ??
        lines.map((_, index) =>
          chart.addSeries(LineSeries, {
            color,
            lineWidth: index === 0 && id !== "bollinger" ? 2 : 1,
            lineStyle: index === 0 && id === "bollinger" ? LineStyle.Dashed : LineStyle.Solid,
            lastValueVisible: false,
            priceLineVisible: false,
            crosshairMarkerVisible: false,
          }),
        );
      seriesByIndicator.set(id, series);
      series.forEach((line, index) => {
        line.setData(
          lines[index].map(({ time, value }) => ({ time: time as UTCTimestamp, value })),
        );
      });
    }
    const frame = requestAnimationFrame(() => setOverlayVersion((value) => value + 1));
    return () => cancelAnimationFrame(frame);
  }, [candles, indicators]);

  useEffect(() => {
    setDraft(null);
    setCursor(null);
  }, [datasetKey, tool]);

  useEffect(() => {
    if (tool === "select") return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDraft(null);
        setCursor(null);
      }
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [tool]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    priceLinesRef.current.forEach((line) => series.removePriceLine(line));
    priceLinesRef.current = [];
    if (levels && candles.length) {
      const primary = token("--primary");
      const destructive = token("--destructive");
      const muted = token("--muted-foreground");
      const options = [
        { price: levels.entry, color: muted, title: "ENTRY", style: LineStyle.Dashed },
        { price: levels.stopLoss, color: destructive, title: "SL", style: LineStyle.Dashed },
        { price: levels.takeProfit, color: primary, title: "TP", style: LineStyle.Dashed },
      ];
      if (levels.stopLoss <= 0 || levels.takeProfit <= 0 || levels.entry <= 0) return;
      priceLinesRef.current = options.map((option) =>
        series.createPriceLine({
          ...option,
          lineWidth: 1,
          axisLabelVisible: true,
          lineVisible: true,
        }),
      );
    }
  }, [levels, candles.length, symbol]);

  useEffect(() => {
    if (!markersRef.current) return;
    const lastTime = candles.at(-1)?.time ?? 0;
    const primary = token("--primary");
    const destructive = token("--destructive");
    const markers: SeriesMarker<UTCTimestamp>[] = [];
    for (const trade of trades) {
      if (trade.entryTime > lastTime) continue;
      markers.push({
        time: trade.entryTime as UTCTimestamp,
        position: trade.direction === "buy" ? "belowBar" : "aboveBar",
        color: trade.direction === "buy" ? primary : destructive,
        shape: trade.direction === "buy" ? "arrowUp" : "arrowDown",
        text: trade.direction.toUpperCase(),
      });
      if (trade.status === "closed" && trade.exitTime != null && trade.exitTime <= lastTime) {
        markers.push({
          time: trade.exitTime as UTCTimestamp,
          position: trade.direction === "buy" ? "aboveBar" : "belowBar",
          color: (trade.pnl ?? 0) >= 0 ? primary : destructive,
          shape: "circle",
          text:
            trade.closeReason === "take_profit"
              ? "TP"
              : trade.closeReason === "stop_loss"
                ? "SL"
                : "CLOSE",
        });
      }
    }
    markers.sort((a, b) => Number(a.time) - Number(b.time));
    markersRef.current.setMarkers(markers);
  }, [trades, candles]);

  const chartPoint = (event: React.PointerEvent<HTMLDivElement>): DrawingPoint | null => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const pane = chart.paneSize();
    if (x < 0 || y < 0 || x >= pane.width || y >= pane.height) return null;
    const logical = chart.timeScale().coordinateToLogical(x);
    if (logical == null || !candles.length) return null;
    const index = Math.max(0, Math.min(candles.length - 1, Math.round(logical)));
    const time = candles[index].time;
    const price = series.coordinateToPrice(y);
    if (price == null || !Number.isFinite(price)) return null;
    return { time, price };
  };

  const clickDrawing = (event: React.PointerEvent<HTMLDivElement>) => {
    if (tool === "select" || !event.isPrimary || event.button !== 0) return;
    const point = chartPoint(event);
    if (!point) return;
    if (tool === "horizontal" || tool === "vertical") {
      createDrawingRef.current({ type: tool, from: point, to: point });
      return;
    }
    if (!draft || draft.time > (candles.at(-1)?.time ?? 0)) {
      setDraft(point);
      setCursor(point);
      return;
    }
    createDrawingRef.current({ type: tool, from: draft, to: point });
    setDraft(null);
    setCursor(null);
  };

  const pixelPoint = (point: DrawingPoint) => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series || !ready) return null;
    const x = chart.timeScale().timeToCoordinate(point.time as UTCTimestamp);
    const y = series.priceToCoordinate(point.price);
    return x == null || y == null ? null : { x, y };
  };

  const pane = ready ? chartRef.current?.paneSize() : undefined;
  const lastTime = candles.at(-1)?.time ?? 0;
  const shownOhlc =
    hovered && hovered.time <= lastTime && activeDataset.current === datasetKey
      ? hovered
      : candles.at(-1);
  const renderDrawing = (drawing: Omit<Drawing, "id">, key: string) => {
    if (drawing.from.time > lastTime || drawing.to.time > lastTime || !pane) return null;
    const from = pixelPoint(drawing.from);
    const to = pixelPoint(drawing.to);
    if (!from || !to) return null;
    const color = colors.current.drawing;
    if (drawing.type === "horizontal")
      return (
        <line
          key={key}
          x1={0}
          x2={pane.width}
          y1={from.y}
          y2={from.y}
          stroke={color}
          strokeDasharray="5 4"
        />
      );
    if (drawing.type === "vertical")
      return (
        <line
          key={key}
          x1={from.x}
          x2={from.x}
          y1={0}
          y2={pane.height}
          stroke={color}
          strokeDasharray="5 4"
        />
      );
    if (drawing.type === "fibonacci") {
      const series = seriesRef.current;
      if (!series) return null;
      const left = Math.min(from.x, to.x);
      const right = Math.max(left + 1, from.x, to.x);
      return (
        <g key={key}>
          {fibonacciRetracement(drawing.from.price, drawing.to.price).map(({ ratio, price }) => {
            const y = series.priceToCoordinate(price);
            if (y == null) return null;
            return (
              <g key={ratio}>
                <line
                  x1={left}
                  x2={right}
                  y1={y}
                  y2={y}
                  stroke={color}
                  strokeOpacity={ratio === 0.618 ? 1 : 0.65}
                />
                <text
                  x={Math.max(left + 4, 4)}
                  y={y - 4}
                  fill={color}
                  fontSize={10}
                  paintOrder="stroke"
                  stroke="var(--background)"
                  strokeWidth={3}
                >
                  {Number((ratio * 100).toFixed(1))}% · {formatPrice(price, symbol)}
                </text>
              </g>
            );
          })}
        </g>
      );
    }
    if (drawing.type === "measure") {
      const difference = drawing.to.price - drawing.from.price;
      const pips = difference / getSymbolMeta(symbol).pipSize;
      const percent = drawing.from.price ? (difference / drawing.from.price) * 100 : 0;
      const formatSigned = (value: number, digits: number) =>
        value.toLocaleString("en-GB", { signDisplay: "exceptZero", maximumFractionDigits: digits });
      const labelX = Math.max(6, Math.min(pane.width - 6, (from.x + to.x) / 2));
      return (
        <g key={key}>
          <path
            d={`M ${from.x} ${from.y} H ${to.x} V ${to.y}`}
            stroke={color}
            strokeDasharray="4 3"
            fill="none"
          />
          <circle cx={from.x} cy={from.y} r={3} fill={color} />
          <circle cx={to.x} cy={to.y} r={3} fill={color} />
          <text
            x={labelX}
            y={Math.max(14, Math.min(from.y, to.y) - 7)}
            textAnchor={labelX < 75 ? "start" : labelX > pane.width - 75 ? "end" : "middle"}
            fontSize={11}
            fill={color}
            stroke="var(--background)"
            strokeWidth={4}
            paintOrder="stroke"
          >
            {formatSigned(pips, 1)} pips · {formatSigned(percent, 2)}%
          </text>
        </g>
      );
    }
    if (drawing.type === "trend")
      return (
        <line
          key={key}
          x1={from.x}
          y1={from.y}
          x2={to.x}
          y2={to.y}
          stroke={color}
          strokeWidth="2"
        />
      );
    return (
      <rect
        key={key}
        x={Math.min(from.x, to.x)}
        y={Math.min(from.y, to.y)}
        width={Math.abs(to.x - from.x)}
        height={Math.abs(to.y - from.y)}
        fill={color}
        fillOpacity="0.12"
        stroke={color}
        strokeOpacity="0.75"
      />
    );
  };

  return (
    <div className="relative isolate h-[clamp(280px,54svh,620px)] w-full overflow-hidden">
      <div ref={holder} className="absolute inset-0 z-0" />
      <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full" aria-hidden="true">
        <defs>
          <clipPath id={clipId}>
            <rect width={pane?.width ?? 0} height={pane?.height ?? 0} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          {drawings.map((drawing) => renderDrawing(drawing, drawing.id))}
          {draft &&
            cursor &&
            tool !== "select" &&
            renderDrawing({ type: tool, from: draft, to: cursor }, "draft")}
        </g>
      </svg>
      {tool !== "select" && (
        <div
          role="application"
          aria-label={`${tool} drawing surface`}
          className="absolute inset-0 z-20 touch-none cursor-crosshair"
          onPointerUp={clickDrawing}
          onPointerMove={(event) => {
            if (draft) setCursor(chartPoint(event));
          }}
          onPointerLeave={() => setCursor(null)}
        >
          <span className="pointer-events-none absolute left-3 top-3 rounded-md border border-border bg-card/90 px-2.5 py-1.5 text-[11px] text-muted-foreground">
            {draft
              ? "Pick the second point · Esc cancels"
              : tool === "horizontal" || tool === "vertical"
                ? "Pick a point to place the line"
                : tool === "measure"
                  ? "Pick two points to measure the price move"
                  : `Pick two points to draw a ${tool === "trend" ? "trend line" : tool === "fibonacci" ? "Fibonacci retracement" : "zone"}`}
          </span>
        </div>
      )}
      {tool === "select" && shownOhlc && (
        <div className="pointer-events-none absolute left-2 top-2 z-20 flex max-w-[85%] flex-wrap gap-x-3 gap-y-1 rounded bg-card/85 px-2 py-1 font-mono text-[10px] text-muted-foreground sm:text-xs">
          {(["open", "high", "low", "close"] as const).map((field) => (
            <span key={field}>
              {field[0]?.toUpperCase()} {formatPrice(shownOhlc[field], symbol)}
            </span>
          ))}
        </div>
      )}
      {indicators.includes("volume") &&
        candles.length > 0 &&
        !candles.some((candle) => candle.volume > 0) && (
          <div className="pointer-events-none absolute bottom-9 left-2 z-20 rounded bg-card/85 px-2 py-1 text-[10px] text-muted-foreground">
            Volume unavailable
          </div>
        )}
      {tool === "select" && candles.length > 0 && (
        <div className="absolute bottom-9 right-20 z-20 flex gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => chartRef.current?.timeScale().fitContent()}
          >
            Fit all
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => chartRef.current?.timeScale().scrollToRealTime()}
          >
            Latest visible
          </Button>
        </div>
      )}
    </div>
  );
}
