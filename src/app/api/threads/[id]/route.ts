import { db } from "@/lib/db";
import { readJson } from "@/lib/http";
import { requireSession } from "@/lib/session";
import { MAX_THREAD_BYTES, MAX_THREADS_PER_SESSION, prepareThread, THREAD_ID } from "@/lib/threads";

// Saves one conversation. The browser sends the whole thing; the session id scopes it, so one
// visitor can never overwrite or read another's.
export async function PUT(req: Request, ctx: RouteContext<"/api/threads/[id]">) {
  const session = await requireSession();
  if ("response" in session) return session.response;
  const { id } = await ctx.params;
  if (!THREAD_ID.test(id)) return Response.json({ error: "Invalid conversation id." }, { status: 400 });

  const raw = await readJson(req, MAX_THREAD_BYTES + 10_000);
  if (!raw.ok) return raw.response;
  const prepared = prepareThread(raw.value, id);
  if (!prepared.ok) return Response.json({ error: prepared.error }, { status: 400 });

  const client = await db();
  const existing = await client.execute({
    sql: "SELECT 1 FROM threads WHERE session_id = ? AND id = ?",
    args: [session.id, id],
  });
  if (existing.rows.length === 0) {
    const count = await client.execute({ sql: "SELECT COUNT(*) AS n FROM threads WHERE session_id = ?", args: [session.id] });
    if (Number(count.rows[0].n) >= MAX_THREADS_PER_SESSION) {
      return Response.json({ error: "Too many saved conversations. Delete some first." }, { status: 409 });
    }
  }

  await client.execute({
    sql: `INSERT INTO threads (session_id, id, title, data, updated_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT (session_id, id) DO UPDATE SET title = excluded.title, data = excluded.data, updated_at = excluded.updated_at`,
    args: [session.id, id, prepared.thread.title, prepared.json, Math.round(prepared.thread.updatedAt)],
  });
  return Response.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/threads/[id]">) {
  const session = await requireSession();
  if ("response" in session) return session.response;
  const { id } = await ctx.params;
  if (!THREAD_ID.test(id)) return Response.json({ error: "Invalid conversation id." }, { status: 400 });

  await (await db()).execute({ sql: "DELETE FROM threads WHERE session_id = ? AND id = ?", args: [session.id, id] });
  return Response.json({ ok: true });
}
