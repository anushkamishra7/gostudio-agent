import "server-only";
import type { AgentSnapshot, AppMode, StreamEvent } from "./types";

// FAL_MODE=demo swaps the real fal Agent for a clearly labelled simulated one, so the
// interface can be built and tested without spending credits. Default is the real agent.
export function currentMode(): AppMode {
  return process.env.FAL_MODE === "demo" ? "demo" : "live";
}

// Video is off for the real agent unless FAL_VIDEO=1, because the key GoStudio issued has
// no video models. Demo mode keeps it on so the whole interface can still be shown.
export function videoEnabled(): boolean {
  return currentMode() === "demo" || process.env.FAL_VIDEO === "1";
}

// Pick only plain data fields; the SDK view object also carries getters we don't serialize.
export function toSnapshot(r: unknown): AgentSnapshot {
  const v = r as AgentSnapshot;
  return {
    id: v.id,
    status: v.status,
    output: v.output,
    error: v.error ?? null,
    usage: v.usage ?? null,
    fal: { ...v.fal },
  };
}

/**
 * Relays fal's snapshots, and stops as soon as the agent is waiting for the user.
 *
 * fal keeps the stream open while a cost approval is pending, which would leave the page
 * "running" with its Approve button disabled. Returning from the loop is not enough, because
 * closing the SDK's iterator waits for its next value; aborting the SDK's own request is.
 * Aborting only stops watching, it does not cancel the run: the answer resumes it.
 */
export async function* streamUntilWaiting(
  open: (signal: AbortSignal) => AsyncIterable<unknown>,
  outer: AbortSignal,
): AsyncGenerator<StreamEvent> {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  outer.addEventListener("abort", onAbort, { once: true });
  try {
    for await (const r of open(ctrl.signal)) {
      yield { type: "snapshot", snapshot: toSnapshot(r) };
    }
  } catch (err) {
    // Our own abort surfaces as an error from the SDK; anything else is real.
    if (!ctrl.signal.aborted) throw err;
  } finally {
    // Also runs when the relay stops listening early: release the SDK's request.
    ctrl.abort();
    outer.removeEventListener("abort", onAbort);
  }
}

// Same test the page uses: the phase can still read "running" while an approval is pending.
// After the user answers, the first snapshots can still show the request they just answered,
// so that one is ignored and only a new question counts as waiting.
function isWaiting(ev: StreamEvent, ignoreRequestId?: string): boolean {
  if (ev.type !== "snapshot") return false;
  const s = ev.snapshot;
  const pending = s.output.filter(
    (i) => i.type === "fal.input_request" && i.status === "pending" && i.id !== ignoreRequestId,
  );
  if (ignoreRequestId) return pending.length > 0;
  return s.fal.phase === "waiting_for_input" || pending.length > 0;
}

export function toErrorEvent(err: unknown): StreamEvent {
  const e = err as { status?: number; message?: string };
  const message = e?.message ?? "Something went wrong talking to fal.";
  const status = typeof e?.status === "number" ? e.status : undefined;
  let hint: string | undefined;

  if (status === 401) {
    hint = "fal rejected the API key. Check FAL_KEY in .env.local (it should look like id:secret).";
  } else if (status === 403 && /locked/i.test(message)) {
    hint =
      "Your fal account is locked, usually because the credit balance is zero. Add credits, or use a key from an account that has them.";
  } else if (status === 403 && /AGENT/i.test(message)) {
    hint = "This key lacks Agent access. Create a key that includes it (a Full access key worked in testing).";
  } else if (status === 429) {
    hint = "fal is rate limiting this account. Wait a moment and try again.";
  }
  return { type: "error", message, status, hint };
}

export function sseResponse(
  mode: AppMode,
  signal: AbortSignal,
  run: () => AsyncGenerator<StreamEvent>,
  /** The request the user just answered, so a stale copy of it does not end the stream. */
  answeredRequestId?: string,
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: StreamEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          // Client went away; nothing to do.
        }
      };
      send({ type: "meta", mode });
      const it = run();
      try {
        // Iterated by hand so the browser connection can close the moment the agent is waiting
        // for the user, without waiting for the SDK's iterator to wind down (it does not, while
        // a cost approval is pending).
        while (!signal.aborted) {
          const { value, done } = await it.next();
          if (done) break;
          send(value);
          if (isWaiting(value, answeredRequestId)) break;
        }
      } catch (err) {
        if (!signal.aborted) send(toErrorEvent(err));
      } finally {
        // Not awaited on purpose: cleanup of the upstream stream continues in the background.
        void Promise.resolve(it.return?.(undefined)).catch(() => {});
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Agent-Mode": mode,
    },
  });
}
