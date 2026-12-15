import { hasPaidAccess } from "./paid-access.server";
import { createOpenAI } from "@ai-sdk/openai";
import { streamText, type ModelMessage } from "ai";
import { z } from "zod";

import { createLovableAiGatewayRunIdFetch, getLovableAiGatewayRunId } from "./ai/run-id.server";
import { fetchCalendar, fetchNews } from "./news.server";
import { buildMarketAnalysisSafe } from "./real-market.server";

const MODEL = "openai/gpt-6-astra";

const BodySchema = z.object({
  mode: z.enum(["chat", "event"]),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) }))
    .max(40)
    .default([]),
  event: z
    .object({
      title: z.string(),
      country: z.string(),
      date: z.string(),
      impact: z.string(),
      actual: z.string().optional().default(""),
      previous: z.string().optional().default(""),
    })
    .optional(),
});

async function buildContext(): Promise<string> {
  const [analysis, calendar, news] = await Promise.all([
    buildMarketAnalysisSafe().catch(() => null),
    fetchCalendar().catch(() => []),
    fetchNews().catch(() => []),
  ]);
  const rows = (analysis?.fundament ?? []).map((r) => {
    const factors = (r.factors ?? []).map((f) => `${f.label}=${f.value}`).join(", ");
    return `${r.pair} (${r.category}): score ${r.score.toFixed(1)} ${r.bias}${factors ? ` | ${factors}` : ""}`;
  });
  const cal = calendar
    .filter((e) => e.impact === "High" || e.impact === "Medium")
    .map(
      (e) =>
        `${e.date} ${e.country} ${e.title} [${e.impact}] actual:${e.actual || "-"} previous:${e.previous || "-"}`,
    );
  const heads = news.slice(0, 30).map((n) => `- ${n.title} (${n.source})`);
  return [
    `Now: ${new Date().toISOString()}`,
    `COT report date: ${analysis?.cotReportDate ?? "n/a"}`,
    "## Fundamental scores (-10..+10, real data: CFTC, BIS, World Bank, OECD, Yahoo)",
    ...rows,
    "## Official economic calendar this week (High/Medium)",
    ...cal,
    "## Latest headlines",
    ...heads,
  ].join("\n");
}

function json(status: number, error: string) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export async function handleAi(request: Request): Promise<Response> {
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return json(400, "Invalid request.");
  }

  if (body.mode === "chat") {
    const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return json(401, "Please sign in.");
    if (!(await hasPaidAccess(token))) return json(403, "AI chat requires a paid plan.");
    if (!body.messages.some((message) => message.role === "user" && message.content.trim())) {
      return json(400, "Empty conversation.");
    }
    try {
      const { answerMarketChat } = await import("./market-chat.server");
      return new Response(await answerMarketChat(body.messages), {
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
      });
    } catch (error) {
      console.error("Market chat failed", error);
      return json(503, "Market data is temporarily unavailable.");
    }
  }

  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) return json(500, "AI is not configured.");
  if (!body.event) return json(400, "Missing event.");

  const context = await buildContext();
  const system = `You are MARKETMIND AI, a professional macro & forex analyst. Use ONLY the live data below plus general macro knowledge. Be concise, use short markdown sections and bullet points, name concrete pairs and direction (bullish/bearish). Answer in the user's language. Not financial advice — add one short disclaimer line at the end.\n\n${context}`;

  const e = body.event;
  const messages: ModelMessage[] = [
    {
      role: "user",
      content: `Analyze this economic event: ${e.country} — ${e.title} (${e.impact} impact) at ${e.date}. Actual: ${e.actual || "n/a"}. Previous: ${e.previous || "n/a"}. Explain what it measures and how a stronger or weaker reading could affect relevant markets. Treat missing readings and consensus as unknown.`,
    },
  ];

  const runIdFetch = createLovableAiGatewayRunIdFetch(getLovableAiGatewayRunId(request));
  const provider = createOpenAI({
    baseURL: "https://ai.gateway.lovable.dev/v1",
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: runIdFetch.fetch,
  });

  const result = streamText({
    model: provider.responses(MODEL),
    system,
    messages,
    abortSignal: request.signal,
    providerOptions: {
      openai: {
        forceReasoning: true,
        reasoningEffort: "low",
        reasoningSummary: "auto",
        store: false,
        include: ["reasoning.encrypted_content"],
      },
    },
    onError: ({ error }) => console.error("AI stream error", error),
  });

  return result.toTextStreamResponse();
}
