import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Password hashing (server only: uses node:crypto), plus the shared rules re-exported. Kept free
// of Next.js so it can be unit-tested.

export { MAX_EMAIL, MIN_PASSWORD, MAX_PASSWORD, normalizeEmail, isEmail, passwordChecks, passwordOk } from "./auth-rules";

const KEY_LEN = 64;

// scrypt defaults (N=16384, r=8, p=1): about 16 MB and a few tens of milliseconds per hash.
function derive(pw: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(pw.normalize("NFKC"), salt, KEY_LEN, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

/** Stored as "scrypt$<salt>$<hash>", both base64url. */
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(pw, salt);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const key = await derive(pw, Buffer.from(salt, "base64url"));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** A well-formed hash that matches nothing, so a login for an unknown email costs one real scrypt. */
export const DUMMY_HASH = `scrypt$${"A".repeat(22)}$${"A".repeat(86)}`;
