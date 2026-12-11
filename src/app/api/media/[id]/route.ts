import { db } from "@/lib/db";
import { MEDIA_ID } from "@/lib/media-core";
import { requireSession } from "@/lib/session";

// A saved result, served only to the visitor who owns it.
export async function GET(_req: Request, ctx: RouteContext<"/api/media/[id]">) {
  const session = await requireSession();
  if ("response" in session) return session.response;
  const { id } = await ctx.params;
  if (!MEDIA_ID.test(id)) return new Response("Not found", { status: 404 });

  const result = await (await db()).execute({
    sql: "SELECT mime, bytes FROM media WHERE id = ? AND session_id = ?",
    args: [id, session.id],
  });
  const row = result.rows[0];
  if (!row) return new Response("Not found", { status: 404 });

  return new Response(Buffer.from(row.bytes as ArrayBuffer), {
    headers: {
      "Content-Type": String(row.mime),
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
