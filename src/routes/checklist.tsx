import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, CircleAlert, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { SetupScanner } from "@/components/setup-scanner";
import { PageHeader, Panel } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/checklist")({
  head: () => ({ meta: [{ title: "Trade Checklist — MARKETMIND" }] }),
  component: TradeChecklist,
});

type Rule = { id: string; label: string; required: boolean };
const storageKey = "mm-trade-checklist-v1";
const examples = ["Entry signal confirmed", "Risk within my limit", "Stop loss and target set"];

const planKey = "mm-trade-strategy-plan-v1";
const planFields = [
  { key: "name", label: "Strategy name", placeholder: "e.g. H4 supply and demand" },
  { key: "entry", label: "Entry rules", placeholder: "What needs to happen before you enter?" },
  {
    key: "exit",
    label: "Exit rules",
    placeholder: "Where do you place your stop and take profit?",
  },
  {
    key: "notes",
    label: "Other rules",
    placeholder: "Markets, timeframes, sessions or when to skip a trade",
  },
] as const;
const emptyPlan = { name: "", entry: "", exit: "", notes: "", riskLimit: "" };
const percent = (text: string) => {
  const value = Number(text.trim().replace(",", "."));
  return /^\d+(?:[.,]\d+)?$/.test(text.trim()) && value > 0 && value <= 100 ? value : null;
};

