import "server-only";
import { cookies } from "next/headers";
import {
  newSessionId,
  resolveSecret,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SEC,
  signSession,
  verifySession,
} from "./session-core";

/** The signed-in browser's session id, or null if the cookie is missing or tampered with. */
export async function readSession(): Promise<string | null> {
  const jar = await cookies();
  return verifySession(jar.get(SESSION_COOKIE)?.value, resolveSecret(process.env));
}

/** Points this browser at a session: a new one, or an account's on login. */
export async function setSession(id: string): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, signSession(id, resolveSecret(process.env)), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  });
}

/** Forgets this browser's session (log out). The next page load starts a fresh, empty one. */
export async function clearSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/** Reads the session, creating one (and setting the cookie) if there is none. */
export async function ensureSession(): Promise<string> {
  const existing = await readSession();
  if (existing) return existing;
  const id = newSessionId();
  await setSession(id);
  return id;
}

/** For routes that need a session: returns the id, or a ready 401 response. */
export async function requireSession(): Promise<{ id: string } | { response: Response }> {
  const id = await readSession();
  if (id) return { id };
  return { response: Response.json({ error: "No session. Reload the page.", code: "no_session" }, { status: 401 }) };
}
