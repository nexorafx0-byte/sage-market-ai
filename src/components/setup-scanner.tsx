import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Panel } from "@/components/page-shell";
import { REFERENCE_INSTRUMENTS, ECB_RATES_URL } from "@/lib/reference-charts";
import { runSetupRequest } from "@/lib/setup-scanner.functions";
import { describeSetupRule, type SetupStrategy } from "@/lib/setup-scanner";

type ScanRows = Extract<Awaited<ReturnType<typeof runSetupRequest>>, { action: "scan" }>["rows"];
const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 8 });

export function SetupScanner({ entryRules }: { entryRules: string }) {
  const [text, setText] = useState("");
  const [strategy, setStrategy] = useState<SetupStrategy | null>(null);
  const [instruments, setInstruments] = useState(["EURUSD", "GBPUSD", "USDJPY"]);
  const [rows, setRows] = useState<ScanRows | null>(null);
  const [busy, setBusy] = useState<"compile" | "scan" | null>(null);
  const [error, setError] = useState("");

  function changeText(value: string) {
    setText(value);
    setStrategy(null);
    setRows(null);
    setError("");
  }

  async function interpret() {
    setBusy("compile");
    setError("");
    setStrategy(null);
    setRows(null);
    try {
      const result = await runSetupRequest({ action: "compile", text });
      if (result.action === "compile") setStrategy(result.strategy);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not interpret the strategy.");
    } finally {
      setBusy(null);
    }
  }

  async function scan() {
    if (!strategy) return;
    setBusy("scan");
    setError("");
    setRows(null);
    try {
      const result = await runSetupRequest({ action: "scan", strategy, instruments });
      if (result.action === "scan") setRows(result.rows);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not load market data.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel title="AI Setup Scanner">
      <div className="space-y-5">
        <p className="text-sm text-muted-foreground">
          Describe your entry rules, review the AI interpretation, then scan selected forex pairs.
          Scans use daily{" "}
          <a className="underline" href={ECB_RATES_URL} target="_blank" rel="noreferrer">
            ECB reference rates
          </a>
          .
        </p>
        <div className="space-y-2">
          <label htmlFor="setup-strategy" className="text-sm font-medium">
            Entry strategy
          </label>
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
              <Button
                type="button"
                variant="outline"
                disabled={Boolean(busy)}
                onClick={() => changeText(entryRules.slice(0, 3000))}
              >
                Use my saved entry rules
              </Button>
            )}
            <Button
              type="button"
              disabled={Boolean(busy) || text.trim().length < 12}
              onClick={interpret}
            >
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
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {strategy.rules.map((rule, index) => (
                  <li key={index}>{describeSetupRule(rule)}</li>
                ))}
              </ul>
              {!strategy.rules.length && (
                <p className="text-sm text-muted-foreground">No measurable entry rules found.</p>
              )}
              {strategy.unresolved.length > 0 && (
                <div className="space-y-1 text-sm">
                  <p className="font-medium">Clarify these conditions before scanning</p>
                  <ul className="list-disc pl-5">
                    {strategy.unresolved.map((issue, index) => (
                      <li key={index}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
            <fieldset disabled={Boolean(busy)} className="space-y-3">
              <legend className="text-sm font-medium">Forex pairs</legend>
              <div className="flex flex-wrap gap-2 pt-2">
                {REFERENCE_INSTRUMENTS.map(({ id, label }) => (
                  <label
                    key={id}
                    className="flex items-center gap-2 rounded-md border px-2 py-1 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={instruments.includes(id)}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setInstruments((current) =>
                          checked ? [...current, id] : current.filter((symbol) => symbol !== id),
                        );
                        setRows(null);
                      }}
                    />
                    {label}
                  </label>
                ))}
              </div>
              <Button
                type="button"
                onClick={scan}
                disabled={
                  !strategy.rules.length ||
                  Boolean(strategy.unresolved.length) ||
                  !instruments.length
                }
              >
                {busy === "scan" ? "Scanning…" : "Scan selected pairs"}
              </Button>
            </fieldset>
          </>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {rows && (
          <section aria-live="polite" className="space-y-3">
            <h3 className="font-semibold">
              {rows.filter(({ status }) => status === "match").length} matches across {rows.length}{" "}
              pairs
            </h3>
            {[...rows]
              .sort((a, b) => Number(b.status === "match") - Number(a.status === "match"))
              .map(({ instrument, latest, status, checks }) => (
                <details
                  key={instrument}
                  className="rounded-lg border p-3"
                  open={status === "match" || undefined}
                >
                  <summary className="cursor-pointer text-sm font-medium">
                    {instrument} ·{" "}
                    {status === "unavailable"
                      ? "Data unavailable or outdated"
                      : status === "match"
                        ? "Match"
                        : "No match"}
                    {latest && ` · ${latest.date} · ${number.format(latest.rate)}`}
                  </summary>
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {checks.map(({ label, passed, left, right }, index) => (
                      <li key={index}>
                        {passed === null ? "Unavailable" : passed ? "Pass" : "Fail"} · {label}
                        {left !== null &&
                          right !== null &&
                          ` (${number.format(left)} / ${number.format(right)})`}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
          </section>
        )}
      </div>
    </Panel>
  );
}
