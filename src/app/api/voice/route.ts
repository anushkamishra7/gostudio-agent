import { connection } from "next/server";
import { db } from "@/lib/db";
import { logEvent, refusal } from "@/lib/http";
import { limitConfig, reserve } from "@/lib/limits";
import { requireSession } from "@/lib/session";

export const maxDuration = 60;

const MAX_BYTES = 3 * 1024 * 1024; // 30 s of 16 kHz mono WAV is under 1 MB
const API = "https://api.sarvam.ai";

// Voice translation: speech in any supported Indian language (or English) comes back as the text that
// was said and an English translation, using Sarvam's speech models. The key stays on the server.
export async function POST(req: Request) {
  await connection();
  const session = await requireSession();
  if ("response" in session) return session.response;

  const key = process.env.SARVAM_API_KEY;
  if (!key) {
    return Response.json({ error: "Voice translation is not set up on this server.", code: "no_voice" }, { status: 503 });
  }

  const decision = await reserve(await db(), limitConfig(), session.id, "voice", 0);
  if (!decision.ok) return refusal(decision);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "The recording could not be read." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No recording received." }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "That recording is too long. Keep it under 30 seconds." }, { status: 413 });
  if (file.size < 4000) return Response.json({ error: "That was too short to hear. Try again.", code: "too_short" }, { status: 422 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const call = async (path: string, model: string, extra: Record<string, string> = {}) => {
    const fd = new FormData();
    fd.append("file", new Blob([bytes], { type: "audio/wav" }), "voice.wav");
    fd.append("model", model);
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await fetch(`${API}/${path}`, { method: "POST", headers: { "api-subscription-key": key }, body: fd });
    if (!r.ok) throw new Error(`${path} ${r.status}`);
    return (await r.json()) as { transcript?: string; language_code?: string };
  };

  try {
    // Two calls in parallel: the English translation, and what was actually said.
    const [english, original] = await Promise.all([
      call("speech-to-text-translate", "saaras:v2.5"),
      call("speech-to-text", "saarika:v2.5", { language_code: "unknown" }).catch(() => null),
    ]);
    const text = (english.transcript ?? "").trim();
    if (!text) return Response.json({ error: "I couldn't hear anything. Try again, a little closer.", code: "silence" }, { status: 422 });
    logEvent("voice", session.id, { lang: english.language_code ?? "?", bytes: file.size });
    return Response.json({
      english: text,
      original: (original?.transcript ?? "").trim() || null,
      language: english.language_code ?? original?.language_code ?? null,
    });
  } catch {
    return Response.json({ error: "Voice translation is unavailable right now. Try again in a moment." }, { status: 502 });
  }
}
