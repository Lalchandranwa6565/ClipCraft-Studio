import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { logCriticalError } from "../../lib/error-logger";
import { adminFirestore, assertPlatformAvailable, isVerifiedSuperAdmin, refreshMonthlyAllowance, verifyFirebaseToken } from "../../lib/firebase-admin";

type RequestPayload = { action?: unknown; usageId?: unknown; success?: unknown };

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseToken(request);
    await assertPlatformAvailable(identity);
    const payload = (await request.json()) as RequestPayload;
    if (
      (payload.action !== "reserve" && payload.action !== "settle") ||
      typeof payload.usageId !== "string" ||
      !/^[a-zA-Z0-9_-]{8,100}$/.test(payload.usageId)
    ) {
      return NextResponse.json({ error: "A valid export credit request is required." }, { status: 400 });
    }

    const database = adminFirestore();
    const accountRef = database.collection("users").doc(identity.uid);
    const usageRef = accountRef.collection("exports").doc(payload.usageId);
    const isAdmin = await isVerifiedSuperAdmin(identity);
    const result = await database.runTransaction(async (transaction) => {
      const account = await transaction.get(accountRef);
      if (!account.exists) throw new Error("Account is not initialized. Sign in again.");
      const usage = await transaction.get(usageRef);
      const data = account.data();
      const { credits: refreshedCredits } = refreshMonthlyAllowance(transaction, accountRef, data ?? {});
      const currentCredits = isAdmin ? Number.MAX_SAFE_INTEGER : refreshedCredits;

      if (payload.action === "reserve") {
        if (usage.exists) return { credits: currentCredits, status: usage.get("status") as string };
        if (!isAdmin && currentCredits < 1) throw new Error("You are out of video credits.");
        if (!isAdmin) transaction.update(accountRef, { credits: currentCredits - 1, updatedAt: FieldValue.serverTimestamp() });
        transaction.create(usageRef, {
          status: isAdmin ? "reserved" : "charged",
          adminUnlimited: isAdmin,
          createdAt: FieldValue.serverTimestamp(),
        });
        return { credits: isAdmin ? currentCredits : currentCredits - 1, status: isAdmin ? "reserved" : "charged" };
      }

      if (payload.success !== true) {
        return { credits: currentCredits, status: usage.exists ? usage.get("status") as string : "missing" };
      }
      if (!usage.exists || !["charged", "reserved"].includes(String(usage.get("status")))) {
        return { credits: currentCredits, status: usage.exists ? usage.get("status") as string : "missing" };
      }
      transaction.update(usageRef, { status: "completed", completedAt: FieldValue.serverTimestamp() });
      return { credits: currentCredits, status: "charged" };
    });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not process video credits.";
    const status = message === "You are out of video credits." ? 402 : message.startsWith("Sign in") ? 401 : 503;
    if (status === 503 && !message.includes("maintenance mode")) {
      await logCriticalError(error, { source: "Video credit reservation", url: request.url });
    }
    return NextResponse.json({ error: message }, { status });
  }
}
