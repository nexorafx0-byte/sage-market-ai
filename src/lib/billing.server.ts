import { createHmac, timingSafeEqual } from "node:crypto";

import { supabaseAdmin } from "@/integrations/supabase/client.server";

type Plan = "monthly" | "yearly" | "lifetime";
const lifetimeAmount = 199700;
type StripeSubscription = {
  status: string;
  latest_invoice: { status: string; amount_paid: number } | null;
  items: { data: Array<{ price: { id: string }; current_period_end: number }> };
};

function billingConfig() {
  const key = process.env["STRIPE_SECRET_KEY"];
  const monthly = process.env["STRIPE_MONTHLY_PRICE_ID"];
  const yearly = process.env["STRIPE_YEARLY_PRICE_ID"];
  const lifetime = process.env["STRIPE_LIFETIME_PRICE_ID"];
  const origin = process.env["MARKETMIND_ORIGIN"];
  if (!key || !monthly || !yearly || monthly === yearly || !origin) {
    throw new Error("Online payments are not configured.");
  }
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("The billing return address is invalid.");
  }
  return { key, monthly, yearly, lifetime, origin: url.origin };
}

async function stripe<T>(
  path: string,
  params: Record<string, string>,
  method: "GET" | "POST",
  idempotencyKey?: string,
): Promise<T> {
  const { key } = billingConfig();
  const url = new URL(`https://api.stripe.com/v1/${path}`);
  const values = new URLSearchParams(params);
  const headers = new Headers({
    Authorization: `Bearer ${key}`,
    "Stripe-Version": "2025-03-31.basil",
  });
  if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);
  if (method === "GET") url.search = values.toString();
  const response = await fetch(url, {
    method,
    headers,
    body: method === "POST" ? values : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    console.error("Stripe request failed", response.status, response.headers.get("request-id"));
    throw new Error("Billing is temporarily unavailable.");
  }
  return (await response.json()) as T;
}

