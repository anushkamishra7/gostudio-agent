import "server-only";
import type {
  AgentArtifact,
  AgentInputRequest,
  AgentOperation,
  AgentOutputItem,
  AgentSnapshot,
  AgentStatus,
  AnswerRequest,
  AttachmentRef,
  ChatRequest,
  PlanStep,
} from "./types";

// A simulated fal Agent used ONLY when FAL_MODE=demo. It emits the same snapshot shapes
// as the real SDK (plan block, operations with progress, clarification, approval,
// artifacts) so the UI can be developed and tested without credits. Every render is
// labelled "Demo render" and the UI shows a Demo badge.

const STYLES = {
  photoreal: "Photoreal",
  illustration: "Illustration",
  render3d: "3D render",
  cinematic: "Cinematic",
} as const;
type StyleId = keyof typeof STYLES;
type Ratio = "1:1" | "16:9" | "9:16";

const IMAGE_COST = 0.03;
const VIDEO_COST = 0.4;

const rid = () => Math.random().toString(36).slice(2, 10);

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}


// Real photographs, cropped to each ratio, stand in for generated results so demo mode looks like the product.
// s1 is an orange on a plate; s2 and s3 are green glass bottles. A prompt that names one gets its own photo.
const slug = (r: Ratio) => r.replace(":", "x");
function demoUrl(prompt: string, style: StyleId, ratio: Ratio, shift: number, video: boolean): string {
  const orange = /orange|fruit|plate/i.test(prompt);
  const n = orange ? 1 : 2 + ((hash(prompt + style) + Math.round(shift / 40)) % 2);
  return video ? `/demo/clip-${orange ? "orange" : "bottle"}-${slug(ratio)}.mp4` : `/demo/s${n}-${slug(ratio)}.jpg`;
}

function makeArtifact(
  prompt: string,
  style: StyleId,
  ratio: Ratio,
  opts: { shift?: number; video?: boolean; title: string },
): AgentArtifact {
  return {
    id: `art_${rid()}`,
    type: "fal.artifact",
    kind: "media",
    media_type: opts.video ? "video" : "image",
    revision: 1,
    files: [
      {
        role: "output",
        url: demoUrl(prompt, style, ratio, opts.shift ?? 0, !!opts.video),
        mime_type: opts.video ? "video/mp4" : "image/jpeg",
      },
    ],
    metadata: { title: opts.title, prompt, style, ratio, demo: true },
  };
}

// ---------- scene (snapshot builder) ----------

interface Ctx {
  text: string;
  attachments: AttachmentRef[];
  conversationId: string;
  responseId: string;
}

class Scene {
  private seq = 0;
  items: AgentOutputItem[] = [];
  status: AgentStatus = "queued";
  phase: AgentSnapshot["fal"]["phase"] = "queued";
  est = 0;
  settled = 0;

  constructor(readonly ctx: Ctx) {}

  upsert(item: AgentOutputItem) {
    const i = this.items.findIndex((x) => x.id === item.id);
    if (i >= 0) this.items[i] = item;
    else this.items.push(item);
  }

  setPlan(steps: PlanStep[]) {
    this.upsert({
      id: "msg_plan",
      type: "message",
      role: "assistant",
      status: "completed",
      content: [
        {
          type: "fal.block",
          id: "blk_plan",
          kind: "plan",
          revision: 1,
          fallback_text: steps.map((s) => s.label).join("\n"),
          data: { title: "Plan", steps },
        },
      ],
    });
  }

  say(text: string) {
    this.upsert({
      id: "msg_text",
      type: "message",
      role: "assistant",
      status: "completed",
      content: [{ type: "output_text", text }],
    });
  }

  snap(): AgentSnapshot {
    this.seq += 1;
    const pending = this.items
      .filter((i) => i.type === "fal.input_request" && i.status === "pending")
      .map((i) => i.id);
    const finals = this.items.filter((i) => i.type === "fal.artifact").map((i) => i.id);
    return {
      id: this.ctx.responseId,
      status: this.status,
      output: JSON.parse(JSON.stringify(this.items)) as AgentOutputItem[],
      error: null,
      usage: { cost: { currency: "USD", estimated: this.est, settled: this.settled } },
      fal: {
        conversation_id: this.ctx.conversationId,
        phase: this.phase,
        sequence_number: this.seq,
        pending_input_ids: pending,
        final_artifact_ids: this.phase === "finished" ? finals : [],
      },
    };
  }
}

// ---------- scripted behaviour ----------

const wantsVideo = (t: string) => /\b(video|animate|animation|clip|motion)\b/i.test(t);
const wantsVariations = (t: string) => /\bvariation/i.test(t);
const isVague = (t: string) =>
  t.split(/\s+/).filter(Boolean).length < 6 &&
  !/photo|illustration|3d|cinematic|render|style|16:9|9:16|1:1/i.test(t);

function detectStyle(t: string): StyleId {
  if (/photo/i.test(t)) return "photoreal";
  if (/illustrat|watercolor|cartoon/i.test(t)) return "illustration";
  if (/3d/i.test(t)) return "render3d";
  return "cinematic";
}

