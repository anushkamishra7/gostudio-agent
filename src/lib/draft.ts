import type { AttachmentRef } from "./types";

// An attachment while it is still in the composer (may be uploading).
export interface DraftAttachment {
  id: string;
  name: string;
  kind: AttachmentRef["kind"];
  status: "uploading" | "ready" | "error";
  url?: string;
  previewUrl?: string;
  mime?: string;
  artifactId?: string;
  error?: string;
}

export function kindFromMime(mime: string): AttachmentRef["kind"] {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  return "file";
}

export function toRef(d: DraftAttachment): AttachmentRef {
  return { kind: d.kind, name: d.name, url: d.url, mime: d.mime, artifactId: d.artifactId };
}

export function refToDraft(r: AttachmentRef, id: string): DraftAttachment {
  return {
    id,
    name: r.name,
    kind: r.kind,
    status: "ready",
    url: r.url,
    mime: r.mime,
    artifactId: r.artifactId,
    previewUrl: r.kind === "image" || (r.kind === "artifact" && r.mime?.startsWith("image/")) ? r.url : undefined,
  };
}

export function looksLikeImageUrl(u: string): boolean {
  return /\.(png|jpe?g|webp|gif|avif|svg)(\?|#|$)/i.test(u);
}
