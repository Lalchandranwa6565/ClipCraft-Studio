import { NextResponse } from "next/server";
import { logCriticalError } from "../../../lib/error-logger";
import { adminFirestore, assertPlatformAvailable, isVerifiedSuperAdmin, verifyFirebaseToken } from "../../../lib/firebase-admin";
import { billingTermMonths, planCatalog, type BillingCurrency, type BillingTerm, type PlanId } from "../../../lib/plan-catalog";
type PaymentProvider = "paypal" | "razorpay";

function providerPlanId(provider: PaymentProvider, plan: PlanId, term: BillingTerm) {
  const suffix = term === "six_month" ? "SIX_MONTH" : term.toUpperCase();
  return process.env[`${provider.toUpperCase()}_${plan.toUpperCase()}_${suffix}_PLAN_ID`] ??
    (term === "monthly" ? process.env[`${provider.toUpperCase()}_${plan.toUpperCase()}_PLAN_ID`] : undefined);
}

function paypalBase() {
  return process.env.PAYPAL_ENV === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
}

async function paypalAccessToken() {
  const client = process.env.PAYPAL_CLIENT_ID;
  const secret = process.env.PAYPAL_CLIENT_SECRET;
  if (!client || !secret) throw new Error("PayPal checkout is not configured.");
  const response = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${client}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("PayPal could not authorize checkout.");
  const result = (await response.json()) as { access_token?: string };
  if (!result.access_token) throw new Error("PayPal returned no access token.");
  return result.access_token;
}