async function currentCustomer(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("marketmind_memberships")
    .select("stripe_customer_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("Unable to read billing information.");
  return data?.stripe_customer_id ?? null;
}

async function ensureCustomer(userId: string) {
  const existing = await currentCustomer(userId);
  if (existing) return existing;
  const customer = await stripe<{ id: string }>(
    "customers",
    {
      "metadata[marketmind_user_id]": userId,
    },
    "POST",
    `marketmind-customer-${userId}`,
  );
  const { error } = await supabaseAdmin
    .from("marketmind_memberships")
    .upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
  if (error) throw new Error("Unable to save billing information.");
  const linked = await supabaseAdmin
    .from("marketmind_memberships")
    .update({ stripe_customer_id: customer.id })
    .eq("user_id", userId)
    .is("stripe_customer_id", null);
  if (linked.error) throw new Error("Unable to link billing information.");
  const customerId = await currentCustomer(userId);
  if (!customerId) throw new Error("Unable to link billing information.");
  return customerId;
}

async function subscriptions(customer: string) {
  return stripe<{ data: StripeSubscription[] }>(
    "subscriptions",
    {
      customer,
      status: "all",
      limit: "100",
      "expand[0]": "data.latest_invoice",
    },
    "GET",
  );
}

export async function purchasePlan(userId: string, plan: Plan) {
  const config = billingConfig();
  const priceId = config[plan];
  if (!priceId) throw new Error("This plan is not configured for online checkout.");
  const price = await stripe<{
    active: boolean;
    currency: string;
    unit_amount: number;
    recurring: { interval: string; interval_count: number } | null;
  }>(`prices/${encodeURIComponent(priceId)}`, {}, "GET");
  const expected =
    plan === "monthly"
      ? { amount: 7900, period: "month" }
      : plan === "yearly"
        ? { amount: 89900, period: "year" }
        : { amount: lifetimeAmount, period: null };
  if (
    !price.active ||
    price.currency !== "eur" ||
    price.unit_amount !== expected.amount ||
    (expected.period === null
      ? price.recurring !== null
      : price.recurring?.interval !== expected.period || price.recurring?.interval_count !== 1)
  ) {
    throw new Error("This subscription price is not configured correctly.");
  }
  const customer = await ensureCustomer(userId);
  const now = new Date();
  const lease = new Date(now.getTime() + 60_000).toISOString();
  const checkoutMinute = Math.floor(now.getTime() / 60_000);
  const claim = await supabaseAdmin
    .from("marketmind_memberships")
    .update({ checkout_lease_until: lease })
    .eq("user_id", userId)
    .or(`checkout_lease_until.is.null,checkout_lease_until.lt.${now.toISOString()}`)
    .select("user_id")
    .maybeSingle();
  if (claim.error || !claim.data)
    throw new Error("Checkout is already being prepared. Try again shortly.");
  try {
    const active = await subscriptions(customer);
    if (
      active.data.some(
        (subscription) =>
          subscription.status !== "canceled" &&
          subscription.status !== "incomplete_expired" &&
          subscription.items.data.some(
            (item) => item.price.id === config.monthly || item.price.id === config.yearly,
          ),
      )
    )
      return openBillingPortal(userId);

    // Reuse an open Checkout session if a customer double-clicks or returns to Pricing.
    const open = await stripe<{
      data: Array<{ url: string | null; metadata: { marketmind_plan?: string } | null }>;
    }>(
      "checkout/sessions",
      {
        customer,
        status: "open",
        limit: "1",
      },
      "GET",
    );
    const existing = open.data[0]?.url;
    if (existing) {
      if (open.data[0]?.metadata?.marketmind_plan !== plan) {
        throw new Error(
          "A checkout for a different plan is open. Complete it or wait for it to expire.",
        );
      }
      return existing;
    }

    const { url } = await stripe<{ url: string | null }>(
      "checkout/sessions",
      {
        customer,
        mode: plan === "lifetime" ? "payment" : "subscription",
        ...(plan === "lifetime" ? { "payment_method_types[0]": "card" } : {}),
        "metadata[marketmind_plan]": plan,
        expires_at: String((checkoutMinute + 35) * 60),
        "line_items[0][price]": priceId,
        "line_items[0][quantity]": "1",
        success_url: `${config.origin}/cennik?payment=success`,
        cancel_url: `${config.origin}/cennik`,
      },
      "POST",
      `marketmind-checkout-${customer}-${plan}-${checkoutMinute}`,
    );
    if (!url) throw new Error("Checkout is temporarily unavailable.");
    return url;
  } finally {
    const released = await supabaseAdmin
      .from("marketmind_memberships")
      .update({ checkout_lease_until: null })
      .eq("user_id", userId)
      .eq("checkout_lease_until", lease);
    if (released.error) console.warn("Could not release the checkout reservation");
  }
}

export async function openBillingPortal(userId: string) {
  const { origin } = billingConfig();
  const customer = await currentCustomer(userId);
  if (!customer) throw new Error("No billing account exists yet.");
  const { url } = await stripe<{ url: string }>(
    "billing_portal/sessions",
    {
      customer,
      return_url: `${origin}/cennik`,
    },
    "POST",
  );
  return url;
}

async function synchronizeCustomer(customer: string) {
  const checkedAt = new Date().toISOString();
  const membership = await supabaseAdmin
    .from("marketmind_memberships")
    .select("user_id")
    .eq("stripe_customer_id", customer)
    .maybeSingle();
  if (membership.error) throw new Error("Could not check the billing account.");
  if (!membership.data) return;
  const { monthly, yearly } = billingConfig();
  const { data } = await subscriptions(customer);
  let paidUntil = 0;
  for (const subscription of data) {
    if (
      subscription.status !== "active" ||
      subscription.latest_invoice?.status !== "paid" ||
      subscription.latest_invoice.amount_paid <= 0
    )
      continue;
    for (const item of subscription.items.data) {
      if (
        (item.price.id === monthly || item.price.id === yearly) &&
        Number.isFinite(item.current_period_end)
      ) {
        paidUntil = Math.max(paidUntil, item.current_period_end);
      }
    }
  }
  const update = await supabaseAdmin
    .from("marketmind_memberships")
    .update({
      paid_until: paidUntil ? new Date(paidUntil * 1000).toISOString() : null,
      billing_checked_at: checkedAt,
    })
    .eq("user_id", membership.data.user_id)
    .or(`billing_checked_at.is.null,billing_checked_at.lte.${checkedAt}`);
  if (update.error) throw new Error("Could not save subscription access.");
  if (paidUntil > Date.now() / 1000) {
    const consumed = await supabaseAdmin
      .from("marketmind_memberships")
      .update({ trial_ends_at: checkedAt })
      .eq("user_id", membership.data.user_id)
      .eq("billing_checked_at", checkedAt)
      .is("trial_ends_at", null);
    if (consumed.error) throw new Error("Could not reserve the trial for first-time customers.");
  }
}

async function activateLifetime(customer: string, sessionId: string) {
  const { lifetime } = billingConfig();
  if (!lifetime) throw new Error("Lifetime checkout is not configured.");
  const checkout = await stripe<{
    customer: string;
    mode: string;
    payment_status: string;
    currency: string;
    amount_total: number;
    metadata: { marketmind_plan?: string } | null;
    line_items?: { data: Array<{ price: { id: string }; quantity: number }> };
    payment_intent?: {
      id: string;
      status: string;
      latest_charge?: { refunded: boolean; disputed: boolean };
    };
  }>(
    `checkout/sessions/${encodeURIComponent(sessionId)}`,
    {
      "expand[0]": "line_items",
      "expand[1]": "payment_intent.latest_charge",
    },
    "GET",
  );
  const intent = checkout.payment_intent;
  const items = checkout.line_items?.data;
  if (
    checkout.customer !== customer ||
    checkout.mode !== "payment" ||
    checkout.metadata?.marketmind_plan !== "lifetime" ||
    checkout.payment_status !== "paid" ||
    checkout.currency !== "eur" ||
    checkout.amount_total !== lifetimeAmount ||
    items?.length !== 1 ||
    items[0]?.price.id !== lifetime ||
    items[0]?.quantity !== 1 ||
    !intent ||
    intent.status !== "succeeded" ||
    !intent.latest_charge ||
    intent.latest_charge.refunded ||
    intent.latest_charge.disputed
  )
    return;
  const update = await supabaseAdmin
    .from("marketmind_memberships")
    .update({ lifetime_payment_intent: intent.id })
    .eq("stripe_customer_id", customer)
    .is("lifetime_payment_intent", null);
  if (update.error) throw new Error("Could not save lifetime access.");
}

function validSignature(body: string, header: string, secret: string) {
  const parts = header.split(",").map((part) => part.trim());
  const timestamp = parts.find((part) => part.startsWith("t="))?.slice(2);
  if (
    !timestamp ||
    !/^\d+$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
  )
    return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest();
  return parts.some(
    (part) =>
      /^v1=[a-f0-9]{64}$/i.test(part) &&
      timingSafeEqual(expected, Buffer.from(part.slice(3), "hex")),
  );
}

const billingEvents = new Set([
  "checkout.session.completed",
  "invoice.paid",
  "invoice.payment_failed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
]);

export async function handleStripeWebhook(request: Request) {
  const secret = process.env["STRIPE_WEBHOOK_SECRET"];
  if (!secret) return new Response("Billing webhook is not configured.", { status: 503 });
  const body = await request.text();
  if (!validSignature(body, request.headers.get("stripe-signature") ?? "", secret)) {
    return new Response("Invalid Stripe signature.", { status: 400 });
  }
  try {
    const event = JSON.parse(body) as {
      type: string;
      data: {
        object: {
          customer?: string;
          id?: string;
          payment_intent?: string;
          refunded?: boolean;
          metadata?: { marketmind_plan?: string };
        };
      };
    };
    const object = event.data.object;
    if (
      event.type === "charge.refunded" &&
      object.refunded &&
      object.payment_intent?.startsWith("pi_")
    ) {
      const revoked = await supabaseAdmin
        .from("marketmind_memberships")
        .update({ lifetime_payment_intent: null })
        .eq("lifetime_payment_intent", object.payment_intent);
      if (revoked.error) throw new Error("Could not revoke refunded lifetime access.");
      return new Response(null, { status: 204 });
    }
    const customer = event.data.object.customer;
    if (
      billingEvents.has(event.type) &&
      typeof customer === "string" &&
      /^cus_[A-Za-z0-9]+$/.test(customer)
    ) {
      if (
        event.type === "checkout.session.completed" &&
        object.metadata?.marketmind_plan === "lifetime" &&
        object.id?.startsWith("cs_")
      ) {
        await activateLifetime(customer, object.id);
      } else {
        await synchronizeCustomer(customer);
      }
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Could not process Stripe event", error);
    return new Response("Billing update failed.", { status: 500 });
  }
}
