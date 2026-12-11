// Subset of the fal Agent SDK response types (alpha, @fal-ai/client 1.11.0-alpha.4),
// copied by shape from https://fal.ai/docs/documentation/agent/sdk/types so client
// components can use them without importing the server-only SDK.

export type JsonObject = Record<string, unknown>;

export type AgentStatus =
  | "queued"
  | "in_progress"
  | "completed"
  | "incomplete"
  | "failed"
  | "cancelled";

export interface AgentFailure {
  code: string;
  message: string;
}

export interface PlanStep {
  id: string;
  label: string;
  detail?: string;
  endpoint_id?: string;
  requires_approval?: boolean;
}

export interface TextPart {
  type: "output_text";
  text: string;
}

export interface BlockPart {
  type: "fal.block";
  id: string;
  kind: string;
  revision: number;
  fallback_text: string;
  data: JsonObject;
}

export interface AgentMessage {
  id: string;
  type: "message";
  role: "assistant";
  status: "in_progress" | "completed" | "incomplete";
  content: Array<TextPart | BlockPart>;
}

export interface AgentOperation {
  id: string;
  type: "fal.operation";
  kind: string;
  name: string;
  status: "queued" | "in_progress" | "completed" | "failed" | "cancelled";
  artifact_ids: string[];
  error: AgentFailure | null;
  progress?: { completed: number; total?: number; message?: string };
}

export interface ArtifactFile {
  role: string;
  url: string;
  mime_type: string;
  url_expires_at?: string | null;
}

export interface AgentArtifact {
  id: string;
  type: "fal.artifact";
  kind: "media" | "file" | "data" | "composition";
  media_type?: "image" | "video" | "audio" | "3d";
  revision: 1;
  produced_by?: string;
  files?: ArtifactFile[];
  metadata?: JsonObject;
}

export interface AgentQuestion {
  id: string;
  text: string;
  multiple: boolean;
  options: Array<{ id: string; label: string; description?: string }>;
  allow_text: boolean;
}

interface InputRequestBase {
  id: string;
  type: "fal.input_request";
  status: "pending" | "answered" | "rejected" | "expired" | "cancelled";
  prompt: string;
  expires_at?: string;
}

export type AgentInputRequest = InputRequestBase &
  (
    | { kind: "clarification"; questions: AgentQuestion[] }
    | {
        kind: "approval";
        target: { item_id: string; revision: number };
        accepted_answers: Array<"approve" | "reject">;
      }
  );

export type AgentAnswer =
  | {
      kind: "answers";
      answers: Array<{
        question_id: string;
        selected_option_ids: string[];
        text?: string;
      }>;
    }
  | { kind: "approval"; decision: "approve" | "reject" };

export type AgentOutputItem =
  | AgentMessage
  | AgentOperation
  | AgentArtifact
  | AgentInputRequest;

export interface AgentSnapshot {
  id: string;
  status: AgentStatus;
  output: AgentOutputItem[];
  error: AgentFailure | null;
  usage: {
    cost?: {
      currency: "USD";
      estimated?: number | null;
      reserved?: number | null;
      settled?: number | null;
    };
  } | null;
  fal: {
    conversation_id: string;
    phase: "queued" | "running" | "waiting_for_input" | "cancelling" | "finished";
    sequence_number: number;
    pending_input_ids: string[];
    final_artifact_ids: string[];
  };
}

// ---- Wire format between this app's browser and its API routes ----

export interface AttachmentRef {
  kind: "image" | "video" | "file" | "url" | "artifact";
  name: string;
  url?: string;
  mime?: string;
  artifactId?: string;
}

export interface ChatRequest {
  text: string;
  conversationId?: string;
  attachments: AttachmentRef[];
  /** Which quality tier (and therefore model and price) to use. */
  quality?: "draft" | "standard" | "best";
  /** How many distinct options to make for this request (default 1). */
  options?: 1 | 2 | 4;
  /** Ask clarifying questions first when the request is thin (default true). */
  askFirst?: boolean;
}

export interface SelectRequest {
  responseId: string;
  artifactId: string;
  sequenceNumber: number;
}

export interface DemoContext {
  text: string;
  attachments: AttachmentRef[];
  conversationId: string;
  options?: 1 | 2 | 4;
}

export interface AnswerRequest {
  responseId: string;
  inputRequestId: string;
  answer: AgentAnswer;
  demo?: DemoContext;
}

export type AppMode = "live" | "demo";

export type StreamEvent =
  | { type: "meta"; mode: AppMode }
  | { type: "snapshot"; snapshot: AgentSnapshot }
  | { type: "error"; message: string; status?: number; hint?: string };
