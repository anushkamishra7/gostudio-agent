import { agent } from "@/lib/fal";
import { readJson } from "@/lib/http";
import { requireSession } from "@/lib/session";
import { currentMode, toErrorEvent } from "@/lib/server-stream";

// Closing the stream only stops watching; this asks fal to stop the work (and the spend).
export async function POST(req: Request) {
  const session = await requireSession();
  if ("response" in session) return session.response;

  const raw = await readJson(req, 2_000);
  if (!raw.ok) return raw.response;
  const responseId =
    typeof raw.value === "object" && raw.value !== null ? (raw.value as { responseId?: unknown }).responseId : undefined;
  if (typeof responseId !== "string" || responseId.length === 0 || responseId.length > 200) {
    return Response.json({ error: "responseId is required." }, { status: 400 });
  }
  if (currentMode() === "demo") return Response.json({ ok: true });

  try {
    await agent.responses.cancel(responseId);
    return Response.json({ ok: true });
  } catch (err) {
    const ev = toErrorEvent(err);
    return Response.json({ ok: false, error: ev.type === "error" ? ev.message : "cancel failed" }, { status: 502 });
  }
}
