import type {
  AgentArtifact,
  AgentInputRequest,
  AgentOperation,
  AgentSnapshot,
  ArtifactFile,
  PlanStep,
} from "./types";

export interface SnapshotView {
  text: string;
  plan: { title?: string; steps: PlanStep[] } | null;
  operations: AgentOperation[];
  artifacts: AgentArtifact[];
  pending: AgentInputRequest[];
  waiting: boolean;
  finished: boolean;
  costUsd: number | null;
}

// The SDK's convenience getters (output_text, artifacts, pending_inputs) are not part of
// the JSON we receive, so everything is derived from the plain `output` array.
export function deriveView(s: AgentSnapshot): SnapshotView {
  const text: string[] = [];
  let plan: SnapshotView["plan"] = null;
  const operations: AgentOperation[] = [];
  const artifacts: AgentArtifact[] = [];
  const pending: AgentInputRequest[] = [];

  for (const item of s.output) {
    if (item.type === "message") {
      for (const part of item.content) {
        if (part.type === "output_text") {
          text.push(part.text);
        } else if (part.type === "fal.block" && part.kind === "plan") {
          const data = part.data as { title?: string; steps?: PlanStep[] };
          if (Array.isArray(data.steps)) plan = { title: data.title, steps: data.steps };
        }
      }
    } else if (item.type === "fal.operation") {
      operations.push(item);
    } else if (item.type === "fal.artifact") {
      if (item.files && item.files.length > 0) artifacts.push(item);
    } else if (item.type === "fal.input_request") {
      if (item.status === "pending") pending.push(item);
    }
  }

  const cost = s.usage?.cost;
  const costUsd = cost ? (cost.settled ?? cost.estimated ?? null) : null;

  return {
    text: text.join("\n\n").trim(),
    plan,
    operations,
    artifacts,
    pending,
    waiting: s.fal.phase === "waiting_for_input" || pending.length > 0,
    finished: s.fal.phase === "finished",
    costUsd,
  };
}

export function primaryFile(a: AgentArtifact): ArtifactFile | null {
  if (!a.files || a.files.length === 0) return null;
  return a.files.find((f) => f.role === "output") ?? a.files[0];
}

export function isVideoArtifact(a: AgentArtifact): boolean {
  const f = primaryFile(a);
  return a.media_type === "video" || !!f?.mime_type.startsWith("video/");
}

export function formatUsd(n: number): string {
  return n < 0.01 && n > 0 ? "<$0.01" : `$${n.toFixed(2)}`;
}
