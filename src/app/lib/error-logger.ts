import "server-only";
import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminFirestore } from "./firebase-admin";

const adminEmail = "ranwalalchand9@gmail.com";
const dedupeWindowMs = 5 * 60 * 1000;

type ErrorContext = {
  source: string;
  url: string;
};

function redact(value: string) {
  return value
    .replace(/\bBearer\s+[^\s"'<>]+/gi, "Bearer [REDACTED]")
    .replace(/([?&](?:key|api_key|token|secret)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/((?:api[_-]?key|secret|token|password)\s*[=:]\s*)["']?[^,\s"'&]+/gi, "$1[REDACTED]")
    .replace(/\b(?:sk|rk|pk|whsec|xoxb|ghp|AIza)[-_][A-Za-z0-9_-]{12,}\b/g, "[REDACTED]")
    .replace(/https?:\/\/[^/\s:@]+:[^@\s/]+@/gi, "https://[REDACTED]@");
}

function errorDetails(error: unknown) {
  if (error instanceof Error) {
    return {
      message: redact(error.message).slice(0, 2_000),
      stack: redact(error.stack ?? "").slice(0, 12_000),
    };
  }
  return { message: redact(String(error)).slice(0, 2_000), stack: "" };
}

function safeUrl(value: string) {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`.slice(0, 500);
  } catch {
    return value.split(/[?#]/, 1)[0].slice(0, 500);
  }
}

async function sendAlert(report: {
  source: string;
  url: string;
  message: string;
  stack: string;
  createdAt: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL || "ClipCraft Studio <onboarding@resend.dev>",
      to: [adminEmail],
      subject: `[ClipCraft] Critical error in ${report.source}`,
      text: [
        `Source: ${report.source}`,
        `URL: ${report.url}`,
        `Time: ${report.createdAt}`,
        "",
        "Error:",
        report.message,
        "",
        "Stack trace:",
        report.stack || "(not available)",
      ].join("\n"),
    }),
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) {
    console.error("Resend could not deliver the critical error alert.", response.status);
  }
  return response.ok;
}

export async function logCriticalError(error: unknown, context: ErrorContext) {
  const details = errorDetails(error);
  const url = safeUrl(context.url);
  const createdAt = new Date().toISOString();
  const bucket = Math.floor(Date.now() / dedupeWindowMs);
  const id = createHash("sha256")
    .update(`${context.source}\n${url}\n${details.message}\n${bucket}`)
    .digest("hex");

  try {
    const database = adminFirestore();
    const errorRef = database.collection("error_logs").doc(id);
    let shouldAlert = false;
    await database.runTransaction(async (transaction) => {
      const previous = await transaction.get(errorRef);
      if (previous.exists) {
        transaction.update(errorRef, {
          message: details.message,
          stack: details.stack,
          url,
          count: FieldValue.increment(1),
          lastSeenAt: FieldValue.serverTimestamp(),
        });
        return;
      }

      shouldAlert = true;
      transaction.create(errorRef, {
        source: context.source.slice(0, 100),
        url,
        message: details.message,
        stack: details.stack,
        count: 1,
        status: "open",
        createdAt: FieldValue.serverTimestamp(),
        lastSeenAt: FieldValue.serverTimestamp(),
        alertSent: false,
        alertStatus: process.env.RESEND_API_KEY ? "pending" : "not_configured",
      });
    });

    if (shouldAlert && process.env.RESEND_API_KEY) {
      try {
        const sent = await sendAlert({ ...details, source: context.source, url, createdAt });
        await errorRef.update({ alertSent: sent, alertStatus: sent ? "sent" : "failed" });
      } catch (error) {
        console.error("Could not send the critical error alert.", error);
        await errorRef.update({ alertSent: false, alertStatus: "failed" }).catch((updateError: unknown) => {
          console.error("Could not update the error alert status.", updateError);
        });
      }
    }
  } catch (error) {
    console.error("Could not persist the critical error report.", error);
  }
}
