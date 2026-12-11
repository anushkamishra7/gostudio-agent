import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@libsql/client";
import { dayStart, limitConfig, reserve, usageFor, type LimitConfig } from "./limits";
import { SCHEMA } from "./schema";

async function freshDb() {
  const c = createClient({ url: ":memory:" });
  await c.executeMultiple(SCHEMA);
  return c;
}

const base: LimitConfig = {
  disabled: false,
  sessionPerMinute: 100,
  sessionDailyRequests: 100,
  sessionDailyUploads: 100,
  sessionDailyVoice: 100,
  sessionDailyUsd: 1,
  globalDailyUsd: 10,
};
const NOW = Date.UTC(2026, 11, 9, 12, 0, 0);

test("allows a request under every limit and records it", async () => {
  const c = await freshDb();
  const d = await reserve(c, base, "s1", "chat", 0.1, NOW);
  assert.equal(d.ok, true);
  const u = await usageFor(c, base, "s1", NOW);
  assert.equal(u.usdLeft, 0.9);
  assert.equal(u.requestsLeft, 99);
});

test("a session cannot spend past its daily budget", async () => {
  const c = await freshDb();
  assert.equal((await reserve(c, base, "s1", "chat", 0.6, NOW)).ok, true);
  const d = await reserve(c, base, "s1", "chat", 0.6, NOW + 1000);
  assert.equal(d.ok, false);
  if (!d.ok) assert.equal(d.reason, "daily_budget");
});

test("one visitor's spending does not use up another's budget", async () => {
  const c = await freshDb();
  await reserve(c, base, "s1", "chat", 0.9, NOW);
  assert.equal((await reserve(c, base, "s2", "chat", 0.9, NOW)).ok, true);
});

test("the global budget stops everyone, however many sessions", async () => {
  const c = await freshDb();
  const cfg = { ...base, sessionDailyUsd: 5, globalDailyUsd: 1 };
  assert.equal((await reserve(c, cfg, "s1", "chat", 0.7, NOW)).ok, true);
  const d = await reserve(c, cfg, "s2", "chat", 0.7, NOW);
  assert.equal(d.ok, false);
  if (!d.ok) assert.equal(d.reason, "global_budget");
});

test("per-minute rate limit applies and then clears", async () => {
  const c = await freshDb();
  const cfg = { ...base, sessionPerMinute: 2 };
  assert.equal((await reserve(c, cfg, "s1", "chat", 0, NOW)).ok, true);
  assert.equal((await reserve(c, cfg, "s1", "chat", 0, NOW + 1000)).ok, true);
  const d = await reserve(c, cfg, "s1", "chat", 0, NOW + 2000);
  assert.equal(d.ok, false);
  if (!d.ok) assert.equal(d.reason, "rate");
  assert.equal((await reserve(c, cfg, "s1", "chat", 0, NOW + 61_000)).ok, true);
});

test("daily request cap counts chats only, not answers", async () => {
  const c = await freshDb();
  const cfg = { ...base, sessionDailyRequests: 2 };
  await reserve(c, cfg, "s1", "chat", 0, NOW);
  await reserve(c, cfg, "s1", "answer", 0, NOW + 1);
  await reserve(c, cfg, "s1", "answer", 0, NOW + 2);
  assert.equal((await reserve(c, cfg, "s1", "chat", 0, NOW + 3)).ok, true);
  const d = await reserve(c, cfg, "s1", "chat", 0, NOW + 4);
  assert.equal(d.ok, false);
  if (!d.ok) assert.equal(d.reason, "daily_requests");
});

test("limits reset at the next UTC day", async () => {
  const c = await freshDb();
  await reserve(c, base, "s1", "chat", 0.95, NOW);
  assert.equal((await reserve(c, base, "s1", "chat", 0.2, NOW + 1000)).ok, false);
  const tomorrow = dayStart(NOW) + 24 * 3600 * 1000 + 5000;
  assert.equal((await reserve(c, base, "s1", "chat", 0.2, tomorrow)).ok, true);
});

test("the master switch refuses everything", async () => {
  const c = await freshDb();
  const d = await reserve(c, { ...base, disabled: true }, "s1", "chat", 0, NOW);
  assert.equal(d.ok, false);
  if (!d.ok) assert.equal(d.reason, "disabled");
});

test("a denied request is not recorded and uploads have their own cap", async () => {
  const c = await freshDb();
  const cfg = { ...base, sessionDailyUploads: 1 };
  assert.equal((await reserve(c, cfg, "s1", "upload", 0, NOW)).ok, true);
  const d = await reserve(c, cfg, "s1", "upload", 0, NOW + 1);
  assert.equal(d.ok, false);
  const rows = await c.execute("SELECT COUNT(*) AS n FROM request_log");
  assert.equal(Number(rows.rows[0].n), 1);
});

test("two simultaneous requests cannot both fit under one budget", async () => {
  const c = await freshDb();
  const cfg = { ...base, sessionDailyUsd: 1 };
  const results = await Promise.all([
    reserve(c, cfg, "s1", "chat", 0.7, NOW),
    reserve(c, cfg, "s1", "chat", 0.7, NOW),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
});

test("limitConfig reads overrides and ignores junk", () => {
  const cfg = limitConfig({ LIMIT_SESSION_DAILY_USD: "2.5", LIMIT_GLOBAL_DAILY_USD: "nope", GENERATION_DISABLED: "1" });
  assert.equal(cfg.sessionDailyUsd, 2.5);
  assert.equal(cfg.globalDailyUsd, 5);
  assert.equal(cfg.disabled, true);
});

test("voice translations have their own daily cap and do not touch the budget", async () => {
  const c = await freshDb();
  const cfg = { ...base, sessionDailyVoice: 2 };
  assert.equal((await reserve(c, cfg, "s1", "voice", 0, NOW)).ok, true);
  assert.equal((await reserve(c, cfg, "s1", "voice", 0, NOW + 1)).ok, true);
  const third = await reserve(c, cfg, "s1", "voice", 0, NOW + 2);
  assert.equal(third.ok, false);
  if (!third.ok) assert.equal(third.reason, "daily_voice");
  // A chat is still allowed: the cap is per kind.
  assert.equal((await reserve(c, cfg, "s1", "chat", 0.01, NOW + 3)).ok, true);
});
