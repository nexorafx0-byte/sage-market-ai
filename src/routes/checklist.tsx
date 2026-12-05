import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, CircleAlert, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { PageHeader, Panel } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/checklist")({
  head: () => ({ meta: [{ title: "Trade Checklist — MARKETMIND" }] }),
  component: TradeChecklist,
});

type Rule = { id: string; label: string; required: boolean };
const storageKey = "mm-trade-checklist-v1";
const examples = ["Entry signal confirmed", "Risk within my limit", "Stop loss and target set"];

function TradeChecklist() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [label, setLabel] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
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
  const passed = required.length > 0 && completed === required.length;
  const decision = !required.length
    ? "Set a required rule"
    : passed
      ? "Setup meets your rules"
      : "Wait — rules missing";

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
              disabled={!checked.length}
              onClick={() => setChecked([])}
            >
              <RotateCcw /> Reset for next trade
            </Button>
          </div>
        </Panel>

        <Panel title="Strategy rules">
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
      </div>
    </>
  );
}
