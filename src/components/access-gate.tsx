import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getAccessStatus } from "@/lib/access.functions";

export function useMarketmindAccess() {
  const [session, setSession] = useState<Session | null | undefined>();
  const queryClient = useQueryClient();
  useEffect(() => {
    let identity: string | null | undefined;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      const nextId = next?.user.id ?? null;
      if (identity !== undefined && identity !== nextId) queryClient.clear();
      identity = nextId;
      setSession(next);
    });
    return () => subscription.unsubscribe();
  }, [queryClient]);
  const status = useQuery({
    queryKey: ["marketmind-access", session?.user.id],
    queryFn: () => getAccessStatus(),
    enabled: Boolean(session),
    refetchInterval: 15_000,
    refetchOnWindowFocus: "always",
    retry: 1,
  });
  return { session, status };
}

export function MarketmindAccessGate({ children }: { children: ReactNode }) {
  const { session, status } = useMarketmindAccess();
  const [, setExpired] = useState(0);
  const end =
    status.data?.kind === "paid"
      ? status.data.paidUntil
      : status.data?.kind === "trial"
        ? status.data.trialEndsAt
        : null;
  useEffect(() => {
    if (!end) return;
    const remaining = Date.parse(end) - Date.now();
    // The status query also refreshes periodically. Use a timer near expiry
    // so the open page locks even if no user action occurs at that moment.
    if (remaining <= 0 || remaining > 2_147_483_647) return;
    const timer = setTimeout(() => setExpired((value) => value + 1), remaining);
    return () => clearTimeout(timer);
  }, [end]);

  const allowed =
    session &&
    !status.isError &&
    (status.data?.kind === "owner" || status.data?.kind === "lifetime" || (end && Date.parse(end) > Date.now()));
  if (allowed) return children;

  const checking = session === undefined || (session && status.isPending);
  const title = checking
    ? "Checking access…"
    : !session
      ? "Sign in to MARKETMIND"
      : status.isError
        ? "Access could not be verified"
        : status.data?.kind === "eligible"
          ? "Start your free month"
          : "Choose a plan to continue";
  return (
    <main className="flex min-h-[70vh] items-center justify-center p-4">
      <section className="w-full max-w-md rounded-xl border border-border bg-card p-6">
        <h1 className="text-xl font-semibold">{title}</h1>
        {!checking && (
          <div className="mt-4 flex flex-wrap gap-2">
            {session ? (
              <>
                {status.isError && <Button onClick={() => void status.refetch()}>Retry</Button>}
                <Button asChild>
                  <Link to="/cennik">See plans</Link>
                </Button>
                <Button variant="outline" onClick={() => void supabase.auth.signOut()}>
                  Sign out
                </Button>
              </>
            ) : (
              <Button asChild>
                <Link to="/auth">Sign in</Link>
              </Button>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