function TradeChecklist() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [label, setLabel] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [plan, setPlan] = useState(emptyPlan);
  const [savedPlan, setSavedPlan] = useState(emptyPlan);
  const [planReady, setPlanReady] = useState(false);
  const [planMessage, setPlanMessage] = useState("");
  const [tradeRisk, setTradeRisk] = useState("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (
        !Array.isArray(stored) ||
        stored.some(
          (rule) =>
            !rule ||
            typeof rule.id !== "string" ||
            typeof rule.label !== "string" ||
            typeof rule.required !== "boolean",
        )
      )
        throw new Error("Invalid checklist");
      setRules(stored);
      setReady(true);
    } catch {
      setError("The saved checklist could not be opened.");
    }
  }, []);

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(planKey) ?? "null");
      if (raw !== null) {
        const keys = Object.keys(emptyPlan) as (keyof typeof emptyPlan)[];
        if (!keys.every((key) => typeof raw[key] === "string")) throw new Error("Invalid strategy");
        setPlan(raw);
        setSavedPlan(raw);
      }
      setPlanReady(true);
    } catch {
      setPlanMessage("The saved strategy could not be opened.");
    }
  }, []);

  function savePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!planReady) return;
    if (plan.riskLimit.trim() && percent(plan.riskLimit) === null) {
      setPlanMessage("Enter a risk limit greater than 0% and up to 100%, or leave it blank.");
      return;
    }
    try {
      localStorage.setItem(planKey, JSON.stringify(plan));
      setSavedPlan(plan);
      setPlanMessage("Strategy saved.");
    } catch {
      setPlanMessage("The strategy could not be saved in this browser.");
    }
  }

  function save(next: Rule[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setRules(next);
      setError("");
      return true;
    } catch {
      setError("Changes could not be saved in this browser.");
      return false;
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = label.trim();
    if (!text || !ready) return;
    const next = editing
      ? rules.map((rule) => (rule.id === editing ? { ...rule, label: text } : rule))
      : [...rules, { id: crypto.randomUUID(), label: text, required: true }];
    if (!save(next)) return;
    if (editing) setChecked((current) => current.filter((id) => id !== editing));
    setEditing(null);
    setLabel("");
  }

  const required = rules.filter((rule) => rule.required);
  const completed = required.filter((rule) => checked.includes(rule.id)).length;
  const riskLimit = percent(savedPlan.riskLimit);
  const plannedRisk = percent(tradeRisk);
  const riskMet = riskLimit === null || (plannedRisk !== null && plannedRisk <= riskLimit);
  const passed =
    (required.length > 0 || riskLimit !== null) && completed === required.length && riskMet;
  const decision = passed
    ? "Setup meets your rules"
    : riskLimit !== null && plannedRisk !== null && plannedRisk > riskLimit
      ? "Wait — risk exceeds your limit"
      : completed !== required.length
        ? "Wait — rules missing"
        : riskLimit !== null
          ? "Wait — enter planned risk"
          : "Set a required rule or risk limit";

  return (
    <>
      <PageHeader
        title="Trade Checklist"
        subtitle="Check a setup against your own strategy before entering."
      />
      <div className="mx-auto grid max-w-6xl gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel title="Check this trade">
          <div className="space-y-4">
            <div
              className="rounded-lg border border-border bg-background/60 p-4"
              aria-live="polite"
            >
              <div
                className={`flex items-center gap-2 font-semibold ${passed ? "text-success" : "text-foreground"}`}
              >
                {passed ? <CheckCircle2 className="size-5" /> : <CircleAlert className="size-5" />}
                {ready ? decision : "Checklist unavailable"}
              </div>
              {required.length > 0 && (
                <>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {completed} / {required.length} required rules met
                  </p>
                  <progress
                    aria-label="Required rules completed"
                    value={completed}
                    max={required.length}
                    className="mt-2 h-2 w-full accent-primary"
                  />
                </>
              )}
            </div>
            {riskLimit !== null && (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <label htmlFor="trade-risk" className="text-sm font-medium">
                  Planned risk on this trade (%)
                </label>
                <Input
                  id="trade-risk"
                  inputMode="decimal"
                  value={tradeRisk}
                  onChange={(event) => setTradeRisk(event.target.value)}
                  placeholder="e.g. 0.5"
                />
                <p className="text-xs text-muted-foreground">
                  Your maximum risk per trade is {riskLimit}% of account equity.
                </p>
              </div>
            )}
            {rules.length > 0 ? (
              <ul className="space-y-2">
                {rules.map((rule) => (
                  <li key={rule.id}>
                    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 hover:bg-secondary/60">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 accent-primary"
                        checked={checked.includes(rule.id)}
                        onChange={(event) => {
                          const active = event.target.checked;
                          setChecked((current) =>
                            active ? [...current, rule.id] : current.filter((id) => id !== rule.id),
                          );
                        }}
                      />
                      <span className="min-w-0 flex-1 break-words text-sm">{rule.label}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {rule.required ? "Required" : "Optional"}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Add the first rule from your strategy to start checking trades.
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={!checked.length && !tradeRisk}
              onClick={() => {
                setChecked([]);
                setTradeRisk("");
              }}
            >
              <RotateCcw /> Reset for next trade
            </Button>
          </div>
        </Panel>

        <Panel title="My strategy" className="lg:col-span-2 lg:row-start-2">
          <form onSubmit={savePlan} className="space-y-4">
            <fieldset disabled={!planReady} className="grid gap-4 sm:grid-cols-2">
              {planFields.map(({ key, label, placeholder }) => (
                <label key={key} className="block space-y-1 text-sm font-medium">
                  <span>{label}</span>
                  {key === "name" ? (
                    <Input
                      value={plan[key]}
                      maxLength={100}
                      placeholder={placeholder}
                      onChange={(event) => setPlan({ ...plan, [key]: event.target.value })}
                    />
                  ) : (
                    <Textarea
                      value={plan[key]}
                      maxLength={2000}
                      placeholder={placeholder}
                      onChange={(event) => setPlan({ ...plan, [key]: event.target.value })}
                    />
                  )}
                </label>
              ))}
              <label className="block space-y-1 text-sm font-medium">
                <span>Maximum risk per trade (%)</span>
                <Input
                  value={plan.riskLimit}
                  maxLength={12}
                  inputMode="decimal"
                  placeholder="e.g. 0.5"
                  onChange={(event) => setPlan({ ...plan, riskLimit: event.target.value })}
                />
                <span className="block text-xs font-normal text-muted-foreground">
                  Percentage of account equity. Leave blank to skip the risk check.
                </span>
              </label>
            </fieldset>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={!planReady}>
                Save strategy
              </Button>
              <p className="text-sm text-muted-foreground" role="status">
                {planMessage}
              </p>
            </div>
          </form>
        </Panel>
        <Panel title="Strategy rules" className="lg:col-start-2 lg:row-start-1">
          <div className="space-y-4">
            <form onSubmit={submit} className="space-y-2">
              <label htmlFor="rule-name" className="text-sm font-medium">
                {editing ? "Edit rule" : "New rule"}
              </label>
              <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                <Input
                  id="rule-name"
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  placeholder="e.g. H4 trend supports this entry"
                  maxLength={140}
                  disabled={!ready}
                />
                <Button type="submit" disabled={!ready || !label.trim()}>
                  {editing ? (
                    "Save edit"
                  ) : (
                    <>
                      <Plus /> Add rule
                    </>
                  )}
                </Button>
                {editing && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setEditing(null);
                      setLabel("");
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </form>
            {!rules.length && ready && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Add an example and make it your own.
                </p>
                <div className="flex flex-wrap gap-2">
                  {examples.map((example) => (
                    <Button
                      key={example}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setLabel(example)}
                    >
                      {example}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <ul className="space-y-2">
              {rules.map((rule) => (
                <li
                  key={rule.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2"
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 break-words px-1 text-left text-sm hover:underline"
                    onClick={() => {
                      setEditing(rule.id);
                      setLabel(rule.label);
                      document.getElementById("rule-name")?.focus();
                    }}
                  >
                    {rule.label}
                  </button>
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={rule.required}
                      aria-label={`Require ${rule.label}`}
                      onChange={(event) => {
                        const required = event.target.checked;
                        save(
                          rules.map((item) => (item.id === rule.id ? { ...item, required } : item)),
                        );
                      }}
                    />
                    Required
                  </label>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${rule.label}`}
                    onClick={() => {
                      if (!save(rules.filter(({ id }) => id !== rule.id))) return;
                      setChecked((current) => current.filter((id) => id !== rule.id));
                      if (editing === rule.id) {
                        setEditing(null);
                        setLabel("");
                      }
                    }}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Rules are saved in this browser. Checkmarks reset for each new trade.
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </Panel>
        <div className="lg:col-span-2">
          <SetupScanner entryRules={savedPlan.entry} />
        </div>
      </div>
    </>
  );
}
