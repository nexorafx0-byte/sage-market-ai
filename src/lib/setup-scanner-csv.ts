import { FRAME_SECONDS, SCAN_FRAMES, SCANNER_INSTRUMENTS, MAX_CSV_BYTES, type OhlcBar, type ScanFrame, type UploadedSeries } from "./setup-scanner-instruments";

/** Accept only explicit instruments, timeframes, UTC timestamps and actual OHLC rows. */
export function parseScannerCsv(text: string, now = Date.now()): UploadedSeries[] {
  if (new TextEncoder().encode(text).length > MAX_CSV_BYTES) throw new Error("CSV exceeds 2 MB.");
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const fields = lines[0]?.toLowerCase().split(",").map((v) => v.trim()) ?? [];
  const required = ["instrument", "timeframe", "time", "open", "high", "low", "close"];
  if (required.some((name) => !fields.includes(name)) || new Set(fields).size !== fields.length) {
    throw new Error("CSV needs instrument,timeframe,time,open,high,low,close[,volume].");
  }
  const groups = new Map<string, UploadedSeries>();
  const known = new Set<string>(SCANNER_INSTRUMENTS.map((x) => x.id));
  for (const [index, raw] of lines.slice(1).entries()) {
    if (!raw.trim()) continue;
    const cells = raw.split(",").map((x) => x.trim());
    const read = (name: string) => cells[fields.indexOf(name)] ?? "";
    const instrument = read("instrument").toUpperCase();
    const timeframe = read("timeframe").toUpperCase() as ScanFrame;
    const timestamp = read("time");
    const time = /^\d{10}$/.test(timestamp) ? Number(timestamp)
      : /^\d{13}$/.test(timestamp) ? Number(timestamp) / 1000
      : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(timestamp) ? Date.parse(timestamp) / 1000 : NaN;
    const values = ["open", "high", "low", "close"].map((name) => read(name) ? Number(read(name)) : NaN);
    const [open, high, low, close] = values;
    const vRaw = read("volume");
    const volume = vRaw ? Number(vRaw) : undefined;
    if (!known.has(instrument) || !SCAN_FRAMES.includes(timeframe) || !Number.isInteger(time) || time <= 0 ||
        values.some((v) => !Number.isFinite(v) || v <= 0) || low > Math.min(open, close) || high < Math.max(open, close) ||
        (volume !== undefined && (!Number.isFinite(volume) || volume < 0))) {
      throw new Error(`Invalid CSV row ${index + 2}. Verify symbol, UTC time, timeframe and OHLC values.`);
    }
    // Never use a still-forming or future candle, even if a broker export contains it.
    if ((time + FRAME_SECONDS[timeframe]) * 1000 > now) continue;
    const key = `${instrument}:${timeframe}`;
    const group = groups.get(key) ?? { instrument, timeframe, bars: [] as OhlcBar[] };
    group.bars.push({ time, open, high, low, close, ...(volume === undefined ? {} : { volume }) });
    groups.set(key, group);
  }
  if (!groups.size) throw new Error("CSV has no completed candles.");
  return [...groups.values()].map((group) => {
    group.bars.sort((a, b) => a.time - b.time);
    if (group.bars.some((b, i, a) => i > 0 && b.time - a[i - 1].time < FRAME_SECONDS[group.timeframe])) {
      throw new Error(`Overlapping or duplicate candles: ${group.instrument} ${group.timeframe}.`);
    }
    return { ...group, bars: group.bars.slice(-2000) };
  });
}
