import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { logCriticalError } from "../../../lib/error-logger";
import { adminFirestore } from "../../../lib/firebase-admin";
import { addUtcMonths, planCatalog } from "../../../lib/plan-catalog";

type PayPalEvent = {
  id?: string;
  event_type?: string;
  resource?: {
    id?: string;
    billing_agreement_id?: string;
    subscription_id?: string;
    status?: string;
    amount?: { value?: string; currency_code?: string };
  };
};

function paypalBase() {
  return process.env.PAYPAL_ENV === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
}

async function verifyWebhook(request: Request, body: unknown) {
  const client = process.env.PAYPAL_CLIENT_ID;
  const secret = process.env.PAYPAL_CLIENT_SECRET;
  const webhookId = process.env.PAYPAL_WEBHOOK_ID;
  if (!client || !secret || !webhookId) throw new Error("PayPal webhook credentials are not configured.");
  const tokenResponse = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${client}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(15_000),
  });
  if (!tokenResponse.ok) throw new Error("Could not verify PayPal webhook.");
  const token = (await tokenResponse.json()) as { access_token?: string };
  const transmission = {
    auth_algo: request.headers.get("paypal-auth-algo"),
    cert_url: request.headers.get("paypal-cert-url"),
    transmission_id: request.headers.get("paypal-transmission-id"),
    transmission_sig: request.headers.get("paypal-transmission-sig"),
    transmission_time: request.headers.get("paypal-transmission-time"),
    webhook_id: webhookId,
    webhook_event: body,
  };
  if (Object.values(transmission).some((value) => !value)) throw new Error("PayPal webhook headers are incomplete.");
  const response = await fetch(`${paypalBase()}/v1/notifications/verify-webhook-signature`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify(transmission),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) return false;
  const result = (await response.json()) as { verification_status?: string };
  return result.verification_status === "SUCCESS";
}

export async function POST(request: Request) {
  let event: PayPalEvent;
  try {
    event = (await request.json()) as PayPalEvent;
  } catch {
    return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  }

  const isPayment = event.event_type === "BILLING.SUBSCRIPTION.PAYMENT.COMPLETED";
  const isCancellation = ["BILLING.SUBSCRIPTION.CANCELLED", "BILLING.SUBSCRIPTION.SUSPENDED", "BILLING.SUBSCRIPTION.EXPIRED"].includes(event.event_type ?? "");

  try {
    if (!(await verifyWebhook(request, event))) {
      return NextResponse.json({ error: "Invalid PayPal webhook signature." }, { status: 401 });
    }
    if (!isPayment && !isCancellation) return NextResponse.json({ received: true });
    if (isCancellation) {
      const subscriptionId = event.resource?.id;
      if (!subscriptionId) return NextResponse.json({ error: "Subscription ID is missing." }, { status: 400 });
      const database = adminFirestore();
      const billingRef = database.collection("billingSubscriptions").doc(`paypal_${subscriptionId}`);
      await database.runTransaction(async (transaction) => {
        const billing = await transaction.get(billingRef);
        if (!billing.exists) return;
        transaction.update(billingRef, {
          status: "cancelled",
          cancelAtPeriodEnd: true,
          cancelledAt: FieldValue.serverTimestamp(),
        });
      });
      return NextResponse.json({ received: true });
    }
    const subscriptionId = event.resource?.billing_agreement_id ?? event.resource?.subscription_id;
    const paymentId = event.resource?.id;
    if (!subscriptionId || !paymentId) {
      return NextResponse.json({ error: "PayPal payment details are missing." }, { status: 400 });
    }
    const database = adminFirestore();
    const billingRef = database.collection("billingSubscriptions").doc(`paypal_${subscriptionId}`);
    const paymentRef = database.collection("billingPayments").doc(`paypal_${paymentId}`);
    await database.runTransaction(async (transaction) => {
      const [billing, existingPayment] = await Promise.all([
        transaction.get(billingRef),
        transaction.get(paymentRef),
      ]);
      if (!billing.exists) throw new Error("Subscription record not found.");
      if (existingPayment.exists) return;
      const uid = billing.get("uid") as string;
      const plan = billing.get("plan") as keyof typeof planCatalog;
      const creditsPerMonth = (billing.get("creditsPerMonth") as number | undefined)
        ?? (billing.get("creditsPerCycle") as number | undefined)
        ?? planCatalog[plan]?.creditsPerMonth;
      const avatarVideosPerMonth = (billing.get("avatarVideosPerMonth") as number | undefined) ?? planCatalog[plan]?.avatarVideosPerMonth ?? 0;
      const termMonths = (billing.get("termMonths") as number | undefined) ?? 1;
      const amountMinor = event.resource?.amount?.value ? Math.round(Number(event.resource.amount.value) * 100) : null;
      const currency = event.resource?.amount?.currency_code;
      const expectedAmount = billing.get("amountMinor");
      const expectedCurrency = billing.get("currency");
      if (
        !Number.isInteger(expectedAmount) ||
        amountMinor !== expectedAmount ||
        currency !== expectedCurrency ||
        currency !== "USD"
      ) {
        throw new Error("Payment amount or currency does not match the configured subscription.");
      }
      const accountRef = database.collection("users").doc(uid);
      const account = await transaction.get(accountRef);
      if (!account.exists || !Number.isInteger(creditsPerMonth) || creditsPerMonth < 1 || !Number.isInteger(termMonths) || termMonths < 1) {
        throw new Error("Account or credit plan is invalid.");
      }
      const paidAt = new Date();
      transaction.update(accountRef, {
        credits: creditsPerMonth,
        avatarVideosRemaining: avatarVideosPerMonth,
        creditsPerMonth,
        avatarVideosPerMonth,
        plan,
        nextCreditsAt: addUtcMonths(paidAt, 1),
        subscriptionTermEndAt: addUtcMonths(paidAt, termMonths),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.create(paymentRef, {
        uid,
        provider: "paypal",
        subscriptionId,
        credits: creditsPerMonth,
        amountMinor,
        currency,
        createdAt: FieldValue.serverTimestamp(),
      });
      transaction.update(billingRef, { status: "active", lastPaymentAt: FieldValue.serverTimestamp() });
    });
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("PayPal payment webhook could not be applied.", error);
    await logCriticalError(error, { source: "PayPal payment webhook", url: request.url });
    return NextResponse.json({ error: "Could not apply the verified payment." }, { status: 500 });
  }
}
