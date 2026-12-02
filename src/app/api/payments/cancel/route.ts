import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { logCriticalError } from "../../../lib/error-logger";
import { adminFirestore, verifyFirebaseToken } from "../../../lib/firebase-admin";

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseToken(request);
    const { provider, subscriptionId } = (await request.json()) as { provider?: unknown; subscriptionId?: unknown };
    if (
      (provider !== "paypal" && provider !== "razorpay") ||
      typeof subscriptionId !== "string" ||
      !/^[a-zA-Z0-9_-]{4,150}$/.test(subscriptionId)
    ) {
      return NextResponse.json({ error: "Choose a valid subscription to cancel." }, { status: 400 });
    }
    const database = adminFirestore();
    const subscriptionRef = database.collection("billingSubscriptions").doc(`${provider}_${subscriptionId}`);
    const snapshot = await subscriptionRef.get();
    if (!snapshot.exists || snapshot.get("uid") !== identity.uid) {
      return NextResponse.json({ error: "Subscription not found for this account." }, { status: 404 });
    }
    const access = provider === "paypal" ? await cancelPaypal(subscriptionId) : await cancelRazorpay(subscriptionId);
    await subscriptionRef.update({ cancelAtPeriodEnd: true, cancelRequestedAt: FieldValue.serverTimestamp() });
    return NextResponse.json({ message: access });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not cancel this subscription.";
    const status = message.startsWith("Sign in") ? 401 : 502;
    if (status >= 500) await logCriticalError(error, { source: "Subscription cancellation", url: request.url });
    return NextResponse.json({ error: message }, { status });
  }
}

async function cancelPaypal(id: string) {
  const base = process.env.PAYPAL_ENV === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
  const client = process.env.PAYPAL_CLIENT_ID;
  const secret = process.env.PAYPAL_CLIENT_SECRET;
  if (!client || !secret) throw new Error("PayPal checkout is not configured.");
  const tokenResponse = await fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${client}:${secret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!tokenResponse.ok) throw new Error("PayPal could not authorize cancellation.");
  const token = (await tokenResponse.json()) as { access_token: string };
  const response = await fetch(`${base}/v1/billing/subscriptions/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ reason: "Cancelled by subscriber in ClipCraft Studio" }),
  });
  if (!response.ok) throw new Error("PayPal could not cancel this subscription.");
  return "PayPal renewal has been stopped. Your paid access remains available until the current term ends.";
}

async function cancelRazorpay(id: string) {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) throw new Error("Razorpay checkout is not configured.");
  const response = await fetch(`https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString("base64")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ cancel_at_cycle_end: 1 }),
  });
  if (!response.ok) throw new Error("Razorpay could not schedule subscription cancellation.");
  return "Your Razorpay subscription is set to cancel at the end of its billing period.";
}
