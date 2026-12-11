import { connection } from "next/server";
import { db } from "@/lib/db";
import { userForSession } from "@/lib/auth";
import { limitConfig, usageFor, type UsageView } from "@/lib/limits";
import { ensureSession } from "@/lib/session";
import { currentMode, videoEnabled } from "@/lib/server-stream";

// Called when the page opens: makes sure this browser has a session cookie, and reports the
// mode, what is left of today's budget and who is signed in. It must run per request, never be prerendered.
export async function GET() {
  await connection();
  const id = await ensureSession();
  const mode = currentMode();
  const client = await db();
  let usage: UsageView | null = null;
  if (mode === "live") usage = await usageFor(client, limitConfig(), id);
  const user = await userForSession(client, id);
  return Response.json({
    mode,
    video: videoEnabled(),
    voice: !!process.env.SARVAM_API_KEY,
    usage,
    user: user ? { email: user.email } : null,
  });
}
