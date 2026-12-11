import { connection } from "next/server";
import { clearSession } from "@/lib/session";

// Forgets the session cookie. The page also clears the chats it kept in this browser.
export async function POST() {
  await connection();
  await clearSession();
  return Response.json({ ok: true });
}
