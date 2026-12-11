import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Visitor identity: a random id in a cookie, signed so it cannot be guessed or
// forged. It scopes history and usage limits; an account (see auth.ts) owns one such id.

export const SESSION_COOKIE = "studio_sid";
export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 365;

export function newSessionId(): string {
  return randomBytes(16).toString("hex");
}

function mac(id: string, key: string): string {
  return createHmac("sha256", key).update(`session:${id}`).digest("base64url");
}

export function signSession(id: string, key: string): string {
  return `${id}.${mac(id, key)}`;
}

/** Returns the session id if the cookie value is intact, otherwise null. */
export function verifySession(value: string | undefined | null, key: string): string | null {
  if (!value) return null;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = value.slice(0, dot);
  if (!/^[a-f0-9]{32}$/.test(id)) return null;
  const given = Buffer.from(value.slice(dot + 1));
  const expected = Buffer.from(mac(id, key));
  if (given.length !== expected.length) return null;
  return timingSafeEqual(given, expected) ? id : null;
}

/**
 * The signing key: SESSION_SECRET if set, otherwise derived from the fal key (already a
 * secret), otherwise a fixed development value that is refused in production.
 */
export function resolveSecret(env: Record<string, string | undefined>): string {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  const fal = env.FAL_KEY || env.FAL_KEY_SECRET;
  if (fal) return createHmac("sha256", fal).update("studio-session-key-v1").digest("hex");
  if (env.NODE_ENV === "production") {
    throw new Error("Set SESSION_SECRET (or FAL_KEY) so session cookies can be signed.");
  }
  return "development-only-secret";
}
