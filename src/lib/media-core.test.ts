import assert from "node:assert/strict";
import { test } from "node:test";
import { isFalMediaUrl, mediaId, MEDIA_ID, safeMediaType } from "./media-core";
import { prepareThread, THREAD_ID } from "./threads";

test("only https links on fal's media hosts may be downloaded", () => {
  assert.equal(isFalMediaUrl("https://v3b.fal.media/files/b/x.png"), true);
  assert.equal(isFalMediaUrl("https://fal.media/files/x.png"), true);
  assert.equal(isFalMediaUrl("http://v3b.fal.media/x.png"), false);
  assert.equal(isFalMediaUrl("https://evil.com/fal.media/x.png"), false);
  assert.equal(isFalMediaUrl("https://fal.media.evil.com/x.png"), false);
  assert.equal(isFalMediaUrl("https://notfal.media/x.png"), false);
  assert.equal(isFalMediaUrl("https://user:pw@v3b.fal.media/x.png"), false);
  assert.equal(isFalMediaUrl("https://v3b.fal.media:8443/x.png"), false);
  assert.equal(isFalMediaUrl("https://127.0.0.1/x.png"), false);
  assert.equal(isFalMediaUrl("file:///etc/passwd"), false);
  assert.equal(isFalMediaUrl("not a url"), false);
});

test("only raster images and common video are served from our origin", () => {
  assert.equal(safeMediaType("image/png"), "image/png");
  assert.equal(safeMediaType("image/jpg; charset=binary"), "image/jpeg");
  assert.equal(safeMediaType("video/mp4"), "video/mp4");
  assert.equal(safeMediaType("image/svg+xml"), null);
  assert.equal(safeMediaType("text/html"), null);
  assert.equal(safeMediaType(null), null);
});

test("media ids are stable per visitor and source and look like ids", () => {
  const a = mediaId("s1", "https://v3b.fal.media/a.png");
  assert.equal(a, mediaId("s1", "https://v3b.fal.media/a.png"));
  assert.notEqual(a, mediaId("s2", "https://v3b.fal.media/a.png"));
  assert.match(a, MEDIA_ID);
  assert.equal(MEDIA_ID.test("../../x"), false);
});

const good = { id: "abcdef12-0000", title: "A chat", updatedAt: 1, turns: [{ id: "t1", attachments: [] }] };

test("a well-formed conversation is accepted", () => {
  assert.equal(prepareThread(good, "abcdef12-0000").ok, true);
});

test("a conversation cannot be saved under another id or with bad fields", () => {
  assert.equal(prepareThread(good, "other-id-000").ok, false);
  assert.equal(prepareThread({ ...good, title: 5 }, good.id).ok, false);
  assert.equal(prepareThread({ ...good, turns: "x" }, good.id).ok, false);
  assert.equal(prepareThread({ ...good, updatedAt: NaN }, good.id).ok, false);
  assert.equal(prepareThread(null, good.id).ok, false);
  assert.equal(prepareThread([], good.id).ok, false);
});

test("a huge conversation is refused and big inline images are dropped", () => {
  const big = "x".repeat(1_600_000);
  assert.equal(prepareThread({ ...good, turns: [{ id: "t", note: big, attachments: [] }] }, good.id).ok, false);
  const withImage = {
    ...good,
    turns: [{ id: "t", attachments: [{ kind: "image", name: "a", url: `data:image/png;base64,${"A".repeat(30_000)}` }] }],
  };
  const r = prepareThread(withImage, good.id);
  assert.equal(r.ok, true);
  if (r.ok) {
    const turns = r.thread.turns as Array<{ attachments: Array<{ url?: string }> }>;
    assert.equal(turns[0].attachments[0].url, undefined);
  }
});

test("conversation ids accept uuids and refuse path tricks", () => {
  assert.equal(THREAD_ID.test("3f2b8c1e-9d4a-4b6e-8a1f-0c2d3e4f5a6b"), true);
  assert.equal(THREAD_ID.test("../../etc"), false);
  assert.equal(THREAD_ID.test("a"), false);
});
