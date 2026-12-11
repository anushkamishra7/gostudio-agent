// Quality tiers map to the models GoStudio's key allows. Prices are fal's published
// per-image figures (checked 2026-12-09); the point of tiers is to let the user spend
// little while exploring and more only for a final.

export type QualityId = "draft" | "standard" | "best";

export interface Tier {
  id: QualityId;
  label: string;
  blurb: string;
  /** Endpoint pinned for text-to-image through fal.generation_settings_overrides. */
  generate: string;
  /** Endpoint the agent is asked to use when editing an existing result. */
  edit: string;
  approxUsd: number;
}

export const TIERS: Tier[] = [
  {
    id: "draft",
    label: "Draft",
    blurb: "Fastest and cheapest, for exploring ideas",
    generate: "fal-ai/flux/schnell",
    edit: "fal-ai/nano-banana/edit",
    approxUsd: 0.003,
  },
  {
    id: "standard",
    label: "Standard",
    blurb: "Good quality at a low price",
    generate: "fal-ai/nano-banana",
    edit: "fal-ai/nano-banana/edit",
    approxUsd: 0.04,
  },
  {
    id: "best",
    label: "Best",
    blurb: "Highest quality, for a final",
    generate: "fal-ai/nano-banana-2",
    edit: "fal-ai/nano-banana-2/edit",
    approxUsd: 0.08,
  },
];

export const DEFAULT_QUALITY: QualityId = "standard";

/**
 * What a request is charged against the daily budget. It uses at least $0.04 per image even
 * on Draft, because the agent can drift to a pricier model than the one pinned (it did for a
 * logo), so the budget is a ceiling and not a hope.
 */
export function worstCaseUsd(tier: Tier, options: number): number {
  return options * Math.max(tier.approxUsd, 0.04);
}

// The agent otherwise tries models this key cannot call (nano-banana-2.1, nano-banana-pro),
// each costing about ten seconds before the refusal. GPT Image 2 is left out on purpose: fal
// lists its price as "1 unit", which is unclear and may be high.
export function allowedModelsHint(editOverride?: string): string {
  const edits = ["fal-ai/nano-banana/edit", "fal-ai/nano-banana-2/edit"];
  if (editOverride && !edits.includes(editOverride)) edits.push(editOverride);
  return `(Only these image models are available: fal-ai/flux/schnell, fal-ai/flux/dev, fal-ai/nano-banana and fal-ai/nano-banana-2 for generating; ${edits.join(" and ")} for editing. Do not try any other model.)`;
}

// How many distinct options one request should produce, so the user can pick a favourite.
export type OptionsCount = 1 | 2 | 4;
export const OPTION_COUNTS: OptionsCount[] = [1, 2, 4];

/** Which tier a finished result came from, from the model recorded in its metadata. */
export function tierIdForModel(model: unknown): QualityId | null {
  if (typeof model !== "string") return null;
  if (model.startsWith("fal-ai/flux/schnell")) return "draft";
  if (
    model.startsWith("fal-ai/nano-banana-2") ||
    model.startsWith("google/nano-banana-3") ||
    model.startsWith("openai/gpt-image-2")
  ) {
    return "best";
  }
  if (model.startsWith("fal-ai/nano-banana") || model.startsWith("fal-ai/flux/dev")) return "standard";
  return null;
}

export function tierOf(id: string | undefined): Tier {
  return TIERS.find((t) => t.id === id) ?? TIERS.find((t) => t.id === DEFAULT_QUALITY)!;
}

const MODEL_LABELS: Record<string, string> = {
  "fal-ai/flux/schnell": "FLUX Schnell",
  "fal-ai/flux/dev": "FLUX Dev",
  "fal-ai/nano-banana": "Nano Banana",
  "fal-ai/nano-banana/edit": "Nano Banana Edit",
  "fal-ai/nano-banana-2": "Nano Banana 2",
  "fal-ai/nano-banana-2/edit": "Nano Banana 2 Edit",
  "openai/gpt-image-2": "GPT Image 2",
  "openai/gpt-image-2/edit": "GPT Image 2 Edit",
  "google/nano-banana-3": "Nano Banana 3",
  "google/nano-banana-3/edit": "Nano Banana 3 Edit",
};

/** A readable name for the model that made a result, or null if unknown. */
export function modelLabel(endpoint: unknown): string | null {
  if (typeof endpoint !== "string" || !endpoint) return null;
  return MODEL_LABELS[endpoint] ?? endpoint.split("/").slice(-2).join(" ");
}

const KEY = "studio.quality.v1";
const OPTIONS_KEY = "studio.options.v1";
const ASK_KEY = "studio.askfirst.v1";

export function loadAskFirst(): boolean {
  try {
    return window.localStorage.getItem(ASK_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveAskFirst(on: boolean): void {
  try {
    window.localStorage.setItem(ASK_KEY, on ? "on" : "off");
  } catch {
    // storage blocked or full
  }
}

export function loadOptions(): OptionsCount {
  try {
    const v = Number(window.localStorage.getItem(OPTIONS_KEY));
    if (v === 1 || v === 2 || v === 4) return v;
  } catch {
    // storage blocked
  }
  return 1;
}

export function saveOptions(n: OptionsCount): void {
  try {
    window.localStorage.setItem(OPTIONS_KEY, String(n));
  } catch {
    // storage blocked or full
  }
}

export function loadQuality(): QualityId {
  try {
    const v = window.localStorage.getItem(KEY);
    if (v === "draft" || v === "standard" || v === "best") return v;
  } catch {
    // storage blocked
  }
  return DEFAULT_QUALITY;
}

export function saveQuality(q: QualityId): void {
  try {
    window.localStorage.setItem(KEY, q);
  } catch {
    // storage blocked or full: the choice just won't persist
  }
}
