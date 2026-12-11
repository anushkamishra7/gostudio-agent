import assert from "node:assert/strict";
import { test } from "node:test";
import { needsBrief } from "./brief";
import { MAX_ATTACHMENTS, MAX_TEXT, parseAnswerRequest, parseChatRequest, parseSelectRequest } from "./validate";

const live = { allowData: false };

test("a normal chat request is accepted", () => {
  const r = parseChatRequest({ text: "a red fox", quality: "draft", options: 2, askFirst: false, attachments: [] }, live);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value.options, 2);
});

test("rejects oversize text, too many attachments, and empty requests", () => {
  assert.equal(parseChatRequest({ text: "x".repeat(MAX_TEXT + 1) }, live).ok, false);
  const many = Array.from({ length: MAX_ATTACHMENTS + 1 }, () => ({ kind: "url", name: "a", url: "https://a.com" }));
  assert.equal(parseChatRequest({ text: "hi", attachments: many }, live).ok, false);
  assert.equal(parseChatRequest({ text: "   ", attachments: [] }, live).ok, false);
  assert.equal(parseChatRequest("nope", live).ok, false);
});

test("rejects bad enums so they cannot reach pricing or the agent", () => {
  assert.equal(parseChatRequest({ text: "hi", quality: "ultra" }, live).ok, false);
  assert.equal(parseChatRequest({ text: "hi", options: 50 }, live).ok, false);
  assert.equal(parseChatRequest({ text: "hi", askFirst: "yes" }, live).ok, false);
  assert.equal(parseChatRequest({ text: "hi", conversationId: "../x" }, live).ok, false);
});

test("attachment URLs must be web links; data URLs only in demo mode", () => {
  const att = (url: string) => ({ text: "hi", attachments: [{ kind: "image", name: "a", url }] });
  assert.equal(parseChatRequest(att("https://v3.fal.media/a.png"), live).ok, true);
  assert.equal(parseChatRequest(att("javascript:alert(1)"), live).ok, false);
  assert.equal(parseChatRequest(att("file:///etc/passwd"), live).ok, false);
  assert.equal(parseChatRequest(att("data:image/png;base64,AAAA"), live).ok, false);
  assert.equal(parseChatRequest(att("data:image/png;base64,AAAA"), { allowData: true }).ok, true);
});

test("an artifact attachment may carry a saved-copy link, which is ignored", () => {
  const r = parseChatRequest(
    { text: "edit", attachments: [{ kind: "artifact", name: "a", artifactId: "abc", url: "/api/media/0123456789abcdef0123456789abcdef" }] },
    live,
  );
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value.attachments[0].url, undefined);
});

test("an artifact attachment needs an id", () => {
  assert.equal(parseChatRequest({ text: "edit", attachments: [{ kind: "artifact", name: "a" }] }, live).ok, false);
  assert.equal(parseChatRequest({ text: "edit", attachments: [{ kind: "artifact", name: "a", artifactId: "abc123" }] }, live).ok, true);
});

test("answers are checked for shape and size", () => {
  const ok = parseAnswerRequest({
    responseId: "r1",
    inputRequestId: "i1",
    answer: { kind: "answers", answers: [{ question_id: "q1", selected_option_ids: ["o1"] }] },
  });
  assert.equal(ok.ok, true);
  assert.equal(parseAnswerRequest({ responseId: "r", inputRequestId: "i", answer: { kind: "approval", decision: "approve" } }).ok, true);
  assert.equal(parseAnswerRequest({ responseId: "r", inputRequestId: "i", answer: { kind: "approval", decision: "maybe" } }).ok, false);
  assert.equal(parseAnswerRequest({ responseId: "r", inputRequestId: "i", answer: { kind: "answers", answers: [] } }).ok, false);
  assert.equal(parseAnswerRequest({ responseId: "r", answer: { kind: "approval", decision: "approve" } }).ok, false);
});

test("a selection needs ids and a numeric sequence", () => {
  assert.equal(parseSelectRequest({ responseId: "r", artifactId: "a", sequenceNumber: 3 }).ok, true);
  assert.equal(parseSelectRequest({ responseId: "r", artifactId: "a", sequenceNumber: "3" }).ok, false);
  assert.equal(parseSelectRequest({}).ok, false);
});

test("needsBrief asks for thin prompts only", () => {
  assert.equal(needsBrief("Coffee shop poster", false), true);
  assert.equal(needsBrief("Bakery logo", false), true);
  assert.equal(needsBrief("A cinematic wide shot of a red fox crossing a snowy ridge at dawn", false), false);
  assert.equal(needsBrief("a mug, square photo", false), false);
  assert.equal(needsBrief("make it red", true), false);
  assert.equal(needsBrief("", false), false);
});
