import { useState } from "react";
import { BrainCircuit, CheckCircle2, ListChecks, Radar, ShieldAlert, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Panel } from "@/components/page-shell";
import { REFERENCE_INSTRUMENTS, ECB_RATES_URL } from "@/lib/reference-charts";
import { runSetupRequest } from "@/lib/setup-scanner.functions";
import { describeSetupRule, type SetupStrategy } from "@/lib/setup-scanner";
import {
  SCAN_AGENTS,
  MAX_TEAM_BATCH,
  automaticReviewSelection,
  type ScanRow,
  type TeamReview,
} from "@/lib/setup-scanner-team";

const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 8 });
const agentIcons = { strategy: ListChecks, technical: Radar, risk: ShieldAlert };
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

export function SetupScanner({ entryRules }: { entryRules: string }) {
  const [text, setText] = useState("");
  const [strategy, setStrategy] = useState<SetupStrategy | null>(null);
  const [instruments, setInstruments] = useState(["EURUSD", "GBPUSD", "USDJPY"]);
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

  function changeText(value: string) {
    setText(value);
    setStrategy(null);
    clearResults();
  }

  async function interpret() {
    setBusy("compile");
    setStrategy(null);
    clearResults();
    try {
      const result = await runSetupRequest({ action: "compile", text });
      if (result.action === "compile") setStrategy(result.strategy);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not interpret the strategy.");
    } finally {
      setBusy(null);
    }
  }

  async function reviewPairs(symbols: string[], currentStrategy: SetupStrategy) {
    if (!symbols.length) return;
    setBusy("review");
    setReviewing(symbols);
    setReviews((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !symbols.includes(id))));
    setError("");
    try {
      const result = await runSetupRequest({
        action: "review", text, strategy: currentStrategy, instruments: symbols,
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

  async function scan() {
    if (!strategy) return;
    setBusy("scan");
    clearResults();
    try {
      const result = await runSetupRequest({ action: "scan", strategy, instruments });
      if (result.action === "scan") {
        setRows(result.rows);
        await reviewPairs(automaticReviewSelection(result.rows), strategy);
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not load market data.");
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
            conditions; after scanning, three independent AI agents review the evidence and challenge
            each research candidate. A Lead Agent compares their findings. Their agreement never overrides a failed rule.
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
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
              <p className="mt-1 text-xs text-muted-foreground">Compares the three reviews and explains agreement, disagreements and unresolved evidence.</p>
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Data: daily <a className="underline" href={ECB_RATES_URL} target="_blank" rel="noreferrer">ECB reference rates</a>.
            No live candles, volume, COT, fundamentals, execution prices or automated orders are used by this scanner.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="setup-strategy" className="text-sm font-medium">Your entry strategy</label>
          <Textarea
            id="setup-strategy"
            value={text}
            onChange={(event) => changeText(event.target.value)}
            maxLength={3000}
            rows={5}
            disabled={Boolean(busy)}
            placeholder="Long when the daily reference rate is above EMA 200 and EMA 100 is above EMA 200."
          />
          <div className="flex flex-wrap gap-2">
            {entryRules.trim() && (
              <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => changeText(entryRules.slice(0, 3000))}>
                Use my saved entry rules
              </Button>
            )}
            <Button type="button" disabled={Boolean(busy) || text.trim().length < 12} onClick={interpret}>
              {busy === "compile" ? "Interpreting…" : "Interpret strategy"}
            </Button>
          </div>
        </div>

        {strategy && (
          <>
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
                  <p className="font-medium">Clarify these conditions before scanning</p>
                  <ul className="list-disc pl-5">
                    {strategy.unresolved.map((issue, index) => <li key={index}>{issue}</li>)}
                  </ul>
                </div>
              )}
              {strategy.direction === "unspecified" && (
                <p className="text-xs text-muted-foreground">No direction was specified. The AI team cannot classify a directional setup as verified.</p>
              )}
            </section>
            <fieldset disabled={Boolean(busy)} className="space-y-3">
              <legend className="text-sm font-medium">Forex pairs</legend>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button type="button" size="sm" variant="outline" onClick={() => { setInstruments(REFERENCE_INSTRUMENTS.map(({ id }) => id)); clearResults(); }}>Select all</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => { setInstruments([]); clearResults(); }}>Clear</Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {REFERENCE_INSTRUMENTS.map(({ id, label }) => (
                  <label key={id} className="flex items-center gap-2 rounded-md border px-2 py-1 text-xs">
                    <input type="checkbox" checked={instruments.includes(id)} onChange={(event) => {
                      const checked = event.target.checked;
                      setInstruments((current) => checked ? [...current, id] : current.filter((symbol) => symbol !== id));
                      clearResults();
                    }} />
                    {label}
                  </label>
                ))}
              </div>
              <Button type="button" onClick={scan} disabled={!strategy.rules.length || Boolean(strategy.unresolved.length) || !instruments.length || Boolean(busy)}>
                <Radar className="size-4" />
                {busy === "scan" ? "Scanning market data…" : busy === "review" ? "AI agents reviewing…" : "Scan & review setups"}
              </Button>
              <p className="text-xs text-muted-foreground">
                All selected pairs are measured. The AI team automatically reviews up to {MAX_TEAM_BATCH} matches
                (or the three closest misses if none match); additional pairs can be reviewed below.
              </p>
            </fieldset>
          </>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {busy === "review" && (
          <div role="status" className="flex gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm text-primary">
            <Sparkles className="size-5 shrink-0 animate-pulse" />
            <span>The AI review team and Lead Agent are analyzing {reviewing.join(", ")}.</span>
          </div>
        )}
        {rows && (
          <section aria-live="polite" className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                ["Scanned pairs", rows.length],
                ["Measured matches", matched.length],
                ["AI team agreement", confirmed],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="text-2xl font-semibold tabular-nums">{value}</p>
                </div>
              ))}
            </div>
            {pending.length > 0 && strategy && !busy && (
              <Button type="button" variant="outline" onClick={() => reviewPairs(pending.slice(0, MAX_TEAM_BATCH).map(({ instrument }) => instrument), strategy)}>
                Review next {Math.min(pending.length, MAX_TEAM_BATCH)} matching pairs
              </Button>
            )}
            {[...rows].sort((a, b) => Number(b.status === "match") - Number(a.status === "match")).map(({ instrument, latest, status, checks }) => {
              const review = reviews[instrument];
              const passes = checks.filter(({ passed }) => passed === true).length;
              return (
                <details key={instrument} className="rounded-xl border p-4" open={status === "match" || undefined}>
                  <summary className="cursor-pointer text-sm font-medium">
                    <span className="font-semibold">{instrument}</span> · {status === "unavailable" ? "Data unavailable or outdated" : status === "match" ? "Measured match" : "No match"}
                    {latest && ` · ${latest.date} · ${number.format(latest.rate)}`}
                  </summary>
                  <div className="mt-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium">Measured rules · {passes}/{checks.length} passed</span>
                      <span className="text-muted-foreground">Not a win probability</span>
                    </div>
                    <ul className="space-y-1 text-xs">
                      {checks.map(({ label, passed, left, right }, index) => (
                        <li key={index} className={passed === true ? "text-primary" : "text-muted-foreground"}>
                          {index + 1}. {passed === null ? "Unavailable" : passed ? "Pass" : "Fail"} · {label}
                          {left !== null && right !== null && ` (${number.format(left)} / ${number.format(right)})`}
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
                        <div className="grid gap-2 md:grid-cols-3">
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
                    {strategy && status !== "unavailable" && (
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
