import "server-only";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import { addUtcMonths, planCatalog, type PlanId } from "./plan-catalog";

export const SUPER_ADMIN_EMAIL = "ranwalalchand9@gmail.com";

// Env vars often hold the PEM on one line with literal "\n" sequences and,
// when pasted from a JSON key file, wrapping quotes. Normalize both.
function normalizePrivateKey(raw: string | undefined) {
  return raw?.trim().replace(/^"|"$/g, "").replace(/\\n/g, "\n");
}

function getAdminApp() {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Firebase Admin credentials are not configured on the server.");
  }
  return getApps().length
    ? getApps()[0]
    : initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
}

export async function verifyFirebaseToken(request: Request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) throw new Error("Sign in to continue.");
  return getAuth(getAdminApp()).verifyIdToken(token);
}

export async function verifyAdminToken(request: Request) {
  const identity = await verifyFirebaseToken(request);
  if (!(await isVerifiedSuperAdmin(identity))) {
    throw new Error("Admin access required.");
  }
  return identity;
}

export async function isVerifiedSuperAdmin(identity: { uid: string; email?: string | null; email_verified?: boolean }) {
  if (identity.email_verified !== true || identity.email?.toLowerCase() !== SUPER_ADMIN_EMAIL) return false;
  const account = await getAuth(getAdminApp()).getUser(identity.uid);
  const tokensValidAfter = Date.parse(account.tokensValidAfterTime ?? "1970-01-01T00:00:00Z");
  return !account.disabled &&
    account.emailVerified &&
    account.email?.toLowerCase() === SUPER_ADMIN_EMAIL &&
    "auth_time" in identity &&
    typeof identity.auth_time === "number" &&
    identity.auth_time * 1000 >= tokensValidAfter;
}

export function adminFirestore() {
  return getFirestore(getAdminApp());
}

export async function getMaintenanceMode() {
  const settings = await adminFirestore().collection("settings").doc("global").get();
  return settings.get("maintenanceMode") === true;
}

export async function assertPlatformAvailable(identity: { uid: string; email?: string | null; email_verified?: boolean }) {
  if (await isVerifiedSuperAdmin(identity)) return;
  if (await getMaintenanceMode()) throw new Error("ClipCraft Studio is temporarily in maintenance mode.");
}

export function refreshMonthlyAllowance(
  transaction: FirebaseFirestore.Transaction,
  accountRef: FirebaseFirestore.DocumentReference,
  data: FirebaseFirestore.DocumentData,
  now = new Date(),
) {
  const currentCredits = typeof data.credits === "number" ? data.credits : 0;
  const currentAvatarVideos = typeof data.avatarVideosRemaining === "number" ? data.avatarVideosRemaining : 0;
  const nextAt = data.nextCreditsAt instanceof Timestamp ? data.nextCreditsAt.toDate() : null;
  const termEndsAt = data.subscriptionTermEndAt instanceof Timestamp ? data.subscriptionTermEndAt.toDate() : null;
  const plan = data.planOverride === "free" || data.planOverride === "starter" || data.planOverride === "pro"
    ? data.planOverride : data.plan;
  const isPaidPlan = plan === "starter" || plan === "pro";
  const adminGrant = data.planOverride === "starter" || data.planOverride === "pro";
  if (isPaidPlan && !adminGrant && termEndsAt !== null && termEndsAt <= now) {
    transaction.update(accountRef, {
      plan: "free",
      credits: 0,
      avatarVideosRemaining: 0,
      nextCreditsAt: FieldValue.delete(),
      subscriptionTermEndAt: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { credits: 0, avatarVideosRemaining: 0 };
  }
  const hasPaidTime = adminGrant || (termEndsAt !== null && termEndsAt > now);
  if (!isPaidPlan || !hasPaidTime || !nextAt || nextAt > now) {
    return { credits: currentCredits, avatarVideosRemaining: currentAvatarVideos };
  }

  const defaultAllowance = planCatalog[plan as PlanId];
  const allowance = {
    creditsPerMonth: Number.isInteger(data.creditsPerMonth) && data.creditsPerMonth > 0
      ? data.creditsPerMonth as number : defaultAllowance.creditsPerMonth,
    avatarVideosPerMonth: Number.isInteger(data.avatarVideosPerMonth) && data.avatarVideosPerMonth >= 0
      ? data.avatarVideosPerMonth as number : defaultAllowance.avatarVideosPerMonth,
  };
  let nextRefresh = nextAt;
  while (nextRefresh <= now) nextRefresh = addUtcMonths(nextRefresh, 1);
  transaction.update(accountRef, {
    credits: allowance.creditsPerMonth,
    avatarVideosRemaining: allowance.avatarVideosPerMonth,
    nextCreditsAt: nextRefresh,
    updatedAt: FieldValue.serverTimestamp(),
  });
  return {
    credits: allowance.creditsPerMonth,
    avatarVideosRemaining: allowance.avatarVideosPerMonth,
  };
}
