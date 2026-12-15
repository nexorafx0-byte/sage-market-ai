import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "@/components/page-shell";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
export const Route = createFileRoute("/indicator-builder")({
  component: Builder,
  head: () => ({
    meta: [
      { title: "AI Indicator Builder — MARKETMIND" },
      {
        name: "description",
        content:
          "Create, edit and fix TradingView Pine Script v6 indicators with AI, then save private versions or share them with the community.",
      },
      { property: "og:title", content: "AI Indicator Builder — MARKETMIND" },
      {
        property: "og:description",
        content: "Build TradingView Pine Script v6 indicators with AI and manage your script library.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});
type Script = { id: string; title: string; code: string; shared: boolean; created_at: string };
const example = `//@version=6
indicator("EMA crossover", overlay=true)
fast = ta.ema(close, input.int(100, "Fast", minval=1))
slow = ta.ema(close, input.int(200, "Slow", minval=1))
plot(fast, "Fast EMA", color.teal, 2)
plot(slow, "Slow EMA", color.orange, 2)
crossed = ta.cross(fast, slow)
alertcondition(crossed and barstate.isconfirmed, "EMA cross", "EMAs crossed at close")`;
const field =
  "w-full rounded-lg border border-border bg-background p-3 text-sm focus:ring-1 focus:ring-primary";
function Builder() {
  const [tab, setTab] = useState("Builder"),
    [items, setItems] = useState<Script[]>([]),
    [title, setTitle] = useState("EMA crossover"),
    [code, setCode] = useState(example),
    [prompt, setPrompt] = useState(""),
    [action, setAction] = useState("Create"),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(""),
    [strategy, setStrategy] = useState(false),
    [advanced, setAdvanced] = useState(false),
    [history, setHistory] = useState<string[]>([]);
  function replace(next: string) {
    setHistory((h) => [code, ...h].slice(0, 20));
    setCode(next);
  }
  async function run(op: string, id?: string) {
    setBusy(true);
    setNote("");
    const list = op === "Mine" || op === "Community";
    if (list) {
      setTab(op);
      setItems([]);
    }
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      if (!token) throw Error("Sign in to generate, save or browse scripts.");
      const res = await fetch("/api/pine", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ action: op, id, title, code, prompt, strategy, advanced }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Request failed.");
      if (list) setItems(data.items);
      else if (data.code) {
        replace(data.code);
        setNote("Draft ready. Verify in TradingView before use.");
      } else if (id)
        setItems((all) =>
          op === "Delete"
            ? all.filter((i) => i.id !== id)
            : all.map((i) => (i.id === id ? { ...i, shared: op === "Share" } : i)),
        );
      else setNote("Saved privately to My Indicators.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader
        title="AI Indicator Builder"
        subtitle="TradingView  /  Pine Script v6"
        actions={
          <Link className="text-sm text-primary" to="/auth">
            Sign in
          </Link>
        }
      />
      <fieldset disabled={busy} className="min-w-0 space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap gap-2">
          {["Builder", "Mine", "Community"].map((t, i) => (
            <Button
              key={t}
              variant={tab === t ? "default" : "outline"}
              onClick={() => {
                setNote("");
                if (i) void run(t);
                else setTab(t);
              }}
            >
              {["Create Indicator", "My Indicators", "Community Indicators"][i]}
            </Button>
          ))}
        </div>
        <div role="status" className="text-sm text-primary">
          {busy ? "Working…" : note}
        </div>
        {tab === "Builder" ? (
          <div className="grid gap-5 xl:grid-cols-[minmax(300px,2fr)_minmax(0,3fr)]">
            <section className="space-y-4 rounded-xl border bg-card p-5">
              <h2 className="font-semibold">Script settings</h2>
              <div className="flex gap-2">
                {["Create", "Edit", "Fix"].map((a) => (
                  <Button
                    key={a}
                    variant={a === action ? "secondary" : "ghost"}
                    aria-pressed={a === action}
                    onClick={() => setAction(a)}
                  >
                    {a}
                  </Button>
                ))}
              </div>
              <label className="block text-sm">
                {action === "Fix"
                  ? "TradingView error"
                  : action === "Edit"
                    ? "Changes to the editor code"
                    : "Describe a new indicator"}
                <textarea
                  className={field + " mt-2"}
                  rows={6}
                  value={prompt}
                  maxLength={2500}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    action === "Create"
                      ? "Plot EMA 100 and 200. Alert when they cross at candle close."
                      : "Paste the error or describe your changes."
                  }
                />
              </label>
              <label className="block text-sm">
                <input
                  type="checkbox"
                  checked={strategy}
                  onChange={(e) => setStrategy(e.target.checked)}
                />{" "}
                Strategy · PRO
              </label>
              <label className="block text-sm">
                <input
                  type="checkbox"
                  checked={advanced}
                  onChange={(e) => setAdvanced(e.target.checked)}
                />{" "}
                Dynamic alerts · PRO
              </label>
              <Button
                className="w-full"
                disabled={!prompt.trim() || (action !== "Create" && !code.trim())}
                onClick={() => run(action)}
              >
                {action} Pine Script
              </Button>
              <p className="text-xs leading-5 text-muted-foreground">
                Free per month · 2 creations, 3 edits and 3 fixes. Save 2 scripts. Each AI attempt
                uses one request. Edits and fixes send the editor code to AI.
              </p>
            </section>
            <section className="min-w-0 space-y-3 rounded-xl border bg-card p-5">
              <input
                aria-label="Script name"
                className={field}
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <textarea
                aria-label="Pine Script v6"
                className={field + " min-h-80 font-mono text-xs leading-6"}
                wrap="off"
                spellCheck={false}
                value={code}
                maxLength={24000}
                onChange={(e) => setCode(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!code}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(code);
                      setNote("Copied to clipboard.");
                    } catch {
                      setNote("Select the code and copy manually.");
                    }
                  }}
                >
                  Copy code
                </Button>
                <Button
                  variant="outline"
                  disabled={!title.trim() || !code.trim()}
                  onClick={() => run("Save")}
                >
                  Save version
                </Button>
                <Button
                  variant="ghost"
                  disabled={!history.length}
                  onClick={() => {
                    setCode(history[0]);
                    setHistory(history.slice(1));
                  }}
                >
                  Previous code
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">
                Paste into the{" "}
                <a
                  className="text-primary"
                  href="https://www.tradingview.com/chart/"
                  target="_blank"
                  rel="noreferrer"
                >
                  TradingView Pine Editor
                </a>{" "}
                and select Add to chart. Check compilation and behavior there.
              </p>
            </section>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {!items.length && !busy && !note && <p>No scripts yet.</p>}
            {items.map((i) => (
              <article key={i.id} className="min-w-0 space-y-3 rounded-xl border bg-card p-5">
                <h2 className="break-words font-semibold">{i.title}</h2>
                <p className="text-xs text-muted-foreground">
                  {new Date(i.created_at).toLocaleString()} · {i.shared ? "Public" : "Private"}
                </p>
                <pre className="max-h-44 overflow-auto text-xs">{i.code}</pre>
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={() => {
                      replace(i.code);
                      setTitle(i.title);
                      setTab("Builder");
                      setAction("Edit");
                      setStrategy(/^strategy\s*\(/m.test(i.code));
                      setPrompt("");
                    }}
                  >
                    Open copy
                  </Button>
                  {tab === "Mine" && (
                    <>
                      <Button
                        variant="outline"
                        onClick={() => {
                          if (
                            i.shared ||
                            confirm("Publish the complete source code to the community?")
                          )
                            void run(i.shared ? "Hide" : "Share", i.id);
                        }}
                      >
                        {i.shared ? "Unpublish" : "Publish"}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          if (confirm("Delete this saved version?")) void run("Delete", i.id);
                        }}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </fieldset>
    </>
  );
}
