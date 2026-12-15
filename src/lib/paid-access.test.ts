import { describe, it, expect, vi } from "vitest";
import { handlePine } from "./pine.server";
import { handleAi } from "./ai.server";
import { hasPaidAccess } from "./paid-access.server";

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: {
      getUser: async (token: string) => ({
        data: { user: { app_metadata: { plan: token }, user_metadata: { plan: "pro" } } },
        error: null,
      }),
    },
  },
}));
vi.mock("./news.server", () => ({}));
vi.mock("./real-market.server", () => ({}));
vi.mock("./market-chat.server", () => ({ answerMarketChat: async () => "ok" }));
const request = (body: unknown, token = "free") =>
  new Request("https://example.com/", {
    method: "POST",
    headers: token ? { authorization: "Bearer " + token } : {},
    body: JSON.stringify(body),
  });
const chat = { mode: "chat", messages: [{ role: "user", content: "EURUSD" }] };
describe("Paid tools", () => {
  it("rejects guests and untrusted plan labels", async () => {
    expect(await hasPaidAccess()).toBe(false);
    expect(await hasPaidAccess("unknown")).toBe(false);
    expect((await handleAi(request(chat, ""))).status).toBe(401);
    expect((await handleAi(request(chat))).status).toBe(403);
  });
  it.each(["monthly", "yearly", "lifetime", "pro"])("permits %s chat", async (plan) => {
    expect((await handleAi(request(chat, plan))).status).toBe(200);
  });
  it.each(["Create", "Edit", "Fix", "Save", "Mine", "Community", "Delete", "Share", "Hide"])(
    "denies Free Pine %s before database access",
    async (action) => {
      expect((await handlePine(request({ action }))).status).toBe(403);
    },
  );
});
