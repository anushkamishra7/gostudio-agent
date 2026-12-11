import "server-only";
import { mkdirSync } from "node:fs";
import { createClient, type Client } from "@libsql/client";
import { SCHEMA } from "./schema";

// DATABASE_URL defaults to a local file. For hosting, point it at a Turso database
// (libsql://...) and set DATABASE_AUTH_TOKEN (or use the TURSO_* names Vercel sets); the code is identical.
let ready: Promise<Client> | null = null;

export function db(): Promise<Client> {
  ready ??= (async () => {
    // DATABASE_URL, or the names Vercel's Turso integration sets.
    const url = process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || "file:.data/studio.db";
    if (url.startsWith("file:") && !url.includes(":memory:")) mkdirSync(".data", { recursive: true });
    const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN });
    await client.executeMultiple(SCHEMA);
    return client;
  })().catch((err) => {
    ready = null; // let the next request retry instead of caching a failure
    throw err;
  });
  return ready;
}
