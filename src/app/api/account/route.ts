import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { logCriticalError } from "../../lib/error-logger";
import { adminFirestore, isVerifiedSuperAdmin, refreshMonthlyAllowance, verifyFirebaseToken } from "../../lib/firebase-admin";
import { planCatalog } from "../../lib/plan-catalog";

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseToken(request);
    const isAdmin = await isVerifiedSuperAdmin(identity);
    const database = adminFirestore();
    const accountRef = database.collection("users").doc(identity.uid);
    const settingsRef = database.collection("settings").doc("global");
    const profile = await database.runTransaction(async (transaction) => {
      const [snapshot, settings] = await Promise.all([
        transaction.get(accountRef),
        transaction.get(settingsRef),
      ]);
      if (!snapshot.exists) {
        const freeCredits = settings.get("freeTrialCredits");
        const credits = isAdmin ? Number.MAX_SAFE_INTEGER : Number.isInteger(freeCredits) && freeCredits >= 0 ? freeCredits : 3;
        const initialPlan = isAdmin ? "pro" : "free";
        transaction.create(accountRef, {
          uid: identity.uid,
          email: identity.email ?? "",
          displayName: identity.name ?? "",
          photoURL: identity.picture ?? "",
          credits,
          avatarVideosRemaining: isAdmin ? planCatalog.pro.avatarVideosPerMonth : 0,
          plan: initialPlan,
          ...(isAdmin ? { nextCreditsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) } : {}),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return { credits, avatarVideosRemaining: isAdmin ? planCatalog.pro.avatarVideosPerMonth : 0, plan: initialPlan as "free" | "pro" };
      }
      const data = snapshot.data();
      transaction.update(accountRef, {
        email: identity.email ?? data?.email ?? "",
        displayName: identity.name ?? data?.displayName ?? "",
        photoURL: identity.picture ?? data?.photoURL ?? "",
        updatedAt: FieldValue.serverTimestamp(),
      });
      const refreshed = refreshMonthlyAllowance(transaction, accountRef, data ?? {});
      return {
        credits: refreshed.credits,
        avatarVideosRemaining: refreshed.avatarVideosRemaining,
        plan: data?.planOverride === "free" || data?.planOverride === "starter" || data?.planOverride === "pro"
          ? data.planOverride
          : data?.plan === "starter" || data?.plan === "pro" ? data.plan : "free",
      };
    });
    const subscriptions = isAdmin ? null : await database.collection("billingSubscriptions")
      .where("uid", "==", identity.uid)
      .limit(10)
      .get();
    const subscription = subscriptions?.docs.find((entry) => entry.get("status") === "active")
      ?? (profile.plan !== "free"
        ? subscriptions?.docs.find((entry) => entry.get("status") === "cancelled" && entry.get("cancelAtPeriodEnd") === true)
        : undefined);
    const settings = await settingsRef.get();
    return NextResponse.json({
      ...profile,
      credits: isAdmin ? Number.MAX_SAFE_INTEGER : profile.credits,
      avatarVideosRemaining: isAdmin ? Number.MAX_SAFE_INTEGER : profile.avatarVideosRemaining,
      plan: isAdmin ? "pro" : profile.plan,
      isAdmin,
      maintenanceMode: settings.get("maintenanceMode") === true,
      defaultFreeTrialCredits: Number.isInteger(settings.get("freeTrialCredits")) && settings.get("freeTrialCredits") >= 0 ? settings.get("freeTrialCredits") : 3,
      subscription: subscription ? {
        id: subscription.id.replace(/^(paypal|razorpay)_/, ""),
        provider: subscription.get("provider"),
        cancelAtPeriodEnd: subscription.get("cancelAtPeriodEnd") === true,
      } : null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load your account.";
    const status = message === "Sign in to continue." ? 401 : 503;
    if (status === 503) await logCriticalError(error, { source: "Account initialization", url: request.url });
    return NextResponse.json({ error: message }, { status });
  }
}
