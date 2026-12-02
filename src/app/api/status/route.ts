import { connection, NextResponse } from "next/server";
import { logCriticalError } from "../../lib/error-logger";
import { adminFirestore } from "../../lib/firebase-admin";

export async function GET(request: Request) {
  await connection();
  try {
    const settings = await adminFirestore().collection("settings").doc("global").get();
    const configuredFreeCredits = settings.get("freeTrialCredits");
    return NextResponse.json({
      maintenanceMode: settings.get("maintenanceMode") === true,
      defaultFreeTrialCredits: Number.isInteger(configuredFreeCredits) && configuredFreeCredits >= 0 ? configuredFreeCredits : 3,
    });
  } catch (error) {
    console.error("Could not read public service status.", error);
    await logCriticalError(error, { source: "Service status", url: new URL(request.url).toString() });
    return NextResponse.json({ error: "Could not load service status." }, { status: 503 });
  }
}
