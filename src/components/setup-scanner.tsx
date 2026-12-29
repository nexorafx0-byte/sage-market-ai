import { useState } from "react";
import { BrainCircuit, CheckCircle2, ListChecks, Radar, ShieldAlert, Sparkles, Globe2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Panel } from "@/components/page-shell";
import { ECB_RATES_URL } from "@/lib/reference-charts";
import { SCANNER_INSTRUMENTS, MAX_CSV_BYTES } from "@/lib/setup-scanner-instruments";
import { parseScannerCsv } from "@/lib/setup-scanner-csv";
import { runSetupRequest } from "@/lib/setup-scanner.functions";
import { DEFAULT_KEY_LEVEL, KEY_LEVEL_TEXT, type KeyLevelConfig, type KeyLevelSetup } from "@/lib/setup-scanner-key-level";
import { describeSetupRule, type SetupStrategy } from "@/lib/setup-scanner";
import {
  SCAN_AGENTS,
  MAX_TEAM_BATCH,
  automaticReviewSelection,
  type ScanRow,
  type TeamReview,
} from "@/lib/setup-scanner-team";

const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 8 });
const agentIcons = { strategy: ListChecks, technical: Radar, macro: Globe2, risk: ShieldAlert };
const verdictLabels = {
  supports: "Supports research match",
  caution: "Needs clarification",
  reject: "Does not support",
  unavailable: "Review unavailable",
};
const consensusLabels = {
  candidate: "AI team agreement · research candidate",
  attention: "Manual review needed",
  "no-match": "Strategy conditions not met",
  unavailable: "Insufficient evidence",
};


