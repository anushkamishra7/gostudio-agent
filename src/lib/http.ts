import "server-only";
import type { Decision } from "./limits";

/** Reads a JSON body without trusting its size. */
export async function readJson(req: Request, maxBytes: number): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxBytes) {
    return { ok: false, response: Response.json({ error: "That request is too large." }, { status: 413 }) };
  }
  let text: string;
  try {
    text = await req.text();
  } catch {
    return { ok: false, response: Response.json({ error: "The request could not be read." }, { status: 400 }) };
  }
  if (text.length > maxBytes) {
    return { ok: false, response: Response.json({ error: "That request is too large." }, { status: 413 }) };
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, response: Response.json({ error: "The request was not valid JSON." }, { status: 400 }) };
  }
}

/** The response for a refused request: 429 for limits, 503 when generation is switched off. */
export function refusal(d: Extract<Decision, { ok: false }>): Response {
  return Response.json(
    { error: d.message, code: d.reason },
    { status: d.reason === "disabled" ? 503 : 429, headers: { "Retry-After": String(d.retryAfterSec) } },
  );
}

/** One structured line per request, with no personal data: the session is shortened. */
export function logEvent(evt: string, sessionId: string, fields: Record<string, unknown> = {}): void {
  console.info(JSON.stringify({ evt, sid: sessionId.slice(0, 8), ...fields }));
}
