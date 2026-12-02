import { NextResponse } from "next/server";
import { logCriticalError } from "../../lib/error-logger";
import { verifyFirebaseToken } from "../../lib/firebase-admin";
import { fetchWithRetry } from "../../lib/retry-fetch";

export const maxDuration = 50;

const GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

type ScriptResponse = {
  hook: string;
  body: string;
  cta: string;
};

function isScriptResponse(value: unknown): value is ScriptResponse {
  if (!value || typeof value !== "object") return false;
  const script = value as Record<string, unknown>;
  return ["hook", "body", "cta"].every(
    (key) => typeof script[key] === "string" && script[key].trim().length > 0,
  );
}

export async function POST(request: Request) {
  try {
    return await handleScriptRequest(request);
  } catch (error) {
    await logCriticalError(error, { source: "Script generation", url: request.url });
    const message = error instanceof Error && error.message ? error.message : "Failed to generate script";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function handleScriptRequest(request: Request) {
  try {
    await verifyFirebaseToken(request);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sign in to generate a script.";
    if (message !== "Sign in to continue.") {
      await logCriticalError(error, { source: "Gemini script authentication", url: request.url });
    }
    return NextResponse.json(
      { error: message },
      { status: message === "Sign in to continue." ? 401 : 503 },
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const error = new Error("GEMINI_API_KEY is not configured.");
    await logCriticalError(error, { source: "Gemini script configuration", url: request.url });
    return NextResponse.json(
      { error: "Script writing is not configured yet. Add GEMINI_API_KEY to the server environment." },
      { status: 503 },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Please send a valid app idea." }, { status: 400 });
  }

  if (!payload || typeof payload !== "object") {
    return NextResponse.json({ error: "Please send a valid app idea." }, { status: 400 });
  }

  const { idea, duration, mode } = payload as Record<string, unknown>;
  if (typeof idea !== "string" || idea.trim().length < 8 || idea.trim().length > 1200) {
    return NextResponse.json(
      { error: "Tell us a little more about your app (8–1,200 characters)." },
      { status: 400 },
    );
  }
  if (![15, 20, 30, 40].includes(Number(duration))) {
    return NextResponse.json({ error: "Choose a video length of 15, 20, 30, or 40 seconds." }, { status: 400 });
  }
  if (!["device", "slideshow", "avatar"].includes(String(mode))) {
    return NextResponse.json({ error: "Choose a valid video creation mode." }, { status: 400 });
  }

  const prompt = `You are a world-class short-form video copywriter. Write a warm, specific, high-converting ${duration}-second promotional video script for this app idea:
${idea.trim()}

The video format is ${mode}. Keep the writing natural, clear, and human; avoid hype, unsupported claims, and generic filler. The hook should be 3–10 words, the body should be a spoken-friendly sentence or two that fits the video length, and the CTA should be 2–8 words. Return only a JSON object with exactly three string properties: "hook", "body", and "cta".`;

  // Two attempts at 20s each keeps the retry chain inside maxDuration so the
  // error logging that follows a failure still gets to run.
  let response: Response;
  try {
    response = await fetchWithRetry(
      GEMINI_ENDPOINT,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.75 },
        }),
      },
      { attempts: 2, timeoutMs: 20_000 },
    );
  } catch (error) {
    await logCriticalError(error, { source: "Gemini script request", url: request.url });
    return NextResponse.json(
      { error: "Could not reach Gemini. Check your connection and try again." },
      { status: 502 },
    );
  }

  if (!response.ok) {
    if (response.status >= 500) {
      await logCriticalError(
        new Error(`Gemini returned HTTP ${response.status} after retrying.`),
        { source: "Gemini script request", url: request.url },
      );
    }
    return NextResponse.json(
      { error: "Gemini could not write a script just now. Please try again in a moment." },
      { status: 502 },
    );
  }

  let generatedText: string | undefined;
  try {
    const result = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    generatedText = result.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim();
  } catch (error) {
    await logCriticalError(error, { source: "Gemini script response", url: request.url });
    return NextResponse.json(
      { error: "Gemini returned an unreadable response. Please try again." },
      { status: 502 },
    );
  }

  if (!generatedText) {
    await logCriticalError(
      new Error("Gemini returned an empty script after retrying."),
      { source: "Gemini script response", url: request.url },
    );
    return NextResponse.json({ error: "Gemini returned an empty script. Please try again." }, { status: 502 });
  }

  try {
    const script: unknown = JSON.parse(generatedText);
    if (!isScriptResponse(script)) throw new Error("Gemini returned an invalid script.");
    return NextResponse.json({
      hook: script.hook.trim(),
      body: script.body.trim(),
      cta: script.cta.trim(),
    });
  } catch (error) {
    await logCriticalError(error, { source: "Gemini script response", url: request.url });
    return NextResponse.json(
      { error: "Gemini returned a script in an unexpected format. Please try again." },
      { status: 502 },
    );
  }
}
