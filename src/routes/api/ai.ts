import { createFileRoute } from "@tanstack/react-router";

import { handleAi } from "@/lib/ai.server";

async function handleProtectedAi(request: Request) {
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return Response.json({ error: "Sign in to MARKETMIND." }, { status: 401 });
  }
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key)
    return Response.json({ error: "Access verification is unavailable." }, { status: 503 });

  try {
    const access = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/marketmind_has_access`, {
      method: "POST",
      headers: { apikey: key, Authorization: authorization, "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(5_000),
    });
    if (!access.ok || (await access.json()) !== true) {
      return Response.json(
        { error: "An active trial or subscription is required." },
        { status: 403 },
      );
    }
  } catch {
    return Response.json({ error: "Access verification is unavailable." }, { status: 503 });
  }
  return handleAi(request);
}

export const Route = createFileRoute("/api/ai")({
  server: { handlers: { POST: ({ request }) => handleProtectedAi(request) } },
});
