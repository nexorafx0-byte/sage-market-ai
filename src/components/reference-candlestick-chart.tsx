import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatReferenceRate, type ReferenceCandle } from "@/lib/reference-charts";

type ShapeProps = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: ReferenceCandle;
};

function CandleShape({ x, y, width, height, payload }: ShapeProps) {
  if (x == null || y == null || width == null || height == null || !payload) return null;
  const { open, high, low, close } = payload;
  const wickHeight = Math.abs(height);
  const wickTop = Math.min(y, y + height);
  const midX = x + width / 2;
  const bodyWidth = Math.max(1, width * 0.72);
  const toY = (rate: number) =>
    high === low ? wickTop + wickHeight / 2 : wickTop + ((high - rate) / (high - low)) * wickHeight;
  const openY = toY(open);
  const closeY = toY(close);
  const color = close >= open ? "var(--success)" : "var(--destructive)";

  return (
    <g>
      <title>{`${payload.firstObservation}–${payload.lastObservation}: Open ${formatReferenceRate(open)}, High ${formatReferenceRate(high)}, Low ${formatReferenceRate(low)}, Close ${formatReferenceRate(close)}`}</title>
      <line x1={midX} x2={midX} y1={wickTop} y2={wickTop + wickHeight} stroke={color} />
      <rect
        x={midX - bodyWidth / 2}
        y={Math.min(openY, closeY)}
        width={bodyWidth}
        height={Math.max(1, Math.abs(openY - closeY))}
        fill={color}
      />
    </g>
  );
}

export function ReferenceCandlestickChart({ candles, intraday = false, currentPrice }: { candles: ReferenceCandle[]; intraday?: boolean; currentPrice?: number }) {
  return (
    <div className="h-[clamp(20rem,56vh,42rem)] min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={candles} margin={{ top: 16, right: 12, bottom: 8, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="date"
            tickFormatter={(date: string) =>
              intraday ? new Date(date).toLocaleString("en-GB", {timeZone:"UTC",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}) : new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
                timeZone: "UTC",
                day: "numeric",
                month: "short",
                year: "2-digit",
              })
            }
            stroke="var(--muted-foreground)"
            fontSize={11}
            minTickGap={28}
            tickMargin={10}
          />
          <YAxis
            orientation="right"
            domain={["auto", "auto"]}
            tickFormatter={formatReferenceRate}
            stroke="var(--muted-foreground)"
            fontSize={11}
            width={74}
          />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.35 }}
            content={({ active, payload }) => {
              const candle = payload?.[0]?.payload as ReferenceCandle | undefined;
              if (!active || !candle) return null;
              return (
                <div className="rounded-lg border border-border bg-popover p-3 text-xs text-popover-foreground">
                  <p className="mb-1 font-medium">
                    {candle.firstObservation} – {candle.lastObservation}
                  </p>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
                    {(["open", "high", "low", "close"] as const).map((field) => (
                      <div key={field} className="contents">
                        <dt className="capitalize text-muted-foreground">{field}</dt>
                        <dd className="text-right font-mono">
                          {formatReferenceRate(candle[field])}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              );
            }}
          />
          {currentPrice !== undefined && <ReferenceLine y={currentPrice} stroke="var(--primary)" strokeDasharray="4 4" />}
          <Bar
            dataKey="wick"
            shape={<CandleShape />}
            maxBarSize={24}
            minPointSize={1}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

