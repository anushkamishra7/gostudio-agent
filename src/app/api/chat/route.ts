import { agent } from "@/lib/fal";
import { demoChat } from "@/lib/demo";
import { looksLikeImageUrl } from "@/lib/draft";
import { ASK_FIRST_INSTRUCTION, needsBrief } from "@/lib/brief";
import { allowedModelsHint, tierOf, worstCaseUsd } from "@/lib/quality";
import { db } from "@/lib/db";
import { logEvent, readJson, refusal } from "@/lib/http";
import { limitConfig, reserve } from "@/lib/limits";
import { requireSession } from "@/lib/session";
import { currentMode, sseResponse, streamUntilWaiting } from "@/lib/server-stream";
import { parseChatRequest } from "@/lib/validate";
import type { AttachmentRef, ChatRequest, StreamEvent } from "@/lib/types";

export const maxDuration = 300;

type AgentRequestArg = Parameters<typeof agent.stream>[0];

// Builds the SDK input: a plain string for text-only, otherwise one user message whose
// content parts reference attachments by URL or by an earlier result's artifact id.
function buildRequest(body: ChatRequest): AgentRequestArg {
  const tier = tierOf(body.quality);
  let text = body.text.trim();
  const parts: Array<Record<string, unknown>> = [];

  for (const a of body.attachments) {
    parts.push(...attachmentParts(a, (extra) => (text += extra)));
  }

  // Editing has no model preference in the SDK's settings (only generation tasks do), so
  // the chosen tier's edit model is requested in words.
  // FAL_EDIT_MODEL pins one edit model for every tier, for example google/nano-banana-3/edit
  // once the key is allowed to call it (today fal refuses it for the issued key).
  const editModel = process.env.FAL_EDIT_MODEL?.trim() || tier.edit;
  if (body.attachments.some((a) => a.kind === "artifact")) {
    text += `\n\n(For this edit, use ${editModel}.)`;
  }

  // Several options per request: asked for in words, since the SDK has no count setting.
  const options = body.options ?? 1;
  if (options > 1) {
    text += `\n\n(Make ${options} distinct options as ${options} separate images, so I can pick one.)`;
  }

  // The SDK's own on_ambiguity setting did not make the agent ask about a thin prompt (it
  // generated four images for "Coffee shop poster"), but an instruction does, and the answer
  // comes back as a structured clarification the interface renders as choices.
  if ((body.askFirst ?? true) && needsBrief(body.text, body.attachments.length > 0)) {
    text += `\n\n${ASK_FIRST_INSTRUCTION}`;
  }

  if (!text) text = "Use the attached media.";
  text += `\n\n${allowedModelsHint(process.env.FAL_EDIT_MODEL?.trim())}`;

  const conversation = body.conversationId ? { conversation: body.conversationId } : {};
  const fal = {
    on_ambiguity: "ask",
    generation_settings_overrides: {
      // Pin the text-to-image model so the agent does not default to the priciest one, or try
      // a model this key cannot call and lose time on a refused first attempt. This is a
      // preference: the agent can still pick another (it did for a text-heavy poster).
      preferredModels: { "text-to-image": tier.generate },
      // So the spend is confirmed before it happens whenever it could be large: several
      // options, the Best tier, or the agent drifting to a pricier model than pinned. The
      // approval card shows the agent's own estimate.
      reviewBeforeGenerating: options > 1 || tier.id === "best",
    },
  };

  if (parts.length === 0) return { input: text, ...conversation, fal } as AgentRequestArg;

  return {
    input: [{ role: "user", content: [{ type: "input_text", text: text || "Use the attached media." }, ...parts] }],
    ...conversation,
    fal,
  } as unknown as AgentRequestArg;
}

function attachmentParts(a: AttachmentRef, appendText: (s: string) => void): Array<Record<string, unknown>> {
  if (a.kind === "artifact" && a.artifactId) {
    return [{ type: "fal.input_artifact", artifact_id: a.artifactId }];
  }
  if (!a.url) return [];
  if (a.kind === "image") return [{ type: "input_image", image_url: a.url }];
  if (a.kind === "video" || a.kind === "file") {
    return [{ type: "input_file", file_url: a.url, ...(a.mime ? { mime_type: a.mime } : {}) }];
  }
  // A pasted link to an image is passed as an image; any other link is added to the prompt
  // so the agent can read the page.
  if (looksLikeImageUrl(a.url)) return [{ type: "input_image", image_url: a.url }];
  appendText(`\n\nReference link: ${a.url}`);
  return [];
}

export async function POST(req: Request) {
  const session = await requireSession();
  if ("response" in session) return session.response;

  const mode = currentMode();
  const raw = await readJson(req, 200_000);
  if (!raw.ok) return raw.response;
  const parsed = parseChatRequest(raw.value, { allowData: mode === "demo" });
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  const body: ChatRequest = parsed.value;

  // Live mode spends real credit, so it is charged against the visitor's and the shared budget
  // before anything is sent to fal. Demo mode is free and unlimited.
  if (mode === "live") {
    const cost = worstCaseUsd(tierOf(body.quality), body.options ?? 1);
    const decision = await reserve(await db(), limitConfig(), session.id, "chat", cost);
    if (!decision.ok) {
      logEvent("chat_refused", session.id, { reason: decision.reason });
      return refusal(decision);
    }
    logEvent("chat", session.id, {
      quality: body.quality,
      options: body.options ?? 1,
      askFirst: body.askFirst ?? true,
      attachments: body.attachments.length,
      chars: body.text.length,
      reservedUsd: cost,
    });
  }

  return sseResponse(mode, req.signal, async function* (): AsyncGenerator<StreamEvent> {
    if (mode === "demo") {
      for await (const snapshot of demoChat(body, req.signal)) yield { type: "snapshot", snapshot };
      return;
    }
    yield* streamUntilWaiting((signal) => agent.stream(buildRequest(body), { signal }), req.signal);
  });
}