async function verifyPayPalPlan(accessToken: string, planId: string, plan: PlanId, term: BillingTerm) {
  const response = await fetch(`${paypalBase()}/v1/billing/plans/${encodeURIComponent(planId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Could not verify the configured PayPal subscription plan.");
  const result = (await response.json()) as {
    status?: string;
    billing_cycles?: { tenure_type?: string; frequency?: { interval_unit?: string; interval_count?: number }; pricing_scheme?: { fixed_price?: { value?: string; currency_code?: string } } }[];
  };
  const monthlyCycle = result.billing_cycles?.find(
    (cycle) => cycle.tenure_type === "REGULAR",
  );
  const expectedUnit = term === "yearly" ? "YEAR" : "MONTH";
  const expectedInterval = term === "six_month" ? 6 : 1;
  if (
    result.status !== "ACTIVE" ||
    monthlyCycle?.frequency?.interval_unit !== expectedUnit ||
    monthlyCycle.frequency.interval_count !== expectedInterval ||
    monthlyCycle.pricing_scheme?.fixed_price?.currency_code !== "USD" ||
    Number(monthlyCycle.pricing_scheme.fixed_price.value) * 100 !== planCatalog[plan].amountMinor.USD[term]
  ) {
    throw new Error("The configured PayPal plan price and billing interval do not match this option.");
  }
}

async function verifyRazorpayPlan(keyId: string, keySecret: string, planId: string, plan: PlanId, term: BillingTerm) {
  const response = await fetch(`https://api.razorpay.com/v1/plans/${encodeURIComponent(planId)}`, {
    headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Could not verify the configured Razorpay subscription plan.");
  const result = (await response.json()) as { item?: { amount?: number; currency?: string; period?: string; interval?: number } };
  const expectedPeriod = term === "yearly" ? "yearly" : "monthly";
  const expectedInterval = term === "six_month" ? 6 : 1;
  if (
    result.item?.amount !== planCatalog[plan].amountMinor.INR[term] ||
    result.item.currency !== "INR" ||
    result.item.period !== expectedPeriod ||
    result.item.interval !== expectedInterval
  ) {
    throw new Error("The configured Razorpay plan price and billing interval do not match this option.");
  }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseToken(request);
    if (await isVerifiedSuperAdmin(identity)) {
      return NextResponse.json({ error: "Admin Unlimited access does not require checkout." }, { status: 409 });
    }
    const payload = (await request.json()) as { provider?: unknown; plan?: unknown; currency?: unknown; term?: unknown };
    if (
      (payload.provider !== "paypal" && payload.provider !== "razorpay") ||
      (payload.plan !== "starter" && payload.plan !== "pro") ||
      (payload.currency !== "USD" && payload.currency !== "INR") ||
      (payload.term !== "monthly" && payload.term !== "six_month" && payload.term !== "yearly") ||
      (payload.provider === "paypal" && payload.currency !== "USD") ||
      (payload.provider === "razorpay" && payload.currency !== "INR")
    ) {
      return NextResponse.json({ error: "Choose a valid payment provider and plan." }, { status: 400 });
    }

    const provider: PaymentProvider = payload.provider;
    const plan: PlanId = payload.plan;
    const currency: BillingCurrency = payload.currency;
    const term: BillingTerm = payload.term;
    await assertPlatformAvailable(identity);
    const database = adminFirestore();
    const account = await database.collection("users").doc(identity.uid).get();
    const currentPlan = account.get("plan");
    const currentTermEnd = account.get("subscriptionTermEndAt");
    if (
      (currentPlan === "starter" || currentPlan === "pro") &&
      currentTermEnd &&
      typeof currentTermEnd.toDate === "function" &&
      currentTermEnd.toDate().getTime() > Date.now()
    ) {
      return NextResponse.json({ error: "Your current paid term is still active. You can start another plan after it ends." }, { status: 409 });
    }
    const activeSubscriptions = await database.collection("billingSubscriptions")
      .where("uid", "==", identity.uid)
      .limit(10)
      .get();
    if (activeSubscriptions.docs.some((entry) => entry.get("status") === "active")) {
      return NextResponse.json({ error: "You already have an active subscription. Manage it before changing plans." }, { status: 409 });
    }
    const externalPlanId = providerPlanId(provider, plan, term);
    if (!externalPlanId) {
      return NextResponse.json({ error: `${provider === "paypal" ? "PayPal" : "Razorpay"} plan IDs are not configured.` }, { status: 503 });
    }
    const appUrl = process.env.APP_BASE_URL;
    if (!appUrl) throw new Error("APP_BASE_URL must be configured for secure payment redirects.");
    const parsedAppUrl = new URL(appUrl);
    if (parsedAppUrl.protocol !== "https:" && parsedAppUrl.hostname !== "localhost") {
      throw new Error("APP_BASE_URL must use HTTPS.");
    }
    const origin = parsedAppUrl.origin;
    let subscriptionId: string;
    let approvalUrl: string;

    if (provider === "paypal") {
      const accessToken = await paypalAccessToken();
      await verifyPayPalPlan(accessToken, externalPlanId, plan, term);
      const response = await fetch(`${paypalBase()}/v1/billing/subscriptions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          "PayPal-Request-Id": crypto.randomUUID(),
        },
        body: JSON.stringify({
          plan_id: externalPlanId,
          custom_id: identity.uid,
          application_context: {
            brand_name: "ClipCraft Studio",
            user_action: "SUBSCRIBE_NOW",
            return_url: `${origin}/pricing?checkout=complete`,
            cancel_url: `${origin}/pricing?checkout=cancelled`,
          },
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error("PayPal could not create the subscription. Check your plan configuration.");
      const result = (await response.json()) as { id?: string; links?: { rel: string; href: string }[] };
      subscriptionId = result.id ?? "";
      approvalUrl = result.links?.find((link) => link.rel === "approve")?.href ?? "";
    } else {
      const keyId = process.env.RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      if (!keyId || !keySecret) throw new Error("Razorpay checkout is not configured.");
      await verifyRazorpayPlan(keyId, keySecret, externalPlanId, plan, term);
      const months = billingTermMonths[term];
      const response = await fetch("https://api.razorpay.com/v1/subscriptions", {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          plan_id: externalPlanId,
          total_count: Math.floor(1200 / months),
          customer_notify: 1,
          notes: { firebase_uid: identity.uid, clipcraft_plan: plan },
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error("Razorpay could not create the subscription. Check your plan configuration.");
      const result = (await response.json()) as { id?: string; short_url?: string };
      subscriptionId = result.id ?? "";
      approvalUrl = result.short_url ?? "";
    }

    if (!subscriptionId || !approvalUrl) throw new Error("The payment provider returned an incomplete checkout link.");
    const subscriptionRef = database.collection("billingSubscriptions").doc(`${provider}_${subscriptionId}`);
    await subscriptionRef.create({
      uid: identity.uid,
      provider,
      plan,
      currency,
      term,
      termMonths: billingTermMonths[term],
      amountMinor: planCatalog[plan].amountMinor[currency][term],
      creditsPerMonth: planCatalog[plan].creditsPerMonth,
      avatarVideosPerMonth: planCatalog[plan].avatarVideosPerMonth,
      providerPlanId: externalPlanId,
      status: "pending",
      createdAt: new Date().toISOString(),
    });
    return NextResponse.json({ approvalUrl, plan, provider });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start checkout.";
    const status = message.startsWith("Sign in") ? 401
      : message.includes("not configured") || message.includes("maintenance mode") ? 503 : 502;
    if (status >= 500) await logCriticalError(error, { source: "Payment checkout", url: request.url });
    return NextResponse.json({ error: message }, { status });
  }
}