function detectRatio(t: string): Ratio {
  if (/9:16|vertical|story|reel/i.test(t)) return "9:16";
  if (/16:9|wide|landscape/i.test(t)) return "16:9";
  return "1:1";
}

function planFor(ctx: Ctx, o: { style: StyleId; ratio: Ratio; video: boolean; editing: boolean }): PlanStep[] {
  const steps: PlanStep[] = [];
  if (ctx.attachments.some((a) => a.kind === "image" || a.kind === "url"))
    steps.push({ id: "s_read", label: "Study your attached reference" });
  if (o.editing) {
    steps.push({ id: "s_sel", label: "Read the selected result" });
    steps.push({ id: "s_apply", label: "Apply your change", detail: "Keeps the composition, changes what you asked" });
  } else {
    steps.push({ id: "s_img", label: "Draft the image", detail: `${STYLES[o.style]} · ${o.ratio}` });
  }
  if (o.video)
    steps.push({
      id: "s_vid",
      label: "Animate it into a short clip",
      detail: "Video runs cost more, so this asks first",
      requires_approval: true,
    });
  steps.push({ id: "s_done", label: "Deliver the results" });
  return steps;
}

function clarifyRequest(status: "pending" | "answered"): AgentInputRequest {
  return {
    id: "clarify",
    type: "fal.input_request",
    kind: "clarification",
    status,
    prompt: "Two quick questions so the first result lands.",
    questions: [
      {
        id: "style",
        text: "Which look do you want?",
        multiple: false,
        allow_text: false,
        options: [
          { id: "photoreal", label: "Photoreal", description: "Looks like a real photograph" },
          { id: "illustration", label: "Illustration", description: "Painted or drawn" },
          { id: "render3d", label: "3D render", description: "Clean, polished CGI" },
          { id: "cinematic", label: "Cinematic", description: "Moody, filmic lighting" },
        ],
      },
      {
        id: "ratio",
        text: "What shape?",
        multiple: false,
        allow_text: false,
        options: [
          { id: "1:1", label: "Square 1:1" },
          { id: "16:9", label: "Wide 16:9" },
          { id: "9:16", label: "Tall 9:16" },
        ],
      },
    ],
  };
}

function approvalRequest(style: StyleId, ratio: Ratio, status: "pending" | "answered" | "rejected"): AgentInputRequest {
  return {
    id: `approve|${style}|${ratio}`,
    type: "fal.input_request",
    kind: "approval",
    status,
    prompt: `Turning this into a video is the expensive step: about $${VIDEO_COST.toFixed(2)} (simulated). Go ahead?`,
    target: { item_id: "op_video", revision: 1 },
    accepted_answers: ["approve", "reject"],
  };
}

async function* work(
  sc: Scene,
  o: { style: StyleId; ratio: Ratio; video: boolean; editing: boolean; variations: boolean; count: number },
  signal: AbortSignal,
): AsyncGenerator<AgentSnapshot> {
  const prompt = sc.ctx.text || "Your image";
  const count = Math.max(o.variations ? 2 : 1, o.count);
  const msgs = ["Queued", "Warming up the model", "Sampling", "Refining details", "Finishing"];

  sc.status = "in_progress";
  sc.phase = "running";

  const imgOp: AgentOperation = {
    id: "op_image",
    type: "fal.operation",
    kind: "generate",
    name: o.editing ? "Edit image" : `Image · ${STYLES[o.style]}`,
    status: "in_progress",
    artifact_ids: [],
    error: null,
    progress: { completed: 0, total: 100, message: "Queued" },
  };
  sc.upsert(imgOp);
  yield sc.snap();
  for (let i = 0; i < msgs.length; i++) {
    await sleep(480, signal);
    if (signal.aborted) return;
    imgOp.progress = { completed: Math.round(((i + 1) / msgs.length) * 100), total: 100, message: msgs[i] };
    sc.upsert({ ...imgOp });
    yield sc.snap();
  }

  const images = Array.from({ length: count }, (_, i) =>
    makeArtifact(prompt, o.style, o.ratio, {
      shift: (o.editing ? 40 : 0) + i * 55,
      title: o.editing ? "Edited version" : count > 1 ? `Option ${i + 1}` : "Image",
    }),
  );
  imgOp.status = "completed";
  imgOp.artifact_ids = images.map((a) => a.id);
  imgOp.progress = { completed: 100, total: 100, message: "Done" };
  sc.upsert({ ...imgOp });
  images.forEach((a) => sc.upsert(a));
  sc.est += IMAGE_COST * count;
  sc.settled += IMAGE_COST * count;
  yield sc.snap();

  if (o.video) {
    const vidOp: AgentOperation = {
      id: "op_video",
      type: "fal.operation",
      kind: "generate",
      name: "Animate into video",
      status: "in_progress",
      artifact_ids: [],
      error: null,
      progress: { completed: 0, total: 100, message: "Queued" },
    };
    sc.upsert(vidOp);
    yield sc.snap();
    for (let i = 0; i < msgs.length; i++) {
      await sleep(640, signal);
      if (signal.aborted) return;
      vidOp.progress = { completed: Math.round(((i + 1) / msgs.length) * 100), total: 100, message: msgs[i] };
      sc.upsert({ ...vidOp });
      yield sc.snap();
    }
    const video = makeArtifact(prompt, o.style, o.ratio, { video: true, title: "5-second clip" });
    vidOp.status = "completed";
    vidOp.artifact_ids = [video.id];
    vidOp.progress = { completed: 100, total: 100, message: "Done" };
    sc.upsert({ ...vidOp });
    sc.upsert(video);
    sc.est += VIDEO_COST;
    sc.settled += VIDEO_COST;
  }

  sc.say(
    o.editing
      ? "Here is the edited version. Want it warmer, cooler, or animated?"
      : o.video
        ? `Done: a ${STYLES[o.style].toLowerCase()} still and a short clip. Say the word to adjust either.`
        : `Here you go: ${STYLES[o.style].toLowerCase()}, ${o.ratio}. I can tweak the lighting, make variations, or animate it.`,
  );
  sc.status = "completed";
  sc.phase = "finished";
  yield sc.snap();
}

