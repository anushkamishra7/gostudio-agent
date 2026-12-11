import { createHash } from "node:crypto";

// Rules for copying a result out of fal into our own storage. Pure, so it can be tested.

export const MAX_MEDIA_BYTES = 15 * 1024 * 1024;
export const MAX_MEDIA_PER_SESSION = 300;
export const MAX_INGEST_ITEMS = 8;

// Raster images and common video only. SVG is deliberately absent: served from our own origin
// it could run script.
const SAFE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "video/mp4", "video/webm"]);

/** True only for https links on fal's own media hosts, so the server cannot be pointed elsewhere. */
export function isFalMediaUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  return host === "fal.media" || host.endsWith(".fal.media");
}

/** The stored type for a response content-type, or null if it is not safe to serve. */
export function safeMediaType(contentType: string | null): string | null {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  const normalized = type === "image/jpg" ? "image/jpeg" : type;
  return SAFE_TYPES.has(normalized) ? normalized : null;
}

/** A stable id per visitor and source, so ingesting the same result twice stores it once. */
export function mediaId(sessionId: string, url: string): string {
  return createHash("sha256").update(`${sessionId}|${url}`).digest("hex").slice(0, 32);
}

export const MEDIA_ID = /^[a-f0-9]{32}$/;
