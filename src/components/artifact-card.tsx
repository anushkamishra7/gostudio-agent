"use client";

import { useState } from "react";
import type { AgentArtifact } from "@/lib/types";
import { isVideoArtifact, primaryFile } from "@/lib/snapshot";
import { modelLabel, tierIdForModel } from "@/lib/quality";
import { IconArrowUp, IconCheck, IconDownload, IconFilm, IconPencil, IconSparkles } from "./icons";
import { accentPill, ghostPill } from "./ui";

interface Props {
  artifact: AgentArtifact;
  index: number;
  disabled: boolean;
  canAnimate: boolean;
  /** Set when this result is one of several options still waiting for a choice. */
  onPick?: (a: AgentArtifact) => void;
  /** This option is the one the user chose. */
  picked: boolean;
  /** Another option was chosen, so this one steps back. */
  dimmed: boolean;
  /** A higher quality tier exists, so a "Make it Best" re-render is offered. */
  upgradeEnabled: boolean;
  onEdit: (a: AgentArtifact) => void;
  onVariations: (a: AgentArtifact) => void;
  onAnimate: (a: AgentArtifact) => void;
  onUpgrade: (a: AgentArtifact) => void;
}

// A generated image shown as a print on a wall: the picture first, then a small wall label
// (title and model), then what you can do with it. With several options it asks for a choice
// first; once one is chosen, or when there is only one, it offers the actions that feed it
// back into the chat.
export function ArtifactCard({
  artifact,
  index,
  disabled,
  canAnimate,
  onPick,
  picked,
  dimmed,
  upgradeEnabled,
  onEdit,
  onVariations,
  onAnimate,
  onUpgrade,
}: Props) {
  const [broken, setBroken] = useState(false);
  const file = primaryFile(artifact);
  if (!file) return null;

  const video = isVideoArtifact(artifact);
  const nativeVideo = file.mime_type.startsWith("video/");
  const meta = artifact.metadata as { title?: string; demo?: boolean; model?: string } | undefined;
  const title = meta?.title ?? `${video ? "Video" : "Image"} ${index + 1}`;
  const model = meta?.demo ? null : modelLabel(meta?.model);
  const tier = tierIdForModel(meta?.model);
  const canUpgrade = upgradeEnabled && !video && tier !== null && tier !== "best";
  const choosing = !!onPick && !picked;

  return (
    <figure className={`rise transition-opacity duration-300 ${dimmed ? "opacity-60 hover:opacity-100" : ""}`}>
      <div
        className={`relative overflow-hidden rounded-[20px] bg-sunken ${
          picked && onPick ? "outline outline-2 outline-offset-4 outline-accent" : ""
        }`}
      >
        {broken ? (
          <div className="flex aspect-video flex-col items-center justify-center gap-1 px-6 text-center text-[14px] text-muted">
            <span className="font-medium text-ink">This link has expired</span>
            Ask the agent to make it again.
          </div>
        ) : nativeVideo ? (
          <video
            src={file.url}
            controls
            playsInline
            loop
            preload="metadata"
            className="max-h-[70vh] w-full object-contain"
            onError={() => setBroken(true)}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={file.url}
            alt={`${title}: generated ${video ? "video preview" : "image"}`}
            className="max-h-[70vh] w-full object-contain"
            onError={() => setBroken(true)}
          />
        )}
        {video && !broken && (
          <span className="absolute left-3 top-3 rounded-full bg-bg/90 px-2.5 py-1 text-[12px] font-medium text-ink">Video</span>
        )}
      </div>

      {/* The wall label. */}
      <figcaption className="px-1 pt-3">
        <p className="flex flex-wrap items-baseline gap-x-2 text-[15px]">
          <span className="font-medium">{title}</span>
          {model && <span className="text-[13px] text-muted">{model}</span>}
          {picked && onPick && (
            <span className="inline-flex items-center gap-1 text-[13px] font-medium">
              <IconCheck width={13} height={13} strokeWidth={2.6} /> Chosen
            </span>
          )}
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {choosing ? (
            <button type="button" disabled={disabled} onClick={() => onPick(artifact)} className={accentPill}>
              <IconCheck width={15} height={15} strokeWidth={2.6} /> Use this
            </button>
          ) : (
            <>
              <button type="button" className={ghostPill} disabled={disabled} onClick={() => onEdit(artifact)}>
                <IconPencil width={14} height={14} /> Edit
              </button>
              <button type="button" className={ghostPill} disabled={disabled} onClick={() => onVariations(artifact)}>
                <IconSparkles width={14} height={14} /> Variations
              </button>
              {canUpgrade && (
                <button type="button" className={ghostPill} disabled={disabled} onClick={() => onUpgrade(artifact)}>
                  <IconArrowUp width={14} height={14} /> Make it Best
                </button>
              )}
              {!video && canAnimate && (
                <button type="button" className={ghostPill} disabled={disabled} onClick={() => onAnimate(artifact)}>
                  <IconFilm width={14} height={14} /> Animate
                </button>
              )}
            </>
          )}
          <a className={ghostPill} href={file.url} download={`${title}`} target="_blank" rel="noreferrer">
            <IconDownload width={14} height={14} /> Download
          </a>
        </div>
      </figcaption>
    </figure>
  );
}
