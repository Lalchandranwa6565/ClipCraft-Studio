import { NextResponse } from "next/server";
import { logCriticalError } from "../../../lib/error-logger";
import { fetchWithRetry } from "../../../lib/retry-fetch";

type AvatarProvider = "heygen" | "tavus";

function isProviderMediaUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return [".heygen.ai", ".tavus.io", ".tavus.video", ".tavuscdn.com"].some(
      (suffix) => host === suffix.slice(1) || host.endsWith(suffix),
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Please send a valid video download request." }, { status: 400 });
  }
  if (!payload || typeof payload !== "object") {
    return NextResponse.json({ error: "Please send a valid video download request." }, { status: 400 });
  }

  const { provider, apiKey, videoId } = payload as Record<string, unknown>;
  if (
    (provider !== "heygen" && provider !== "tavus") ||
    typeof apiKey !== "string" ||
    apiKey.trim().length < 8 ||
    typeof videoId !== "string" ||
    !videoId.trim() ||
    videoId.length > 200
  ) {
    return NextResponse.json({ error: "A valid provider key and video ID are required." }, { status: 400 });
  }

  const selectedProvider: AvatarProvider = provider;
  const providerBase = selectedProvider === "heygen" ? "https://api.heygen.com" : "https://tavusapi.com";
  try {
    const statusResponse = await fetchWithRetry(
      selectedProvider === "heygen"
        ? `${providerBase}/v3/videos/${encodeURIComponent(videoId)}`
        : `${providerBase}/v2/videos/${encodeURIComponent(videoId)}`,
      { headers: { "x-api-key": apiKey.trim() } },
      { timeoutMs: 15_000 },
    );
    if (!statusResponse.ok) {
      if (statusResponse.status >= 500) {
        await logCriticalError(
          new Error(`${selectedProvider} video status returned HTTP ${statusResponse.status} after retrying.`),
          { source: `${selectedProvider} avatar download`, url: request.url },
        );
      }
      return NextResponse.json(
        { error: `Could not retrieve the finished ${selectedProvider} video (HTTP ${statusResponse.status}).` },
        { status: 502 },
      );
    }

    const statusResult = (await statusResponse.json()) as Record<string, unknown>;
    const data = (statusResult.data ?? statusResult) as Record<string, unknown>;
    const status = String(data.status ?? "").toLowerCase();
    if (status !== "completed" && status !== "ready") {
      return NextResponse.json({ error: "This avatar video is not ready to download yet." }, { status: 409 });
    }

    const videoUrl = String(
      selectedProvider === "heygen"
        ? data.video_url ?? ""
        : data.download_url ?? data.stream_url ?? "",
    );
    if (!isProviderMediaUrl(videoUrl)) {
      return NextResponse.json({ error: "The video provider returned an unsupported download link." }, { status: 502 });
    }

    const videoResponse = await fetchWithRetry(videoUrl, {
      redirect: "error",
    }, { timeoutMs: 60_000 });
    if (!videoResponse.ok || !videoResponse.body) {
      if (videoResponse.status >= 500) {
        await logCriticalError(
          new Error(`${selectedProvider} video download returned HTTP ${videoResponse.status} after retrying.`),
          { source: `${selectedProvider} avatar download`, url: request.url },
        );
      }
      return NextResponse.json({ error: "Could not download the rendered avatar video." }, { status: 502 });
    }

    return new Response(videoResponse.body, {
      headers: {
        "Content-Type": videoResponse.headers.get("content-type") ?? "video/mp4",
        "Content-Disposition": `attachment; filename="clipcraft-avatar-${videoId.replace(/[^a-zA-Z0-9_-]/g, "")}.mp4"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    await logCriticalError(error, { source: `${selectedProvider} avatar download`, url: request.url });
    return NextResponse.json(
      { error: "Could not retrieve the avatar video. The download link may have expired." },
      { status: 502 },
    );
  }
}
