import type { AgentSnapshot, AttachmentRef } from "./types";

export interface Turn {
  id: string;
  text: string;
  attachments: AttachmentRef[];
  snapshot: AgentSnapshot | null;
  error?: { message: string; hint?: string };
  stopped?: boolean;
  /** The option the user chose when a request produced several. */
  pickedId?: string;
  startedAt: number;
  /** When the latest stream began; excludes time spent waiting for the user's answer. */
  runStartedAt?: number;
  finishedAt?: number;
}

export interface Thread {
  id: string;
  conversationId?: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  turns: Turn[];
}

const KEY = "studio.threads.v1";

export const uid = (): string => crypto.randomUUID();

export function loadThreads(): Thread[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    // A turn that was mid-run when the page closed will never finish: mark it stopped.
    return (parsed as Thread[]).map((t) => ({
      ...t,
      turns: t.turns.map((turn) => {
        const phase = turn.snapshot?.fal.phase;
        const interrupted = phase === "running" || phase === "queued";
        return interrupted ? { ...turn, stopped: true } : turn;
      }),
    }));
  } catch {
    return [];
  }
}

// Inline data URLs of user uploads can be megabytes; keep history small by dropping them.
function slim(threads: Thread[]): Thread[] {
  return threads.slice(0, 60).map((t) => ({
    ...t,
    turns: t.turns.map((turn) => ({
      ...turn,
      attachments: turn.attachments.map((a) =>
        a.url && a.url.startsWith("data:") && a.url.length > 20000 ? { ...a, url: undefined } : a,
      ),
    })),
  }));
}

export function saveThreads(threads: Thread[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(slim(threads)));
  } catch {
    // Storage may be full or blocked (private window). History just won't persist.
  }
}

/** Combines two copies of the history: each conversation keeps whichever copy is newer. */
export function mergeThreads(local: Thread[], server: Thread[]): Thread[] {
  const byId = new Map<string, Thread>();
  for (const t of [...server, ...local]) {
    const have = byId.get(t.id);
    if (!have || t.updatedAt > have.updatedAt) byId.set(t.id, t);
  }
  return [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function titleFrom(text: string): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (!t) return "New chat";
  return t.length > 46 ? `${t.slice(0, 45)}…` : t;
}
