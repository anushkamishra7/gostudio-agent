import { db } from "@/lib/db";
import { logEvent, readJson } from "@/lib/http";
import {
  isFalMediaUrl,
  MAX_INGEST_ITEMS,
  MAX_MEDIA_BYTES,
  MAX_MEDIA_PER_SESSION,
  mediaId,
  safeMediaType,
} from "@/lib/media-core";
import { requireSession } from "@/lib/session";

export const maxDuration = 60;

// Reads a response body but gives up once it passes the size cap, so a huge file cannot fill memory.
async function readCapped(res: Response, max: number): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > max || !res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

// Copies finished results into our own storage, because fal's links expire. The browser sends
// artifact ids with their fal URLs; it gets back a stable URL on this app for each one it could copy.
export async function POST(req: Request) {
  const session = await requireSession();
  if ("response" in session) return session.response;

  const raw = await readJson(req, 20_000);
  if (!raw.ok) return raw.response;
  const items = (raw.value as { items?: unknown })?.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_INGEST_ITEMS) {
    return Response.json({ error: `Send between 1 and ${MAX_INGEST_ITEMS} items.` }, { status: 400 });
  }

  const client = await db();
  const have = await client.execute({ sql: "SELECT COUNT(*) AS n FROM media WHERE session_id = ?", args: [session.id] });
  let stored = Number(have.rows[0].n);

  const media: Record<string, string> = {};
  for (const item of items) {
    const artifactId = (item as { id?: unknown })?.id;
    const url = (item as { url?: unknown })?.url;
    if (typeof artifactId !== "string" || typeof url !== "string" || artifactId.length > 200) continue;
    if (!isFalMediaUrl(url)) continue;

    const id = mediaId(session.id, url);
    const exists = await client.execute({ sql: "SELECT 1 FROM media WHERE id = ? AND session_id = ?", args: [id, session.id] });
    if (exists.rows.length > 0) {
      media[artifactId] = `/api/media/${id}`;
      continue;
    }
    if (stored >= MAX_MEDIA_PER_SESSION) continue;

    try {
      // redirect: "error" so a link on fal's host cannot bounce the server to somewhere else.
      const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000) });
      if (!res.ok) continue;
      const mime = safeMediaType(res.headers.get("content-type"));
      if (!mime) continue;
      const bytes = await readCapped(res, MAX_MEDIA_BYTES);
      if (!bytes) continue;
      await client.execute({
        sql: "INSERT OR IGNORE INTO media (id, session_id, mime, bytes, source_url, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        args: [id, session.id, mime, bytes, url, Date.now()],
      });
      stored += 1;
      media[artifactId] = `/api/media/${id}`;
      logEvent("media_saved", session.id, { bytes: bytes.length, mime });
    } catch {
      // An expired or unreachable link is simply not copied; the original URL keeps working until it expires.
    }
  }
  return Response.json({ media });
}
