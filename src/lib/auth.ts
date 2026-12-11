import "server-only";
import { createHash } from "node:crypto";
import type { Client } from "@libsql/client";

// Accounts on top of sessions. An account owns exactly one session id: signing up adopts the
// browser's current session (so its chats come along), and logging in points the browser's
// cookie at the account's session.

export interface User {
  id: string;
  email: string;
}

export async function userForSession(client: Client, sessionId: string): Promise<User | null> {
  const r = await client.execute({ sql: "SELECT id, email FROM users WHERE session_id = ?", args: [sessionId] });
  const row = r.rows[0];
  return row ? { id: String(row.id), email: String(row.email) } : null;
}

export async function userByEmail(
  client: Client,
  email: string,
): Promise<(User & { passHash: string; sessionId: string }) | null> {
  const r = await client.execute({
    sql: "SELECT id, email, pass_hash, session_id FROM users WHERE email = ?",
    args: [email],
  });
  const row = r.rows[0];
  return row
    ? { id: String(row.id), email: String(row.email), passHash: String(row.pass_hash), sessionId: String(row.session_id) }
    : null;
}

// Failed logins are counted per email in request_log under a hashed key, so the log never holds
// the address itself. Ten failures in fifteen minutes locks that email out until the window passes.
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const FAIL_LIMIT = 10;

const failKey = (email: string) => `login:${createHash("sha256").update(email).digest("hex").slice(0, 32)}`;

export async function loginLocked(client: Client, email: string, now = Date.now()): Promise<boolean> {
  const r = await client.execute({
    sql: "SELECT COUNT(*) AS n FROM request_log WHERE session_id = ? AND kind = 'login_fail' AND ts > ?",
    args: [failKey(email), now - FAIL_WINDOW_MS],
  });
  return Number(r.rows[0]?.n ?? 0) >= FAIL_LIMIT;
}

export async function recordLoginFailure(client: Client, email: string, now = Date.now()): Promise<void> {
  await client.execute({
    sql: "INSERT INTO request_log (session_id, kind, usd, ts) VALUES (?, 'login_fail', 0, ?)",
    args: [failKey(email), now],
  });
}
