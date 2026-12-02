import { createHmac, timingSafeEqual } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { logCriticalError } from "../../../lib/error-logger";
import { adminFirestore } from "../../../lib/firebase-admin";
import { addUtcMonths, planCatalog } from "../../../lib/plan-catalog";

type RazorpayEvent = {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; subscription_id?: string; status?: string; amount?: number; currency?: string } };
    subscription?: { entity?: { id?: string; status?: string } };
  };
};

function validSignature(body: string, signature: string, secret: string) {
  const expected = createHmac("sha256", secret).update(body).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, "hex");
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    const error = new Error("RAZORPAY_WEBHOOK_SECRET is not configured.");
    await logCriticalError(error, { source: "Razorpay webhook configuration", url: request.url });
    return NextResponse.json({ error: "Razorpay webhook is not configured." }, { status: 503 });
  }
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  if (!validSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: "Invalid Razorpay webhook signature." }, { status: 401 });
  }
  let event: RazorpayEvent;
  try {
    event = JSON.parse(rawBody) as RazorpayEvent;
  } catch {
    return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  }
  if (event.event === "subscription.cancelled") {
    const subscriptionId = event.payload?.subscription?.entity?.id;
    if (!subscriptionId) return NextResponse.json({ error: "Subscription ID is missing." }, { status: 400 });
    try {
      const database = adminFirestore();
      const billingRef = database.collection("billingSubscriptions").doc(`razorpay_${subscriptionId}`);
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
    } catch (error) {
      console.error("Razorpay cancellation webhook could not be applied.", error);
      await logCriticalError(error, { source: "Razorpay cancellation webhook", url: request.url });
      return NextResponse.json({ error: "Could not apply the verified cancellation." }, { status: 500 });
    }
  }
  if (event.event !== "subscription.charged") return NextResponse.json({ received: true });

  const subscription = event.payload?.subscription?.entity;
  const payment = event.payload?.payment?.entity;
  const subscriptionId = subscription?.id ?? payment?.subscription_id;
  const paymentId = payment?.id;
  if (!subscriptionId || !paymentId || payment?.status !== "captured") {
    return NextResponse.json({ error: "Captured subscription payment details are missing." }, { status: 400 });
  }

  try {
    const database = adminFirestore();
    const billingRef = database.collection("billingSubscriptions").doc(`razorpay_${subscriptionId}`);
    const paymentRef = database.collection("billingPayments").doc(`razorpay_${paymentId}`);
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
      const expectedAmount = billing.get("amountMinor");
      const expectedCurrency = billing.get("currency");
      if (
        !Number.isInteger(expectedAmount) ||
        payment?.amount !== expectedAmount ||
        payment.currency !== expectedCurrency ||
        payment.currency !== "INR"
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
        provider: "razorpay",
        subscriptionId,
        credits: creditsPerMonth,
        amountMinor: payment.amount,
        currency: payment.currency,
        createdAt: FieldValue.serverTimestamp(),
      });
      transaction.update(billingRef, {
        status: subscription?.status ?? "active",
        lastPaymentAt: FieldValue.serverTimestamp(),
      });
    });
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Razorpay payment webhook could not be applied.", error);
    await logCriticalError(error, { source: "Razorpay payment webhook", url: request.url });
    return NextResponse.json({ error: "Could not apply the verified payment." }, { status: 500 });
  }
}
