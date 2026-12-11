import assert from "node:assert/strict";
import { test } from "node:test";
import { newSessionId, resolveSecret, signSession, verifySession } from "./session-core";

const KEY = "k".repeat(32);

test("a signed session verifies and returns its id", () => {
  const id = newSessionId();
  assert.equal(verifySession(signSession(id, KEY), KEY), id);
});

test("a tampered id or signature is rejected", () => {
  const id = newSessionId();
  const other = newSessionId();
  const cookie = signSession(id, KEY);
  assert.equal(verifySession(cookie.replace(id, other), KEY), null);
  assert.equal(verifySession(`${cookie}x`, KEY), null);
  assert.equal(verifySession(`${id}.`, KEY), null);
});

test("a cookie signed with a different key is rejected", () => {
  const id = newSessionId();
  assert.equal(verifySession(signSession(id, KEY), "another-key"), null);
});

test("junk and empty values are rejected", () => {
  assert.equal(verifySession(undefined, KEY), null);
  assert.equal(verifySession("", KEY), null);
  assert.equal(verifySession("not-a-cookie", KEY), null);
  assert.equal(verifySession("../../etc.passwd", KEY), null);
});

test("session ids are 32 hex characters and unique", () => {
  const a = newSessionId();
  assert.match(a, /^[a-f0-9]{32}$/);
  assert.notEqual(a, newSessionId());
});

test("the signing secret prefers SESSION_SECRET, falls back to the fal key, refuses to guess in production", () => {
  assert.equal(resolveSecret({ SESSION_SECRET: "abc" }), "abc");
  const fromFal = resolveSecret({ FAL_KEY: "id:secret" });
  assert.notEqual(fromFal, "id:secret");
  assert.equal(fromFal, resolveSecret({ FAL_KEY: "id:secret" }));
  assert.equal(resolveSecret({ NODE_ENV: "development" }), "development-only-secret");
  assert.throws(() => resolveSecret({ NODE_ENV: "production" }));
});
