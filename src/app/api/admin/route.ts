import { AggregateField, FieldPath, FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { logCriticalError } from "../../lib/error-logger";
import { addUtcMonths, planCatalog } from "../../lib/plan-catalog";
import { adminFirestore, verifyAdminToken } from "../../lib/firebase-admin";

const userPageSize = 50;

function isPlan(value: unknown): value is "free" | "starter" | "pro" {
  return value === "free" || value === "starter" || value === "pro";
}

export async function GET(request: Request) {
  try {
    const identity = await verifyAdminToken(request);
    const database = adminFirestore();
    const cursor = new URL(request.url).searchParams.get("cursor");
    if (cursor && !/^[a-zA-Z0-9_-]{1,150}$/.test(cursor)) {
      return NextResponse.json({ error: "Invalid user page cursor." }, { status: 400 });
    }

    const usersQuery = database.collection("users")
      .orderBy(FieldPath.documentId())
      .limit(userPageSize + 1);
    const [usersCount, videosCount, subscribersCount, usdRevenue, inrRevenue, settings, usersPage, errorLogs] = await Promise.all([
      database.collection("users").count().get(),
      database.collectionGroup("exports").count().get(),
      database.collection("billingSubscriptions").where("status", "==", "active").count().get(),
      database.collection("billingPayments").where("currency", "==", "USD")
        .aggregate({ total: AggregateField.sum("amountMinor") }).get(),
      database.collection("billingPayments").where("currency", "==", "INR")
        .aggregate({ total: AggregateField.sum("amountMinor") }).get(),
      database.collection("settings").doc("global").get(),
      (cursor ? usersQuery.startAfter(cursor) : usersQuery).get(),
      database.collection("error_logs").orderBy("lastSeenAt", "desc").limit(15).get(),
    ]);

    const pageDocs = usersPage.docs.slice(0, userPageSize);
    const users = pageDocs.map((snapshot) => ({
      uid: snapshot.id,
      email: String(snapshot.get("email") ?? ""),
      displayName: String(snapshot.get("displayName") ?? ""),
      plan: isPlan(snapshot.get("planOverride")) ? snapshot.get("planOverride") : isPlan(snapshot.get("plan")) ? snapshot.get("plan") : "free",
      credits: typeof snapshot.get("credits") === "number" ? snapshot.get("credits") as number : 0,
      avatarVideosRemaining: typeof snapshot.get("avatarVideosRemaining") === "number" ? snapshot.get("avatarVideosRemaining") as number : 0,
      adminUnlimited: snapshot.id === identity.uid,
    }));

    return NextResponse.json({
      overview: {
        totalUsers: usersCount.data().count,
        totalVideos: videosCount.data().count,
        activeSubscribers: subscribersCount.data().count,
        revenueMinor: {
          USD: Number(usdRevenue.data().total ?? 0),
          INR: Number(inrRevenue.data().total ?? 0),
        },
      },
      settings: {
        freeTrialCredits: Number.isInteger(settings.get("freeTrialCredits")) ? settings.get("freeTrialCredits") : 3,
        maintenanceMode: settings.get("maintenanceMode") === true,
      },
      systemHealth: { emailAlertsConfigured: Boolean(process.env.RESEND_API_KEY) },
      recentErrors: errorLogs.docs.map((snapshot) => {
        const lastSeenAt = snapshot.get("lastSeenAt");
        return {
          id: snapshot.id,
          source: String(snapshot.get("source") ?? "Unknown"),
          url: String(snapshot.get("url") ?? ""),
          message: String(snapshot.get("message") ?? ""),
          stack: String(snapshot.get("stack") ?? ""),
          count: Number(snapshot.get("count") ?? 1),
          alertStatus: String(snapshot.get("alertStatus") ?? "not_configured"),
          lastSeenAt: lastSeenAt && typeof lastSeenAt.toDate === "function"
            ? lastSeenAt.toDate().toISOString()
            : "",
        };
      }),
      users,
      nextCursor: usersPage.docs.length > userPageSize ? pageDocs.at(-1)?.id ?? null : null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load the admin dashboard.";
    const status = message === "Admin access required." ? 403 : message === "Sign in to continue." ? 401 : 503;
    if (status === 503) {
      console.error("Could not load the admin dashboard.", error);
      await logCriticalError(error, { source: "Admin dashboard", url: request.url });
    }
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyAdminToken(request);
    const payload = (await request.json()) as {
      action?: unknown;
      uid?: unknown;
      delta?: unknown;
      plan?: unknown;
      freeTrialCredits?: unknown;
      maintenanceMode?: unknown;
    };
    const database = adminFirestore();
    const auditRef = database.collection("adminAuditLogs").doc();

    if (payload.action === "settings") {
      if (!Number.isInteger(payload.freeTrialCredits) || (payload.freeTrialCredits as number) < 0 || (payload.freeTrialCredits as number) > 1000 || typeof payload.maintenanceMode !== "boolean") {
        return NextResponse.json({ error: "Choose valid free-credit and maintenance settings." }, { status: 400 });
      }
      await database.runTransaction(async (transaction) => {
        const settingsRef = database.collection("settings").doc("global");
        transaction.set(settingsRef, {
          freeTrialCredits: payload.freeTrialCredits,
          maintenanceMode: payload.maintenanceMode,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: identity.uid,
        }, { merge: true });
        transaction.create(auditRef, {
          action: "settings",
          actorUid: identity.uid,
          actorEmail: identity.email,
          freeTrialCredits: payload.freeTrialCredits,
          maintenanceMode: payload.maintenanceMode,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      return NextResponse.json({ ok: true });
    }

    if (typeof payload.uid !== "string" || !/^[a-zA-Z0-9_-]{1,150}$/.test(payload.uid)) {
      return NextResponse.json({ error: "Choose a valid user account." }, { status: 400 });
    }
    if (payload.action !== "credits" && payload.action !== "plan") {
      return NextResponse.json({ error: "Choose a valid admin action." }, { status: 400 });
    }
    if (payload.action === "credits" && (!Number.isInteger(payload.delta) || payload.delta === 0 || Math.abs(payload.delta as number) > 10000)) {
      return NextResponse.json({ error: "Credit changes must be a non-zero whole number up to 10,000." }, { status: 400 });
    }
    if (payload.action === "plan" && !isPlan(payload.plan)) {
      return NextResponse.json({ error: "Choose Free Trial, Starter, or Pro." }, { status: 400 });
    }

    const accountRef = database.collection("users").doc(payload.uid);
    await database.runTransaction(async (transaction) => {
      const account = await transaction.get(accountRef);
      if (!account.exists) throw new Error("User account not found.");
      if (payload.uid === identity.uid) throw new Error("The admin account has unlimited access and cannot be changed here.");
      if (payload.action === "credits") {
        const balance = typeof account.get("credits") === "number" ? account.get("credits") as number : 0;
        const nextBalance = balance + (payload.delta as number);
        if (nextBalance < 0) throw new Error("Credit removal cannot make a user's balance negative.");
        transaction.update(accountRef, { credits: nextBalance, updatedAt: FieldValue.serverTimestamp() });
        transaction.create(auditRef, {
          action: "credits",
          actorUid: identity.uid,
          actorEmail: identity.email,
          targetUid: payload.uid,
          delta: payload.delta,
          createdAt: FieldValue.serverTimestamp(),
        });
      } else {
        const settings = await transaction.get(database.collection("settings").doc("global"));
        const nextPlan = payload.plan as "free" | "starter" | "pro";
        const freeTrialCredits = settings.get("freeTrialCredits");
        const planCredits = nextPlan === "free"
          ? Number.isInteger(freeTrialCredits) && freeTrialCredits >= 0 ? freeTrialCredits : 3
          : planCatalog[nextPlan].creditsPerMonth;
        const avatarCredits = nextPlan === "pro" ? planCatalog.pro.avatarVideosPerMonth : 0;
        const nextCreditsAt = nextPlan === "free" ? FieldValue.delete() : addUtcMonths(new Date(), 1);
        transaction.update(accountRef, {
          plan: nextPlan,
          planOverride: nextPlan,
          credits: planCredits,
          avatarVideosRemaining: avatarCredits,
          creditsPerMonth: nextPlan === "free" ? FieldValue.delete() : planCredits,
          avatarVideosPerMonth: nextPlan === "free" ? FieldValue.delete() : avatarCredits,
          nextCreditsAt,
          ...(nextPlan === "free" ? { subscriptionTermEndAt: FieldValue.delete() } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.create(auditRef, {
          action: "plan",
          actorUid: identity.uid,
          actorEmail: identity.email,
          targetUid: payload.uid,
          plan: nextPlan,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not apply the admin change.";
    const status = message === "Admin access required." ? 403
      : message === "Sign in to continue." ? 401
        : message === "User account not found." ? 404
          : message.includes("cannot") || message.includes("negative") ? 400 : 503;
    if (status === 503) {
      console.error("Admin action could not be applied.", error);
      await logCriticalError(error, { source: "Admin action", url: request.url });
    }
    return NextResponse.json({ error: message }, { status });
  }
}
