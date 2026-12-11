import { agent } from "@/lib/fal";
import { readJson } from "@/lib/http";
import { requireSession } from "@/lib/session";
import { currentMode, toErrorEvent } from "@/lib/server-stream";
import { parseSelectRequest } from "@/lib/validate";

// Records which result the user chose when a request produced several, so the pick is
// kept on fal's side too. A conflict just means the response moved on; the local pick stands.
export async function POST(req: Request) {
  const session = await requireSession();
  if ("response" in session) return session.response;

  const raw = await readJson(req, 10_000);
  if (!raw.ok) return raw.response;
  const parsed = parseSelectRequest(raw.value);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  const body = parsed.value;
  if (currentMode() === "demo") return Response.json({ ok: true });

  try {
    await agent.responses.selectFinalArtifacts(body.responseId, {
      artifact_ids: [body.artifactId],
      expected_sequence_number: body.sequenceNumber,
    });
    return Response.json({ ok: true });
  } catch (err) {
    const ev = toErrorEvent(err);
    return Response.json(
      { ok: false, error: ev.type === "error" ? ev.message : "select failed" },
      { status: 502 },
    );
  }
}
