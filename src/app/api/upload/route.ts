import { db } from "@/lib/db";
import { falClient } from "@/lib/fal";
import { logEvent, refusal } from "@/lib/http";
import { limitConfig, reserve } from "@/lib/limits";
import { requireSession } from "@/lib/session";
import { currentMode, toErrorEvent } from "@/lib/server-stream";

export const maxDuration = 120;

const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED = /^(image\/(png|jpe?g|webp|gif|avif)|video\/(mp4|webm|quicktime)|application\/pdf|text\/plain)$/;

// Attachments must be reachable by fal's runtime, so uploads go to fal storage and we
// hand back the public URL. In demo mode the file is echoed back as a data URL instead.
export async function POST(req: Request) {
  const session = await requireSession();
  if ("response" in session) return session.response;

  const mode = currentMode();
  if (mode === "live") {
    const decision = await reserve(await db(), limitConfig(), session.id, "upload", 0);
    if (!decision.ok) return refusal(decision);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "The upload could not be read." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No file received." }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "That file is over 25 MB." }, { status: 413 });
  if (!ALLOWED.test(file.type)) {
    return Response.json({ error: "Attach a photo, a video, a PDF or a text file." }, { status: 415 });
  }

  if (mode === "demo") {
    if (file.size > 4 * 1024 * 1024) {
      return Response.json({ error: "Demo mode keeps uploads under 4 MB." }, { status: 413 });
    }
    const b64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    return Response.json({ url: `data:${file.type};base64,${b64}` });
  }

  try {
    const url = await falClient.storage.upload(file);
    logEvent("upload", session.id, { bytes: file.size, type: file.type });
    return Response.json({ url });
  } catch (err) {
    const ev = toErrorEvent(err);
    return Response.json(
      { error: ev.type === "error" ? (ev.hint ?? ev.message) : "Upload failed." },
      { status: 502 },
    );
  }
}