function SetupDetailCard({ instrument, setup }: { instrument: string; setup: KeyLevelSetup }) {
  const { direction, timeframe, entry, stopLoss, targets, zone, fibonacci, ema100, ema200, trendlineTouches, candleClosedAt, riskDistance } = setup;
  const price = (value: number | null) => value === null ? "Unavailable" : number.format(value);
  const position = (value: number | null) => value === null ? "" : entry > value ? "Price above" : entry < value ? "Price below" : "Price equal";
  const timestamp = (value: string) => value.replace("T", " ").replace(".000Z", " UTC");
  const long = direction === "long";
  return (
    <article className="space-y-4 rounded-xl border border-primary/30 bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-lg font-semibold">{instrument}</h4>
            <span className={`rounded-md border px-2 py-1 text-xs font-bold ${long ? "border-primary/40 bg-primary/10 text-primary" : "border-destructive/40 bg-destructive/10 text-destructive"}`}>{long ? "LONG" : "SHORT"}</span>
            <span className="rounded border px-2 py-1 text-xs">{timeframe}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Key Level + Fibonacci · candle closed {timestamp(candleClosedAt)}</p>
        </div>
        <span className="flex items-center gap-1 text-xs font-medium text-primary"><CheckCircle2 className="size-4" /> Strategy conditions matched</span>
      </div>
      <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {label:"Reference entry",value:entry,description:"Completed candle close",tone:"text-foreground"},
          {label:"Stop Loss",value:stopLoss,description:"Beyond key level zone",tone:"text-destructive"},
          {label:"Target 1",value:targets[0].price,description:"Risk : reward 1:1",tone:"text-primary"},
          {label:"Target 2",value:targets[1].price,description:"Risk : reward 1:2",tone:"text-primary"},
        ].map(({label,value,description,tone})=>(
          <div key={label} className="min-w-0 rounded-lg border bg-background p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={`mt-1 break-all text-lg font-semibold tabular-nums ${tone}`}>{price(value)}</dd>
            <dd className="mt-1 text-[11px] text-muted-foreground">{description}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">Entry-to-SL distance: <span className="font-medium tabular-nums text-foreground">{price(riskDistance)}</span> price units. Targets are alternatives, calculated at 1R and 2R.</p>
      <div className="grid gap-3 lg:grid-cols-2">
        <section className="space-y-2 rounded-lg border p-3">
          <h5 className="text-sm font-semibold">Key level zone</h5>
          <p className="break-all font-mono text-sm">{price(zone.lower)} – {price(zone.upper)}</p>
          <p className="text-xs text-primary">Tested from both sides · current retest confirmed</p>
          <p className="text-xs text-muted-foreground">First reaction: {timestamp(zone.firstTestAt)}<br/>Opposite reaction: {timestamp(zone.secondTestAt)} (candle start)</p>
        </section>
        <section className="space-y-2 rounded-lg border p-3">
          <h5 className="text-sm font-semibold">Fibonacci</h5>
          <p className="break-all text-xs text-muted-foreground">Swing {price(fibonacci.startPrice)} → {price(fibonacci.endPrice)}</p>
          <p className="text-xs text-muted-foreground">{timestamp(fibonacci.startAt)} → {timestamp(fibonacci.endAt)} (candle starts)</p>
          <dl className="grid grid-cols-3 gap-2 text-xs">
            {[["38.2%",fibonacci.level382],["50%",fibonacci.level50],["61.8%",fibonacci.level618]].map(([label,value])=><div key={String(label)}><dt className="text-muted-foreground">{label}</dt><dd className="break-all font-medium tabular-nums">{price(Number(value))}</dd></div>)}
          </dl>
          <p className="text-xs text-muted-foreground">61.8% level unbroken by a completed close · {fibonacci.overlapsZone?"overlaps key zone":"does not overlap key zone (optional)"}</p>
        </section>
      </div>
      <section className="rounded-lg border p-3">
        <h5 className="mb-2 text-sm font-semibold">Additional confirmations</h5>
        <dl className="grid gap-3 sm:grid-cols-3 text-xs">
          <div><dt className="text-muted-foreground">EMA 100</dt><dd className="break-all font-medium tabular-nums">{price(ema100)}</dd><dd className="text-muted-foreground">{position(ema100)}</dd></div>
          <div><dt className="text-muted-foreground">EMA 200</dt><dd className="break-all font-medium tabular-nums">{price(ema200)}</dd><dd className="text-muted-foreground">{position(ema200)}</dd></div>
          <div><dt className="text-muted-foreground">Trendline touches</dt><dd className="font-medium">{trendlineTouches}</dd><dd className="text-muted-foreground">{trendlineTouches >= 3 ? "3+ contacts confirmed" : "3 contacts not confirmed"} · optional</dd></div>
        </dl>
      </section>
      <p className="text-xs text-muted-foreground">Source: user-imported, unverified completed OHLC candles. Illustrative levels only; live prices, spread and slippage are not verified. No order is placed.</p>
    </article>
  );
}

export function SetupScanner({ entryRules }: { entryRules: string }) {
  const [text, setText] = useState("");
  const [strategy, setStrategy] = useState<SetupStrategy | null>(null);
  const [instruments, setInstruments] = useState(["EURUSD", "GBPUSD", "USDJPY"]);
  const [csv, setCsv] = useState("");
  const [csvName, setCsvName] = useState("");
  const [csvSummary, setCsvSummary] = useState("");
  const [csvPermitted, setCsvPermitted] = useState(false);
  const [rows, setRows] = useState<ScanRow[] | null>(null);
  const [reviews, setReviews] = useState<Record<string, TeamReview>>({});
  const [busy, setBusy] = useState<"compile" | "scan" | "review" | null>(null);
  const [reviewing, setReviewing] = useState<string[]>([]);
  const [error, setError] = useState("");

  function clearResults() {
    setRows(null);
    setReviews({});
    setError("");
  }

  function loadKeyLevel(config: KeyLevelConfig = DEFAULT_KEY_LEVEL) {
    setText(KEY_LEVEL_TEXT);
    setStrategy({ direction: "unspecified", rules: [], unresolved: [], keyLevelPreset: config });
    clearResults();
  }

  function changeText(value: string) {
    setText(value);
    setStrategy(null);
    clearResults();
  }

  async function importCsv(file: File | undefined) {
    if (!file) return;
    clearResults();
    setCsv(""); setCsvName(""); setCsvSummary(""); setCsvPermitted(false);
    try {
      if (file.size > MAX_CSV_BYTES) throw new Error("CSV must be 2 MB or smaller.");
      const raw = await file.text();
      const sets = parseScannerCsv(raw);
      setCsv(raw);
      setCsvName(file.name);
      setCsvSummary(`${sets.length} instrument/timeframe series · ${sets.reduce((n, s) => n + s.bars.length, 0)} completed candles`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Invalid CSV.");
    }
  }

  const csvInput = csv && csvPermitted ? { csv, csvPermitted: true as const } : {};

  async function reviewPairs(symbols: string[], currentStrategy: SetupStrategy) {
    if (!symbols.length) return;
    setBusy("review");
    setReviewing(symbols);
    setReviews((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !symbols.includes(id))));
    setError("");
    try {
      const result = await runSetupRequest({
        action: "review", text, strategy: currentStrategy, instruments: symbols, ...csvInput,
      });
      if (result.action !== "review") return;
      // Use the fresh evidence returned by the review, not the earlier scan snapshot.
      setRows((current) => current?.map((row) =>
        result.results.find((review) => review.row.instrument === row.instrument)?.row ?? row
      ) ?? null);
      setReviews((current) => ({
        ...current,
        ...Object.fromEntries(result.results.map(({ review }) => [review.instrument, review])),
      }));
    } catch (error) {
      setError(error instanceof Error ? error.message : "AI team review failed. The measured scan results remain available.");
    } finally {
      setReviewing([]);
      setBusy(null);
    }
  }

  async function analyze() {
    if (busy) return;
    if (!text.trim()) {
      setError("Enter your trading strategy or use your saved entry rules first.");
      document.getElementById("setup-strategy")?.focus();
      return;
    }
    if (!instruments.length) {
      setError("Select at least one market to analyze.");
      return;
    }
    if (csv && !csvPermitted) {
      setError("Confirm permission to use your CSV, or remove it to analyze with available public data.");
      return;
    }
    clearResults();
    try {
      let currentStrategy = strategy;
      if (!currentStrategy) {
        setBusy("compile");
        const compiled = await runSetupRequest({ action: "compile", text: text.trim() });
        if (compiled.action !== "compile") throw new Error("Could not interpret the strategy. Please retry.");
        currentStrategy = compiled.strategy;
        setStrategy(currentStrategy);
      }
      setBusy("scan");
      const result = await runSetupRequest({ action: "scan", strategy: currentStrategy, instruments, ...csvInput });
      if (result.action !== "scan") throw new Error("Could not complete the market scan. Please retry.");
      setRows(result.rows);
      if (!currentStrategy.keyLevelPreset) await reviewPairs(automaticReviewSelection(result.rows), currentStrategy);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Analysis failed. Please retry.");
    } finally {
      setBusy(null);
    }
  }

  const matched = rows?.filter(({ status }) => status === "match") ?? [];
  const pending = matched.filter(({ instrument }) => !reviews[instrument]);
  const confirmed = Object.values(reviews).filter(({ consensus }) => consensus === "candidate").length;

  return (
    <Panel title="AI Setup Scanner" hint="Multi-agent research">
      <div className="space-y-6">
        <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 sm:p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-primary">
            <BrainCircuit className="size-5" /> MARKETMIND AI Team
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Write your own entry strategy. A strategy interpreter translates it into measurable
            conditions; after scanning, four independent AI agents review the evidence and challenge
            each research candidate. A Lead Agent compares their findings. Their agreement never overrides a failed rule.
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {SCAN_AGENTS.map(({ id, name, specialty }) => {
              const Icon = agentIcons[id];
              return (
                <div key={id} className="rounded-lg border border-border bg-card p-3">
                  <Icon className="mb-2 size-5 text-primary" />
                  <p className="text-sm font-semibold">{name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{specialty}</p>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex items-start gap-2 rounded-lg border border-border bg-card p-3">
            <BrainCircuit className="mt-0.5 size-5 shrink-0 text-primary" />
            <div>
              <p className="text-sm font-semibold">Lead Agent · team synthesis</p>
              <p className="mt-1 text-xs text-muted-foreground">Compares the four reviews and explains agreement, disagreements and unresolved evidence.</p>
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Automatic open sources: <a className="underline" href={ECB_RATES_URL} target="_blank" rel="noreferrer">ECB reference rates</a>,{" "}
            <a className="underline" href="https://publicreporting.cftc.gov/Commitments-of-Traders/Legacy-Futures-Only/6dca-aqww" target="_blank" rel="noreferrer">CFTC weekly COT</a>,{" "}
            <a className="underline" href="https://data.worldbank.org/summary-terms-of-use" target="_blank" rel="noreferrer">World Bank annual indicators (CC BY 4.0)</a>, and{" "}
            <a className="underline" href="https://www.sec.gov/search-filings/edgar-application-programming-interfaces" target="_blank" rel="noreferrer">SEC annual financial facts</a>.
            Real OHLC indicators require permitted user-supplied candles; no paid or restricted quote feed, demo prices, or automatic orders.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="setup-strategy" className="text-sm font-medium">Your entry strategy</label>
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-3">
            <Button type="button" variant={strategy?.keyLevelPreset ? "default" : "outline"} disabled={Boolean(busy)} onClick={() => loadKeyLevel()}>
              <ListChecks className="size-4" /> Key Level + Fibonacci (H1/H4)
            </Button>
            {strategy?.keyLevelPreset && <div className="space-y-2 text-xs">
              <p>Two-sided key level and active Fibonacci swing are required. EMA 100/200 and three-touch trendlines are context only. Each selected timeframe and direction is checked independently; every matching setup is shown with its own levels.</p>
              <p>Draft interpretation: 2-bar confirmed pivots, 120-candle lookback, completed close through 61.8% invalidates the swing; latest candle must retest and close outside the zone.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label>Timeframe <select className="block w-full rounded border bg-background p-2" disabled={Boolean(busy)} value={strategy.keyLevelPreset.frame} onChange={e=>loadKeyLevel({...strategy.keyLevelPreset!,frame:e.target.value as KeyLevelConfig["frame"]})}><option value="both">H1 + H4</option><option>H1</option><option>H4</option></select></label>
                <label>Direction <select className="block w-full rounded border bg-background p-2" disabled={Boolean(busy)} value={strategy.keyLevelPreset.side} onChange={e=>loadKeyLevel({...strategy.keyLevelPreset!,side:e.target.value as KeyLevelConfig["side"]})}><option value="both">Long + Short</option><option value="long">Long</option><option value="short">Short</option></select></label>
                <label>Zone tolerance (%) <input key={strategy.keyLevelPreset.tolerancePct} type="number" min="0.001" max="2" step="0.001" defaultValue={strategy.keyLevelPreset.tolerancePct} disabled={Boolean(busy)} className="block w-full rounded border bg-background p-2" onBlur={e=>{const v=Number(e.target.value);if(v>=0.001&&v<=2)loadKeyLevel({...strategy.keyLevelPreset!,tolerancePct:v});else e.target.value=String(strategy.keyLevelPreset!.tolerancePct);}} /></label>
                <label>SL buffer (%) <input key={strategy.keyLevelPreset.bufferPct} type="number" min="0.001" max="2" step="0.001" defaultValue={strategy.keyLevelPreset.bufferPct} disabled={Boolean(busy)} className="block w-full rounded border bg-background p-2" onBlur={e=>{const v=Number(e.target.value);if(v>=0.001&&v<=2)loadKeyLevel({...strategy.keyLevelPreset!,bufferPct:v});else e.target.value=String(strategy.keyLevelPreset!.bufferPct);}} /></label>
              </div>
              <p className="text-muted-foreground">Requires permitted recent H1/H4 OHLC CSV data, at least 200 completed candles per timeframe. No automatic orders. Preset checks run locally on the application server; external AI review is disabled for this preset.</p>
            </div>}
          </div>
          <Textarea
            id="setup-strategy"
            value={text}
            onChange={(event) => changeText(event.target.value)}
            maxLength={3000}
            rows={5}
            disabled={Boolean(busy)}
            placeholder="Long when the daily ECB reference rate is above EMA 200 and CFTC non-commercial base-minus-quote net as % of open interest is greater than 0."
          />
          <div className="flex flex-wrap gap-2">
            {entryRules.trim() && (
              <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => changeText(entryRules.slice(0, 3000))}>
                Use my saved entry rules
              </Button>
            )}
            <Button type="button" disabled={Boolean(busy)} onClick={analyze}>
              <Radar className={busy ? "size-4 animate-pulse" : "size-4"} />
              {busy === "compile" ? "Interpreting strategy…" : busy === "scan" ? "Scanning market data…" : busy === "review" ? "AI agents reviewing…" : "Analyze strategy"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{instruments.length} market{instruments.length === 1 ? "" : "s"} selected. Edit your selection below.</p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {busy && <div role="status" className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm text-primary">
            <Sparkles className="size-5 shrink-0 animate-pulse" />
            <span>{busy === "compile" ? "Interpreting your entry rules…" : busy === "scan" ? "Checking available market evidence…" : `The AI review team and Lead Agent are analyzing ${reviewing.join(", ")}.`}</span>
          </div>}
        </div>

        <section className="space-y-2 rounded-lg border p-4">
          <div className="flex items-center gap-2 font-semibold"><Upload className="size-4 text-primary"/> {strategy?.keyLevelPreset ? "Required OHLC candle data" : "Optional OHLC candle data"}</div>
          <p className="text-xs text-muted-foreground">For candle-based EMA, Fibonacci, S&amp;D, BOS, trendlines, ATR and volume, upload your own permitted completed candles (M1–W1). ECB reference rates are not candles.</p>
          <p className="font-mono break-all text-xs text-muted-foreground">instrument,timeframe,time,open,high,low,close,volume</p>
          <p className="text-xs text-muted-foreground">Time: UTC ISO timestamp ending in Z or Unix seconds/milliseconds. Volume is optional; missing volume remains unavailable. Maximum 2 MB; up to 2,000 candles per instrument/timeframe.</p>
          <input type="file" accept=".csv,text/csv" disabled={Boolean(busy)} onChange={(e) => { void importCsv(e.target.files?.[0]); e.target.value = ""; }} className="block max-w-full text-xs" />
          {csv && <>
            <p className="break-all text-xs">{csvName} · {csvSummary}</p>
            <label className="flex gap-2 text-xs"><input type="checkbox" disabled={Boolean(busy)} checked={csvPermitted} onChange={(e) => { setCsvPermitted(e.target.checked); clearResults(); }} />I have rights to use this data for this analysis.</label>
            <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => {setCsv("");setCsvName("");setCsvSummary("");setCsvPermitted(false);clearResults();}}>Remove CSV</Button>
          </>}
        </section>

        {strategy && !strategy.keyLevelPreset && (
            <section className="space-y-2 rounded-lg border p-4">
              <h3 className="font-semibold">
                Review scan rules · <span className="capitalize">{strategy.direction}</span>
              </h3>
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {strategy.rules.map((rule, index) => <li key={index}>{describeSetupRule(rule)}</li>)}
              </ol>
              {!strategy.rules.length && <p className="text-sm text-muted-foreground">No measurable entry rules found.</p>}
              {strategy.unresolved.length > 0 && (
                <div className="space-y-1 text-sm">
                  <p className="font-medium">These conditions need clarification; the scan will still check available evidence.</p>
                  <ul className="list-disc pl-5">
                    {strategy.unresolved.map((issue, index) => <li key={index}>{issue}</li>)}
                  </ul>
                </div>
              )}
              {strategy.direction === "unspecified" && (
                <p className="text-xs text-muted-foreground">No direction was specified. The AI team cannot classify a directional setup as verified.</p>
              )}
            </section>
        )}
            <fieldset disabled={Boolean(busy)} className="space-y-3">
              <legend className="text-sm font-medium">Markets</legend>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button type="button" size="sm" variant="outline" onClick={() => { setInstruments(SCANNER_INSTRUMENTS.map(({ id }) => id)); clearResults(); }}>Select all</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => { setInstruments([]); clearResults(); }}>Clear</Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {SCANNER_INSTRUMENTS.map(({ id, label, forex }) => (
                  <label key={id} className="flex items-center gap-2 rounded-md border px-2 py-1 text-xs">
                    <input type="checkbox" checked={instruments.includes(id)} onChange={(event) => {
                      const checked = event.target.checked;
                      setInstruments((current) => checked ? [...current, id] : current.filter((symbol) => symbol !== id));
                      clearResults();
                    }} />
                    {label}
                    <span className="text-[10px] text-muted-foreground">{forex ? "ECB" : "CSV price"}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                All selected instruments are measured. The AI team automatically reviews up to {MAX_TEAM_BATCH} matches
                (or up to three misses or incomplete setups if none match); additional instruments can be reviewed below.
              </p>
            </fieldset>
            <Button type="button" variant="outline" onClick={analyze} disabled={Boolean(busy)}>
              <Radar className="size-4" /> {busy ? "Analysis in progress…" : "Scan & review selected markets"}
            </Button>
            {error && <p className="text-sm text-destructive">{error}</p>}
        {rows && (
          <section aria-live="polite" className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                ["Scanned markets", rows.length],
                ["Measured matches", matched.length],
                [strategy?.keyLevelPreset ? "Setups found" : "AI team agreement", strategy?.keyLevelPreset ? rows.reduce((sum,row)=>sum+(row.setups?.length??0),0) : confirmed],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="text-2xl font-semibold tabular-nums">{value}</p>
                </div>
              ))}
            </div>
            {pending.length > 0 && strategy && !strategy.keyLevelPreset && !busy && (
              <Button type="button" variant="outline" onClick={() => reviewPairs(pending.slice(0, MAX_TEAM_BATCH).map(({ instrument }) => instrument), strategy)}>
                Review next {Math.min(pending.length, MAX_TEAM_BATCH)} matching instruments
              </Button>
            )}
            {[...rows].sort((a, b) => Number(b.status === "match") - Number(a.status === "match")).map(({ instrument, latest, status, checks, direction, setups }) => {
              const review = reviews[instrument];
              const passes = checks.filter(({ passed }) => passed === true).length;
              return (
                <details key={instrument} className="rounded-xl border p-4" open={status === "match" || Boolean(review) || undefined}>
                  <summary className="cursor-pointer text-sm font-medium">
                    <span className="font-semibold">{instrument}</span>{setups?.length ? ` · ${setups.length} setup${setups.length===1?"":"s"}` : !strategy?.keyLevelPreset && direction ? ` · ${direction.toUpperCase()}` : ""} · {status === "unavailable" ? "Incomplete strategy or market evidence" : status === "match" ? "Measured match" : "No match"}
                    {latest && ` · ${latest.date} · ${number.format(latest.rate)}`}
                  </summary>
                  <div className="mt-3 space-y-3">
                    {setups?.map(setup=><SetupDetailCard key={`${setup.timeframe}-${setup.direction}`} instrument={instrument} setup={setup} />)}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium">{setups && setups.length > 1 ? "Primary setup diagnostics" : "Measured rules"} · {passes}/{checks.length} passed</span>
                      <span className="text-muted-foreground">Not a win probability</span>
                    </div>
                    <ul className="space-y-1 text-xs">
                      {checks.map(({ label, passed, left, right, leftEvidence, rightEvidence, note }, index) => (
                        <li key={index} className={passed === true ? "text-primary" : "text-muted-foreground"}>
                          {index + 1}. {passed === null ? "Unavailable" : passed ? "Pass" : "Fail"} · {label}
                          {left !== null && right !== null && ` (${number.format(left)} / ${number.format(right)})`}
                          {([leftEvidence, rightEvidence]).filter((item) => item?.asOf).map((item, i) => <p key={i} className="mt-1 text-[11px] text-muted-foreground">{item?.source} · {item?.asOf}{item?.detail ? ` · ${item.detail}` : ""}</p>)}
                          {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
                        </li>
                      ))}
                    </ul>
                    {review && (
                      <div className="space-y-3 border-t pt-3">
                        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
                          <div className="flex items-center gap-2 text-sm font-semibold">
                            {review.consensus === "candidate" ? <CheckCircle2 className="size-4 text-primary" /> : <BrainCircuit className="size-4" />}
                            {consensusLabels[review.consensus]}
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{review.explanation}</p>
                        </div>
                        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                          {review.opinions.map(({ agent, verdict, explanation, ruleNumbers }) => {
                            const Icon = agentIcons[agent];
                            return (
                              <article key={agent} className="rounded-lg border bg-card p-3">
                                <div className="flex gap-2">
                                  <Icon className="size-4 shrink-0 text-primary" />
                                  <p className="text-xs font-semibold">{SCAN_AGENTS.find(({ id }) => id === agent)?.name}</p>
                                </div>
                                <p className={`mt-2 text-xs font-medium ${verdict === "supports" ? "text-primary" : "text-muted-foreground"}`}>{verdictLabels[verdict]}</p>
                                <p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground">{explanation}</p>
                                {ruleNumbers.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Evidence: rule {ruleNumbers.join(", ")}</p>}
                              </article>
                            );
                          })}
                        </div>
                        <div className="rounded-lg border border-border bg-card p-3">
                          <div className="flex items-center gap-2 text-sm font-semibold">
                            <BrainCircuit className="size-4 text-primary" /> Lead Agent · team synthesis
                          </div>
                          <p className="mt-2 break-words text-xs leading-relaxed text-muted-foreground">
                            {review.synthesis ?? "The Lead Agent synthesis is unavailable. The measured result and independent reviews remain visible."}
                          </p>
                        </div>
                      </div>
                    )}
                    {strategy && !strategy.keyLevelPreset && (
                      <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => reviewPairs([instrument], strategy)}>
                        {reviewing.includes(instrument) ? "Reviewing…" : review ? "Re-run team review" : "Analyze with all AI agents"}
                      </Button>
                    )}
                  </div>
                </details>
              );
            })}
            <p className="text-xs text-muted-foreground">Research only. The scanner does not place orders or verify live execution conditions.</p>
          </section>
        )}
      </div>
    </Panel>
  );
}


