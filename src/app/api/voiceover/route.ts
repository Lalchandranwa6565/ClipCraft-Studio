import { NextResponse } from "next/server";
import { logCriticalError } from "../../lib/error-logger";
import { fetchWithRetry } from "../../lib/retry-fetch";

export const maxDuration = 70;

const voiceProfiles = {
  energetic: {
    googleVoice: "en-US-Neural2-D",
    elevenVoice: "ErXwobaYiN019PkySvjV",
    stability: 0.35,
    similarityBoost: 0.78,
    style: 0.72,
  },
  friendly: {
    googleVoice: "en-US-Neural2-F",
    elevenVoice: "EXAVITQu4vr4xnSDxMaL",
    stability: 0.62,
    similarityBoost: 0.78,
    style: 0.42,
  },
  professional: {
    googleVoice: "en-US-Neural2-J",
    elevenVoice: "21m00Tcm4TlvDq8ikWAM",
    stability: 0.78,
    similarityBoost: 0.82,
    style: 0.18,
  },
} as const;

type VoiceStyle = keyof typeof voiceProfiles;

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Please send a valid voiceover request." }, { status: 400 });
  }

  if (!payload || typeof payload !== "object") {
    return NextResponse.json({ error: "Please send a valid voiceover request." }, { status: 400 });
  }

  const { provider, apiKey, script, voiceStyle } = payload as Record<string, unknown>;
  if (provider !== "google" && provider !== "elevenlabs") {
    return NextResponse.json({ error: "Choose Google Cloud TTS or ElevenLabs." }, { status: 400 });
  }
  if (typeof apiKey !== "string" || apiKey.trim().length < 8 || apiKey.length > 512) {
    return NextResponse.json({ error: "Enter a valid provider API key." }, { status: 400 });
  }
  if (typeof script !== "string" || !script.trim() || script.trim().length > 4500) {
    return NextResponse.json({ error: "Enter a script between 1 and 4,500 characters." }, { status: 400 });
  }
  if (typeof voiceStyle !== "string" || !(voiceStyle in voiceProfiles)) {
    return NextResponse.json({ error: "Choose a supported voice style." }, { status: 400 });
  }

  const profile = voiceProfiles[voiceStyle as VoiceStyle];
  try {
    if (provider === "google") {
      const response = await fetchWithRetry(
        `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(apiKey.trim())}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            input: { text: script.trim() },
            voice: { languageCode: "en-US", name: profile.googleVoice },
            audioConfig: { audioEncoding: "MP3", speakingRate: voiceStyle === "energetic" ? 1.08 : 1 },
          }),
        },
        { timeoutMs: 20_000 },
      );

      if (!response.ok) {
        if (response.status >= 500) {
          await logCriticalError(
            new Error(`Google Cloud TTS returned HTTP ${response.status} after retrying.`),
            { source: "Google Cloud voiceover", url: request.url },
          );
        }
        return NextResponse.json(
          { error: "Google Cloud TTS rejected the request. Check the key, billing, and API access." },
          { status: 502 },
        );
      }

      const result = (await response.json()) as { audioContent?: string };
      if (!result.audioContent) {
        await logCriticalError(
          new Error("Google Cloud TTS returned no audio."),
          { source: "Google Cloud voiceover", url: request.url },
        );
        return NextResponse.json({ error: "Google Cloud TTS returned no audio." }, { status: 502 });
      }
      return new Response(Buffer.from(result.audioContent, "base64"), {
        headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
      });
    }

    const response = await fetchWithRetry(
      `https://api.elevenlabs.io/v1/text-to-speech/${profile.elevenVoice}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "xi-api-key": apiKey.trim(),
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: script.trim(),
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: profile.stability,
            similarity_boost: profile.similarityBoost,
            style: profile.style,
            use_speaker_boost: true,
          },
        }),
      },
      { timeoutMs: 20_000 },
    );

    if (!response.ok) {
      if (response.status >= 500) {
        await logCriticalError(
          new Error(`ElevenLabs returned HTTP ${response.status} after retrying.`),
          { source: "ElevenLabs voiceover", url: request.url },
        );
      }
      return NextResponse.json(
        { error: "ElevenLabs could not create the voiceover. Check the key and available credits." },
        { status: 502 },
      );
    }

    return new Response(response.body, {
      headers: { "Content-Type": response.headers.get("content-type") ?? "audio/mpeg", "Cache-Control": "no-store" },
    });
  } catch (error) {
    await logCriticalError(error, { source: "Voiceover generation", url: request.url });
    return NextResponse.json(
      { error: "Could not reach the voice provider. Check your connection and try again." },
      { status: 502 },
    );
  }
}
