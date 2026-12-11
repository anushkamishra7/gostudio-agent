// Checks and trims a conversation before it is stored. Pure, so it can be tested.

export const MAX_THREAD_BYTES = 1_500_000;
export const MAX_THREADS_PER_SESSION = 100;
export const THREAD_ID = /^[\w-]{8,64}$/;

export interface StoredThread {
  id: string;
  title: string;
  updatedAt: number;
  [key: string]: unknown;
}

type Result = { ok: true; thread: StoredThread; json: string } | { ok: false; error: string };

export function prepareThread(raw: unknown, expectedId: string): Result {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { ok: false, error: "Not a conversation." };
  const t = raw as Record<string, unknown>;
  if (t.id !== expectedId) return { ok: false, error: "Conversation id mismatch." };
  if (typeof t.title !== "string" || t.title.length > 300) return { ok: false, error: "Invalid title." };
  if (typeof t.updatedAt !== "number" || !Number.isFinite(t.updatedAt)) return { ok: false, error: "Invalid timestamp." };
  if (!Array.isArray(t.turns) || t.turns.length > 300) return { ok: false, error: "Invalid turns." };

  // Uploaded images can arrive as large inline data URLs; they are not worth keeping.
  const turns = (t.turns as Array<Record<string, unknown>>).map((turn) => {
    const atts = Array.isArray(turn.attachments) ? (turn.attachments as Array<Record<string, unknown>>) : [];
    return {
      ...turn,
      attachments: atts.map((a) =>
        typeof a.url === "string" && a.url.startsWith("data:") && a.url.length > 20_000 ? { ...a, url: undefined } : a,
      ),
    };
  });

  const thread = { ...t, turns } as unknown as StoredThread;
  const json = JSON.stringify(thread);
  if (json.length > MAX_THREAD_BYTES) return { ok: false, error: "That conversation is too large to store." };
  return { ok: true, thread, json };
}
