import { MARKET_SYMBOLS } from "./seasonality-types";
import { STOCKS } from "./asset-fundamentals";

export const SCAN_FRAMES = ["M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1"] as const;
export type ScanFrame = (typeof SCAN_FRAMES)[number];
export const FRAME_SECONDS: Record<ScanFrame, number> = {
  M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400, W1: 604800,
};

export const SCANNER_INSTRUMENTS = [
  ...MARKET_SYMBOLS.map((item) => ({
    id: item.id,
    label: item.label,
    group: item.group as string,
    forex: "fred" in item && /^(FX|ECB):/.test(item.fred),
  })),
  ...STOCKS.map((stock) => ({ id: stock.symbol, label: stock.name, group: "Stocks", forex: false })),
];

export type OhlcBar = {
  time: number; // UTC start of completed candle, seconds
  open: number; high: number; low: number; close: number; volume?: number;
};

export const MAX_CSV_BYTES = 2_000_000;
export type UploadedSeries = { instrument: string; timeframe: ScanFrame; bars: OhlcBar[] };
export type PublicReading = { value: number; source: string; asOf: string; detail?: string };
