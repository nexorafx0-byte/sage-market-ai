import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { analysisLimit } from "@/lib/analysis-limit.functions";

export function useAnalysisLimit(close: () => void) {
  const request = useServerFn(analysisLimit);
  const [left, setLeft] = useState<number | null | "guest" | "error">();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const version = useRef(0);
  const reset = useRef(close);
  reset.current = close;
  const check = useRef(request);
  check.current = request;
  useEffect(() => {
    let account: string | undefined;
    function refresh() {
      if (pending.current) return;
      const id = ++version.current;
      void supabase.auth
        .getSession()
        .then(async ({ data: { session } }) => {
          if (id !== version.current) return;
          if (!session) {
            setLeft("guest");
            return;
          }
          const result = await check.current({
            data: { token: session.access_token, open: false },
          });
          if (id === version.current) setLeft(result.remaining);
        })
        .catch(() => {
          if (id === version.current) setLeft("error");
        });
    }
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_, session) => {
      if (account !== session?.user.id) {
        account = session?.user.id;
        version.current++;
        reset.current();
        setLeft(session ? undefined : "guest");
        setTimeout(refresh, 0);
      }
    });
    refresh();
    window.addEventListener("focus", refresh);
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, 60000);
    return () => {
      version.current++;
      subscription.unsubscribe();
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, []);
  async function openDetail(show: () => void) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    const id = ++version.current;
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (id !== version.current) return;
      if (!session) {
        setLeft("guest");
        toast.info("Sign in to open instrument details.");
        return;
      }
      const result = await request({ data: { token: session.access_token, open: true } });
      if (id !== version.current) return;
      setLeft(result.remaining);
      if (result.allowed) show();
      else toast.info("Daily limit reached. Try again after midnight in Bratislava or upgrade.");
    } catch {
      toast.error("Could not verify access. Please try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const limitNotice =
    left === null ? null : (
      <div
        role="status"
        className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border bg-card px-4 py-3 text-sm"
      >
        {busy ? (
          "Checking access…"
        ) : left === "guest" ? (
          <Link className="text-primary underline" to="/auth">
            Sign in to open instruments · 3 per day on Free
          </Link>
        ) : left === "error" ? (
          "Daily usage unavailable. Try opening again."
        ) : left === undefined ? (
          "Checking daily usage…"
        ) : (
          <>
            <strong>Free · {left} / 3 opens left today</strong>
            <span className="text-muted-foreground">
              Reopening counts. Resets at midnight (Bratislava).
            </span>
            {left === 0 && (
              <Link className="font-medium text-primary underline" to="/cennik">
                Upgrade for unlimited access
              </Link>
            )}
          </>
        )}
      </div>
    );
  return { openDetail, limitNotice };
}
