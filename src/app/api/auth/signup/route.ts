import { randomBytes } from "node:crypto";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { userForSession } from "@/lib/auth";
import { hashPassword, isEmail, MAX_PASSWORD, normalizeEmail, passwordOk } from "@/lib/auth-core";
import { logEvent, readJson } from "@/lib/http";
import { ensureSession, setSession } from "@/lib/session";
import { newSessionId } from "@/lib/session-core";

// Creates an account. It adopts this browser's session, so chats made before signing up stay.
// If the browser is already signed in to another account, the new one gets a fresh session.
export async function POST(req: Request) {
  await connection();
  const body = await readJson(req, 4096);
  if (!body.ok) return body.response;
  const { email: rawEmail, password } = (body.value ?? {}) as { email?: unknown; password?: unknown };
  if (typeof rawEmail !== "string" || typeof password !== "string") {
    return Response.json({ error: "Enter an email and a password." }, { status: 400 });
  }
  const email = normalizeEmail(rawEmail);
  if (!isEmail(email)) {
    return Response.json({ error: "Enter a valid email address.", field: "email" }, { status: 400 });
  }
  if (!passwordOk(password)) {
    const tooLong = password.length > MAX_PASSWORD;
    return Response.json(
      {
        error: tooLong ? `Use ${MAX_PASSWORD} characters or fewer.` : "Use at least 8 characters, with a letter and a number.",
        field: "password",
      },
      { status: 400 },
    );
  }

  const client = await db();
  const taken = await client.execute({ sql: "SELECT 1 FROM users WHERE email = ?", args: [email] });
  if (taken.rows.length > 0) {
    return Response.json(
      { error: "An account with this email already exists. Log in instead.", field: "email", code: "exists" },
      { status: 409 },
    );
  }

  let sessionId = await ensureSession();
  let fresh = false;
  if (await userForSession(client, sessionId)) {
    sessionId = newSessionId();
    fresh = true;
  }

  try {
    await client.execute({
      sql: "INSERT INTO users (id, email, pass_hash, session_id, created_at) VALUES (?, ?, ?, ?, ?)",
      args: [randomBytes(12).toString("hex"), email, await hashPassword(password), sessionId, Date.now()],
    });
  } catch {
    // Lost a race with another signup for the same email.
    return Response.json(
      { error: "An account with this email already exists. Log in instead.", field: "email", code: "exists" },
      { status: 409 },
    );
  }
  if (fresh) await setSession(sessionId);
  logEvent("signup", sessionId);
  return Response.json({ ok: true, email, fresh });
}
