import type { AgentAnswer, AnswerRequest, AttachmentRef, ChatRequest, SelectRequest } from "./types";

// Every request body is parsed here before it can reach fal or the database. Nothing from the
// browser is trusted: sizes, counts and shapes are all checked.

export const MAX_TEXT = 4000;
export const MAX_ATTACHMENTS = 6;

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max ? v : null);

function parseAttachment(raw: unknown, allowData: boolean): AttachmentRef | null {
  if (!isObj(raw)) return null;
  const kind = raw.kind;
  if (kind !== "image" && kind !== "video" && kind !== "file" && kind !== "url" && kind !== "artifact") return null;
  const name = str(raw.name, 200);
  if (name === null) return null;
  const out: AttachmentRef = { kind, name };

  // A reference to an earlier result only needs its id. Its link may be a saved copy on this
  // app (a relative path), which means nothing to fal, so it is not read here.
  if (kind === "artifact") {
    const id = str(raw.artifactId, 200);
    if (id === null || !/^[\w.-]+$/.test(id)) return null;
    out.artifactId = id;
    return out;
  }

  if (raw.url !== undefined) {
    const url = str(raw.url, 2000);
    if (url === null) return null;
    const web = /^https?:\/\//i.test(url);
    if (!web && !(allowData && url.startsWith("data:"))) return null;
    out.url = url;
  }
  if (raw.mime !== undefined) {
    const mime = str(raw.mime, 100);
    if (mime === null) return null;
    out.mime = mime;
  }
  if (raw.artifactId !== undefined) {
    const id = str(raw.artifactId, 200);
    if (id === null || !/^[\w.-]+$/.test(id)) return null;
    out.artifactId = id;
  }
  if ((kind === "url" || kind === "image") && !out.url) return null;
  return out;
}

export function parseChatRequest(raw: unknown, opts: { allowData: boolean }): Parsed<ChatRequest> {
  if (!isObj(raw)) return { ok: false, error: "The request was not understood." };
  const text = raw.text === undefined ? "" : str(raw.text, MAX_TEXT);
  if (text === null) return { ok: false, error: `Keep the message under ${MAX_TEXT} characters.` };

  const rawAtt = raw.attachments === undefined ? [] : raw.attachments;
  if (!Array.isArray(rawAtt) || rawAtt.length > MAX_ATTACHMENTS) {
    return { ok: false, error: `Attach at most ${MAX_ATTACHMENTS} items.` };
  }
  const attachments: AttachmentRef[] = [];
  for (const a of rawAtt) {
    const parsed = parseAttachment(a, opts.allowData);
    if (!parsed) return { ok: false, error: "One of the attachments was not valid." };
    attachments.push(parsed);
  }
  if (!text.trim() && attachments.length === 0) return { ok: false, error: "Say what you want, or attach something." };

  const value: ChatRequest = { text, attachments };
  if (raw.conversationId !== undefined) {
    const id = str(raw.conversationId, 100);
    if (id === null || !/^[\w.-]+$/.test(id)) return { ok: false, error: "Invalid conversation." };
    value.conversationId = id;
  }
  if (raw.quality !== undefined) {
    if (raw.quality !== "draft" && raw.quality !== "standard" && raw.quality !== "best") {
      return { ok: false, error: "Unknown quality." };
    }
    value.quality = raw.quality;
  }
  if (raw.options !== undefined) {
    if (raw.options !== 1 && raw.options !== 2 && raw.options !== 4) return { ok: false, error: "Options must be 1, 2 or 4." };
    value.options = raw.options;
  }
  if (raw.askFirst !== undefined) {
    if (typeof raw.askFirst !== "boolean") return { ok: false, error: "Invalid ask-first setting." };
    value.askFirst = raw.askFirst;
  }
  return { ok: true, value };
}

function parseAnswer(raw: unknown): AgentAnswer | null {
  if (!isObj(raw)) return null;
  if (raw.kind === "approval") {
    return raw.decision === "approve" || raw.decision === "reject" ? { kind: "approval", decision: raw.decision } : null;
  }
  if (raw.kind !== "answers" || !Array.isArray(raw.answers) || raw.answers.length < 1 || raw.answers.length > 20) return null;
  const answers: Extract<AgentAnswer, { kind: "answers" }>["answers"] = [];
  for (const a of raw.answers) {
    if (!isObj(a)) return null;
    const qid = str(a.question_id, 100);
    if (qid === null || !Array.isArray(a.selected_option_ids) || a.selected_option_ids.length > 20) return null;
    const ids = a.selected_option_ids.filter((x): x is string => typeof x === "string" && x.length <= 100);
    if (ids.length !== a.selected_option_ids.length) return null;
    const entry: (typeof answers)[number] = { question_id: qid, selected_option_ids: ids };
    if (a.text !== undefined) {
      const t = str(a.text, 2000);
      if (t === null) return null;
      entry.text = t;
    }
    answers.push(entry);
  }
  return { kind: "answers", answers };
}

export function parseAnswerRequest(raw: unknown): Parsed<AnswerRequest> {
  if (!isObj(raw)) return { ok: false, error: "The request was not understood." };
  const responseId = str(raw.responseId, 200);
  const inputRequestId = str(raw.inputRequestId, 300);
  const answer = parseAnswer(raw.answer);
  if (!responseId || !inputRequestId || !answer) return { ok: false, error: "That answer was not valid." };
  const value: AnswerRequest = { responseId, inputRequestId, answer };
  if (isObj(raw.demo)) {
    // Only used by the simulated agent; shape-checked loosely and bounded.
    const text = str(raw.demo.text, MAX_TEXT) ?? "";
    value.demo = {
      text,
      attachments: [],
      conversationId: str(raw.demo.conversationId, 100) ?? "",
      options: raw.demo.options === 2 || raw.demo.options === 4 ? raw.demo.options : 1,
    };
  }
  return { ok: true, value };
}

export function parseSelectRequest(raw: unknown): Parsed<SelectRequest> {
  if (!isObj(raw)) return { ok: false, error: "The request was not understood." };
  const responseId = str(raw.responseId, 200);
  const artifactId = str(raw.artifactId, 200);
  if (!responseId || !artifactId || typeof raw.sequenceNumber !== "number" || !Number.isFinite(raw.sequenceNumber)) {
    return { ok: false, error: "That selection was not valid." };
  }
  return { ok: true, value: { responseId, artifactId, sequenceNumber: raw.sequenceNumber } };
}
