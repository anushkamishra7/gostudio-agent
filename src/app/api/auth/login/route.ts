import { connection } from "next/server";
import { db } from "@/lib/db";
import { loginLocked, recordLoginFailure, userByEmail } from "@/lib/auth";
import { DUMMY_HASH, MAX_PASSWORD, normalizeEmail, verifyPassword } from "@/lib/auth-core";
import { logEvent, readJson } from "@/lib/http";
import { readSession, setSession } from "@/lib/session";

const WRONG = "That email and password don't match. Check them and try again.";

// Signs in: points this browser's session cookie at the account's session.
export async function POST(req: Request) {
  await connection();
  const body = await readJson(req, 4096);
  if (!body.ok) return body.response;
  const { email: rawEmail, password } = (body.value ?? {}) as { email?: unknown; password?: unknown };
  if (typeof rawEmail !== "string" || typeof password !== "string" || !rawEmail.trim() || !password) {
    return Response.json({ error: "Enter your email and password." }, { status: 400 });
  }
  const email = normalizeEmail(rawEmail);
  if (password.length > MAX_PASSWORD) return Response.json({ error: WRONG }, { status: 401 });

  const client = await db();
  if (await loginLocked(client, email)) {
    return Response.json(
      { error: "Too many attempts for this email. Wait fifteen minutes and try again.", code: "locked" },
      { status: 429, headers: { "Retry-After": "900" } },
    );
  }

  const user = await userByEmail(client, email);
  // Always run one hash, so an unknown email takes as long as a wrong password.
  const ok = await verifyPassword(password, user?.passHash ?? DUMMY_HASH);
  if (!user || !ok) {
    await recordLoginFailure(client, email);
    return Response.json({ error: WRONG }, { status: 401 });
  }

  const previous = await readSession();
  await setSession(user.sessionId);
  logEvent("login", user.sessionId);
  // "switched" tells the page this browser was holding someone else's (or anonymous) chats.
  return Response.json({ ok: true, email: user.email, switched: previous !== user.sessionId });
}