export async function* demoChat(req: ChatRequest, signal: AbortSignal): AsyncGenerator<AgentSnapshot> {
  const ctx: Ctx = {
    text: req.text.trim(),
    attachments: req.attachments,
    conversationId: req.conversationId ?? `conv_${rid()}`,
    responseId: `resp_${rid()}`,
  };
  const sc = new Scene(ctx);
  yield sc.snap();
  await sleep(400, signal);
  if (signal.aborted) return;

  const editing = req.attachments.some((a) => a.kind === "artifact");
  const video = wantsVideo(ctx.text);
  const style = detectStyle(ctx.text);
  const ratio = detectRatio(ctx.text);
  const hasRef = req.attachments.length > 0;

  sc.status = "in_progress";
  sc.phase = "running";
  const clarify = req.askFirst !== false && !editing && !hasRef && isVague(ctx.text);
  const steps = planFor(ctx, { style, ratio, video, editing });
  // Until the user chooses a look, don't show a guessed style in the plan.
  sc.setPlan(clarify ? steps.map((s) => (s.id === "s_img" ? { ...s, detail: undefined } : s)) : steps);

  if (clarify) {
    sc.upsert(clarifyRequest("pending"));
    sc.phase = "waiting_for_input";
    yield sc.snap();
    return;
  }
  if (video) {
    sc.upsert(approvalRequest(style, ratio, "pending"));
    sc.phase = "waiting_for_input";
    yield sc.snap();
    return;
  }
  yield sc.snap();
  yield* work(
    sc,
    { style, ratio, video, editing, variations: wantsVariations(ctx.text), count: req.options ?? 1 },
    signal,
  );
}

export async function* demoAnswer(req: AnswerRequest, signal: AbortSignal): AsyncGenerator<AgentSnapshot> {
  const d = req.demo;
  const ctx: Ctx = {
    text: d?.text ?? "",
    attachments: d?.attachments ?? [],
    conversationId: d?.conversationId || `conv_${rid()}`,
    responseId: req.responseId,
  };
  const sc = new Scene(ctx);
  const editing = ctx.attachments.some((a) => a.kind === "artifact");
  const video = wantsVideo(ctx.text);

  let style: StyleId = detectStyle(ctx.text);
  let ratio: Ratio = detectRatio(ctx.text);
  sc.status = "in_progress";
  sc.phase = "running";

  if (req.answer.kind === "answers") {
    for (const a of req.answer.answers) {
      const pick = a.selected_option_ids[0];
      if (a.question_id === "style" && pick in STYLES) style = pick as StyleId;
      if (a.question_id === "ratio" && (pick === "1:1" || pick === "16:9" || pick === "9:16")) ratio = pick;
    }
    sc.setPlan(planFor(ctx, { style, ratio, video, editing }));
    sc.upsert(clarifyRequest("answered"));
    if (video) {
      sc.upsert(approvalRequest(style, ratio, "pending"));
      sc.phase = "waiting_for_input";
      yield sc.snap();
      return;
    }
  } else {
    const [, s, r] = req.inputRequestId.split("|");
    if (s && s in STYLES) style = s as StyleId;
    if (r === "1:1" || r === "16:9" || r === "9:16") ratio = r;
    sc.setPlan(planFor(ctx, { style, ratio, video, editing }));
    if (req.answer.decision === "reject") {
      sc.upsert(approvalRequest(style, ratio, "rejected"));
      sc.say("No problem, I have not run it. Tell me what to change and I will plan again.");
      sc.status = "completed";
      sc.phase = "finished";
      yield sc.snap();
      return;
    }
    sc.upsert(approvalRequest(style, ratio, "answered"));
  }

  yield sc.snap();
  yield* work(
    sc,
    { style, ratio, video, editing, variations: wantsVariations(ctx.text), count: d?.options ?? 1 },
    signal,
  );
}
