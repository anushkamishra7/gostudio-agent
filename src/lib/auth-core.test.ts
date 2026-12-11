import { test } from "node:test";
import assert from "node:assert/strict";
import { DUMMY_HASH, hashPassword, isEmail, normalizeEmail, passwordChecks, passwordOk, verifyPassword } from "./auth-core";

test("emails are trimmed, lowercased and checked", () => {
  assert.equal(normalizeEmail("  Ana@Example.COM "), "ana@example.com");
  assert.equal(isEmail("ana@example.com"), true);
  assert.equal(isEmail("ana@example"), false);
  assert.equal(isEmail("ana example@x.com"), false);
});

test("password rules", () => {
  assert.equal(passwordOk("short1"), false);
  assert.equal(passwordOk("longenough"), false);
  assert.equal(passwordOk("12345678"), false);
  assert.equal(passwordOk("mountain7"), true);
  assert.equal(passwordOk("a1" + "x".repeat(300)), false);
  assert.deepEqual(
    passwordChecks("abc").map((c) => c.ok),
    [false, true, false],
  );
});

test("hash and verify", async () => {
  const h = await hashPassword("mountain7");
  assert.match(h, /^scrypt\$[\w-]+\$[\w-]+$/);
  assert.equal(await verifyPassword("mountain7", h), true);
  assert.equal(await verifyPassword("mountain8", h), false);
  assert.equal(await verifyPassword("mountain7", "garbage"), false);
  assert.equal(await verifyPassword("mountain7", DUMMY_HASH), false);
  assert.notEqual(await hashPassword("mountain7"), h, "each hash is salted");
});
