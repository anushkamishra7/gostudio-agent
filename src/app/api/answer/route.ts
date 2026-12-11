import { agent } from "@/lib/fal";
import { demoAnswer } from "@/lib/demo";
import { db } from "@/lib/db";
import { logEvent, readJson, refusal } from "@/lib/http";
import { limitConfig, reserve } from "@/lib/limits";
import { requireSession } from "@/lib/session";
import { currentMode, sseResponse, streamUntilWaiting } from "@/lib/server-stream";
import type { StreamEvent } from "@/lib/types";
import { parseAnswerRequest } from "@/lib/validate";

export const maxDuration = 300;

type AnswerArg = Parameters<typeof agent.responses.answer>[1];

// Answers a clarification question or an approval, then resumes streaming the same response.
export async function POST(req: Request) {
  const session = await requireSession();
  if ("response" in session) return session.response;

  const raw = await readJson(req, 100_000);
  if (!raw.ok) return raw.response;
  const parsed = parseAnswerRequest(raw.value);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  const body = parsed.value;

  const mode = currentMode();
  if (mode === "live") {
    // The cost of the run was already charged when the request started, so an answer only
    // counts against the rate limit and the master switch.
    const decision = await reserve(await db(), limitConfig(), session.id, "answer", 0);
    if (!decision.ok) {
      logEvent("answer_refused", session.id, { reason: decision.reason });
      return refusal(decision);
    }
    logEvent("answer", session.id, { kind: body.answer.kind });
  }

  return sseResponse(
    mode,
    req.signal,
    async function* (): AsyncGenerator<StreamEvent> {
      if (mode === "demo") {
        for await (const snapshot of demoAnswer(body, req.signal)) yield { type: "snapshot", snapshot };
        return;
      }
      // The idempotency key makes a retried click safe: the decision is never applied twice.
      await agent.responses.answer(
        body.responseId,
        { input_request_id: body.inputRequestId, answer: body.answer } as AnswerArg,
        { idempotencyKey: crypto.randomUUID() },
      );
      // The agent may ask again (for example an approval after a clarification).
      yield* streamUntilWaiting((signal) => agent.responses.stream(body.responseId, { signal }), req.signal);
    },
    body.inputRequestId,
  );
}
