import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { logCriticalError } from "../../lib/error-logger";
import { adminFirestore, verifyFirebaseToken } from "../../lib/firebase-admin";

const allowedSources = new Set(["video-studio", "checkout"]);
const maxReportsPerWindow = 5;
const rateWindowMs = 60_000;

export async function POST(request: Request) {
  let identity: Awaited<ReturnType<typeof verifyFirebaseToken>>;
  try {
    identity = await verifyFirebaseToken(request);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sign in to report this error.";
    return NextResponse.json({ error: message }, { status: message === "Sign in to continue." ? 401 : 503 });
  }

  let payload: unknown;
  try {
    const body = await request.text();
    if (body.length > 16_000) {
      return NextResponse.json({ error: "Error report is too large." }, { status: 413 });
    }
    payload = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Send a valid error report." }, { status: 400 });
  }

  if (!payload || typeof payload !== "object") {
    return NextResponse.json({ error: "Send a valid error report." }, { status: 400 });
  }
  const report = payload as Record<string, unknown>;
  if (
    typeof report.source !== "string" ||
    !allowedSources.has(report.source) ||
    typeof report.message !== "string" ||
    !report.message.trim() ||
    report.message.length > 2_000 ||
    typeof report.stack !== "string" ||
    report.stack.length > 12_000 ||
    typeof report.path !== "string" ||
    !/^\/[a-zA-Z0-9/_-]{0,300}$/.test(report.path) ||
    report.path.startsWith("//")
  ) {
    return NextResponse.json({ error: "The error report has invalid fields." }, { status: 400 });
  }

  try {
    const database = adminFirestore();
    const rateLimitRef = database.collection("error_log_rate_limits").doc(identity.uid);
    const now = Date.now();
    const allowed = await database.runTransaction(async (transaction) => {
      const current = await transaction.get(rateLimitRef);
      const windowStart = current.get("windowStartAt");
      const sameWindow =
        windowStart instanceof Timestamp && now - windowStart.toMillis() < rateWindowMs;
      const count = sameWindow && Number.isInteger(current.get("count")) ? current.get("count") as number : 0;
      if (count >= maxReportsPerWindow) return false;
      transaction.set(rateLimitRef, {
        count: count + 1,
        windowStartAt: sameWindow ? windowStart : Timestamp.fromMillis(now),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return true;
    });
    if (!allowed) {
      return NextResponse.json({ error: "Too many error reports. Please try again shortly." }, { status: 429 });
    }

    const origin = process.env.APP_BASE_URL || new URL(request.url).origin;
    const url = new URL(report.path, origin).toString();
    const error = new Error(report.message);
    error.stack = report.stack;
    await logCriticalError(error, { source: report.source, url });
    return NextResponse.json({ received: true }, { status: 202 });
  } catch (error) {
    console.error("Could not process the client error report.", error);
    return NextResponse.json({ error: "Could not record this error report." }, { status: 503 });
  }
}
