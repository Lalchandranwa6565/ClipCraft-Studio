import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { logCriticalError } from "../../lib/error-logger";
import { adminFirestore, assertPlatformAvailable, isVerifiedSuperAdmin, refreshMonthlyAllowance, verifyFirebaseToken } from "../../lib/firebase-admin";
import { fetchWithRetry } from "../../lib/retry-fetch";

export const maxDuration = 80;

type AvatarProvider = "heygen" | "tavus";
type RequestPayload = {
  action?: unknown;
  provider?: unknown;
  apiKey?: unknown;
  avatarId?: unknown;
  videoId?: unknown;
  script?: unknown;
  ratio?: unknown;
  captions?: unknown;
  requestId?: unknown;
};

function providerError(provider: AvatarProvider, status: number) {
  const providerName = provider === "heygen" ? "HeyGen" : "Tavus";
  if (status === 401 || status === 403) {
    return `${providerName} rejected the API key or account permissions. Check the key and plan access.`;
  }
  if (status === 429) return `${providerName} rate limit reached. Wait a moment and try again.`;
  return `${providerName} could not complete the request (HTTP ${status}). Check your account and try again.`;
}

async function externalJson(response: Response) {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    throw new Error("The video provider returned an unreadable response.");
  }
}

export async function POST(request: Request) {
  let payload: RequestPayload;
  try {
    payload = (await request.json()) as RequestPayload;
  } catch {
    return NextResponse.json({ error: "Please send a valid avatar request." }, { status: 400 });
  }

  const { action, provider, apiKey, avatarId, videoId, script, ratio, captions } = payload;
  if (provider !== "heygen" && provider !== "tavus") {
    return NextResponse.json({ error: "Choose HeyGen or Tavus." }, { status: 400 });
  }
  if (typeof apiKey !== "string" || apiKey.trim().length < 8 || apiKey.length > 512) {
    return NextResponse.json({ error: "Enter a valid avatar provider API key." }, { status: 400 });
  }
  if (!["list", "generate", "status"].includes(String(action))) {
    return NextResponse.json({ error: "Choose a valid avatar action." }, { status: 400 });
  }

  const selectedProvider: AvatarProvider = provider;
  const scriptText = typeof script === "string" ? script.trim() : "";
  let identity: Awaited<ReturnType<typeof verifyFirebaseToken>> | null = null;
  if (action === "generate") {
    try {
      identity = await verifyFirebaseToken(request);
      await assertPlatformAvailable(identity);
      if (typeof payload.requestId !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(payload.requestId)) {
        return NextResponse.json({ error: "A valid avatar generation request ID is required." }, { status: 400 });
      }
      if (typeof avatarId !== "string" || !avatarId.trim() || avatarId.length > 200) {
        return NextResponse.json({ error: "Choose a presenter before generating the video." }, { status: 400 });
      }
      if (typeof script !== "string" || script.trim().length < 8 || script.trim().length > 5000) {
        return NextResponse.json({ error: "Enter an avatar script between 8 and 5,000 characters." }, { status: 400 });
      }
      const database = adminFirestore();
      const accountRef = database.collection("users").doc(identity.uid);
      const usageRef = accountRef.collection("avatarUsage").doc(payload.requestId);
      const isAdmin = await isVerifiedSuperAdmin(identity);
      await database.runTransaction(async (transaction) => {
        const [account, existingUsage] = await Promise.all([
          transaction.get(accountRef),
          transaction.get(usageRef),
        ]);
        if (!account.exists) throw new Error("Account is not initialized. Sign in again.");
        if (existingUsage.exists) throw new Error("This avatar generation request has already been submitted.");
        const accountData = account.data() ?? {};
        const { avatarVideosRemaining } = refreshMonthlyAllowance(transaction, accountRef, accountData);
        const plan = accountData.planOverride === "free" || accountData.planOverride === "starter" || accountData.planOverride === "pro"
          ? accountData.planOverride : accountData.plan;
        if (!isAdmin && plan !== "pro") throw new Error("AI Avatar video generation is included with the Pro plan.");
        if (!isAdmin && avatarVideosRemaining < 1) throw new Error("You have used this month's 10 AI Avatar videos.");
        if (!isAdmin) transaction.update(accountRef, {
          avatarVideosRemaining: avatarVideosRemaining - 1,
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.create(usageRef, {
          status: "requested",
          provider: selectedProvider,
          adminUnlimited: isAdmin,
          allowanceResetAt: accountData.nextCreditsAt ?? null,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not reserve an AI Avatar video.";
      const status = message === "Admin access required." ? 403
        : message.startsWith("Sign in") ? 401
          : message.includes("used this month's") ? 402
            : message.includes("Pro plan") || message.includes("already been submitted") ? 409 : 503;
      return NextResponse.json({ error: message }, { status });
    }
  }
  const headers = { "x-api-key": apiKey.trim(), "Content-Type": "application/json" };
  const baseUrl = selectedProvider === "heygen" ? "https://api.heygen.com" : "https://tavusapi.com";

  try {
    if (action === "list") {
      const url =
        selectedProvider === "heygen"
          ? `${baseUrl}/v3/avatars/looks?avatar_type=studio_avatar&ownership=public&limit=50`
          : `${baseUrl}/v2/faces?face_type=system&only_available=true&limit=50`;
      const response = await fetchWithRetry(url, {
        headers: { "x-api-key": apiKey.trim() },
      }, { timeoutMs: 15_000 });
      if (!response.ok) {
        if (response.status >= 500) {
          await logCriticalError(
            new Error(`${selectedProvider} avatar listing returned HTTP ${response.status} after retrying.`),
            { source: `${selectedProvider} avatar listing`, url: request.url },
          );
        }
        return NextResponse.json({ error: providerError(selectedProvider, response.status) }, { status: 502 });
      }

      const result = await externalJson(response);
      const data = (result.data ?? result) as unknown;
      const candidates = Array.isArray(data)
        ? data
        : data && typeof data === "object" && Array.isArray((data as Record<string, unknown>).avatars)
          ? ((data as Record<string, unknown>).avatars as unknown[])
          : [];
      const avatars = candidates
        .filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === "object")
        .map((entry) => ({
          id: String(
            selectedProvider === "heygen"
              ? entry.avatar_id ?? entry.id ?? entry.look_id ?? ""
              : entry.face_id ?? "",
          ),
          name: String(
            selectedProvider === "heygen"
              ? entry.avatar_name ?? entry.name ?? entry.display_name ?? ""
              : entry.face_name ?? "",
          ),
          imageUrl: String(
            selectedProvider === "heygen"
              ? entry.preview_image_url ?? entry.thumbnail_url ?? ""
              : entry.thumbnail_image_url ?? "",
          ),
          voiceId: String(entry.default_voice_id ?? ""),
          status: String(entry.status ?? "available"),
          type: selectedProvider === "heygen" ? "HeyGen Studio" : "Tavus stock",
        }))
        .filter(
          (avatar) =>
            avatar.id &&
            avatar.name &&
            !["failed", "disabled", "unavailable"].includes(avatar.status.toLowerCase()),
        );

      return NextResponse.json({ avatars });
    }

    if (action === "generate") {
      let endpoint: string;
      let body: Record<string, unknown>;
      if (selectedProvider === "heygen") {
        endpoint = `${baseUrl}/v3/videos`;
        body = {
          type: "avatar",
          avatar_id: avatarId,
          script: scriptText,
          title: "ClipCraft Studio app review",
          aspect_ratio: ["9:16", "16:9", "1:1"].includes(String(ratio)) ? ratio : "9:16",
          resolution: "1080p",
          ...(captions ? { caption: { file_format: "srt", style: "default" } } : {}),
        };
      } else {
        endpoint = `${baseUrl}/v2/videos`;
        body = {
          replica_id: avatarId,
          script: scriptText,
          video_name: "ClipCraft Studio app review",
        };
      }

      const response = await fetchWithRetry(endpoint, {
        method: "POST",
        headers: { ...headers, "Idempotency-Key": String(payload.requestId) },
        body: JSON.stringify(body),
      }, { timeoutMs: 20_000 });
      if (!response.ok) {
        const database = adminFirestore();
        const accountRef = database.collection("users").doc(identity!.uid);
        const usageRef = accountRef.collection("avatarUsage").doc(payload.requestId as string);
        await database.runTransaction(async (transaction) => {
          const [account, usage] = await Promise.all([transaction.get(accountRef), transaction.get(usageRef)]);
          if (!usage.exists || usage.get("status") !== "requested") return;
          if (!usage.get("adminUnlimited") && account.exists) {
            const remaining = typeof account.get("avatarVideosRemaining") === "number" ? account.get("avatarVideosRemaining") as number : 0;
            const reservedReset = usage.get("allowanceResetAt");
            const currentReset = account.get("nextCreditsAt");
            const sameAllowance = reservedReset?.toMillis?.() === currentReset?.toMillis?.();
            if (sameAllowance) transaction.update(accountRef, { avatarVideosRemaining: remaining + 1, updatedAt: FieldValue.serverTimestamp() });
          }
          transaction.update(usageRef, { status: "rejected", providerStatus: response.status, completedAt: FieldValue.serverTimestamp() });
        });
        if (response.status >= 500) {
          await logCriticalError(
            new Error(`${selectedProvider} avatar generation returned HTTP ${response.status} after retrying.`),
            { source: `${selectedProvider} avatar generation`, url: request.url },
          );
        }
        return NextResponse.json({ error: providerError(selectedProvider, response.status) }, { status: 502 });
      }

      const result = await externalJson(response);
      const data = (result.data ?? result) as Record<string, unknown>;
      const id = String(data.video_id ?? data.id ?? "");
      if (!id) {
        await logCriticalError(
          new Error(`${selectedProvider} accepted an avatar request without returning a video ID.`),
          { source: `${selectedProvider} avatar generation`, url: request.url },
        );
        return NextResponse.json({ error: `${selectedProvider} accepted the request but returned no video ID.` }, { status: 502 });
      }
      const database = adminFirestore();
      await database.collection("users").doc(identity!.uid).collection("avatarUsage").doc(payload.requestId as string).update({
        status: "processing",
        videoId: id,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ videoId: id, status: String(data.status ?? "queued") });
    }

    if (typeof videoId !== "string" || !videoId.trim() || videoId.length > 200) {
      return NextResponse.json({ error: "A valid generated video ID is required." }, { status: 400 });
    }

    const url =
      selectedProvider === "heygen"
        ? `${baseUrl}/v3/videos/${encodeURIComponent(videoId)}`
        : `${baseUrl}/v2/videos/${encodeURIComponent(videoId)}`;
    const response = await fetchWithRetry(url, {
      headers: { "x-api-key": apiKey.trim() },
    }, { timeoutMs: 15_000 });
    if (!response.ok) {
      if (response.status >= 500) {
        await logCriticalError(
          new Error(`${selectedProvider} avatar status returned HTTP ${response.status} after retrying.`),
          { source: `${selectedProvider} avatar status`, url: request.url },
        );
      }
      return NextResponse.json({ error: providerError(selectedProvider, response.status) }, { status: 502 });
    }
    const result = await externalJson(response);
    const data = (result.data ?? result) as Record<string, unknown>;
    const rawStatus = String(data.status ?? "processing").toLowerCase();
    const state =
      rawStatus === "completed" || rawStatus === "ready"
        ? "completed"
        : rawStatus === "failed" || rawStatus === "error" || rawStatus === "cancelled"
          ? "failed"
          : "processing";
    const videoUrl = String(
      selectedProvider === "heygen"
        ? data.video_url ?? ""
        : data.download_url ?? data.stream_url ?? data.hosted_url ?? "",
    );
    return NextResponse.json({
      videoId,
      state,
      videoUrl,
      error: state === "failed" ? String(data.failure_message ?? data.status_details ?? "The avatar video could not be generated.") : "",
    });
  } catch (error) {
    await logCriticalError(error, { source: `${selectedProvider} avatar request`, url: request.url });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "The avatar provider request failed." },
      { status: 502 },
    );
  }
}
