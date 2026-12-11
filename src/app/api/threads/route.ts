import { connection } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { MAX_THREADS_PER_SESSION } from "@/lib/threads";

// This visitor's saved conversations, newest first.
export async function GET() {
  await connection();
  const session = await requireSession();
  if ("response" in session) return session.response;

  const result = await (await db()).execute({
    sql: "SELECT data FROM threads WHERE session_id = ? ORDER BY updated_at DESC LIMIT ?",
    args: [session.id, MAX_THREADS_PER_SESSION],
  });
  const threads = result.rows.flatMap((row) => {
    try {
      return [JSON.parse(String(row.data)) as unknown];
    } catch {
      return []; // a damaged row is skipped, not fatal
    }
  });
  return Response.json({ threads });
}
