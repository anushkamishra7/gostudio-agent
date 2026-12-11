"use client";

import { useState } from "react";
import type { Turn } from "@/lib/store";
import type { AgentAnswer, AgentArtifact, AgentInputRequest, AttachmentRef } from "@/lib/types";
import { deriveView, formatUsd } from "@/lib/snapshot";
import { ArtifactCard } from "./artifact-card";
import { AgentSteps } from "./steps";
import { QuestionCard } from "./question-card";
import { IconFile, IconLink } from "./icons";
import { ghostPill } from "./ui";

interface Props {
  turn: Turn;
  /** True while this turn's stream is open. */
  live: boolean;
  /** True while any turn is streaming (blocks starting another). */
  busy: boolean;
  /** Whether turning an image into a video is available for this key. */
  canAnimate: boolean;
  onAnswer: (turn: Turn, req: AgentInputRequest, a: AgentAnswer) => void;
  onEdit: (a: AgentArtifact) => void;
  onVariations: (a: AgentArtifact) => void;
  onAnimate: (a: AgentArtifact) => void;
  onUpgrade: (a: AgentArtifact) => void;
  /** The user chose one of several options. */
  onPick: (turn: Turn, a: AgentArtifact) => void;
  onRetry: (turn: Turn) => void;
}

// A sent attachment: a thumbnail when it is a loadable image, otherwise a labelled chip.
function AttachmentView({ a }: { a: AttachmentRef }) {
  const [broken, setBroken] = useState(false);
  const isImage = a.kind === "image" || (a.kind === "artifact" && !!a.mime?.startsWith("image/"));
  if (isImage && a.url && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={a.url} alt={a.name} onError={() => setBroken(true)} className="size-20 rounded-[20px] object-cover" />
    );
  }
  return (
    <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-panel px-3.5 text-[13px]">
      {a.kind === "url" || a.kind === "image" ? <IconLink width={13} height={13} /> : <IconFile width={13} height={13} />}
      <span className="max-w-40 truncate">{a.name}</span>
    </span>
  );
}

export function TurnView({ turn, live, busy, canAnimate, onAnswer, onEdit, onVariations, onAnimate, onUpgrade, onPick, onRetry }: Props) {
  const view = turn.snapshot ? deriveView(turn.snapshot) : null;
  const seconds =
    turn.finishedAt && view?.finished
      ? Math.max(1, Math.round((turn.finishedAt - (turn.runStartedAt ?? turn.startedAt)) / 1000))
      : null;
  const failed = turn.error || turn.snapshot?.status === "failed" || turn.snapshot?.status === "incomplete";
  const several = (view?.artifacts.length ?? 0) > 1;
  const pickedId = turn.pickedId;

  return (
    <div className="space-y-5">
      {/* What was asked */}
      <div className="flex justify-end">
        <div className="flex max-w-[88%] flex-col items-end gap-2">
          {turn.attachments.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              {turn.attachments.map((a, i) => (
                <AttachmentView key={i} a={a} />
              ))}
            </div>
          )}
          {turn.text && (
            <p className="whitespace-pre-wrap rounded-[20px] rounded-br-md bg-panel px-5 py-3 text-[16px] leading-relaxed">{turn.text}</p>
          )}
        </div>
      </div>

      {/* What the agent did */}
      <div className="space-y-4">
        {!view && !turn.error && live && (
          <div className="space-y-2.5" role="status" aria-label="Starting">
            <div className="pulse-bar h-4 w-40 rounded-full" />
            <div className="pulse-bar h-4 w-64 max-w-full rounded-full" />
          </div>
        )}

        {view && <AgentSteps view={view} stopped={!!turn.stopped} />}

        {view?.text && <p className="rise whitespace-pre-wrap text-[16px] leading-relaxed">{view.text}</p>}

        {view?.pending.map((req) => (
          <QuestionCard key={req.id} request={req} busy={busy} onAnswer={(a) => onAnswer(turn, req, a)} />
        ))}

        {view && several && view.finished && (
          <p className="text-[15px] font-medium">
            {pickedId ? "You chose one. Keep working on it, or change your pick." : "Pick your favourite to keep working on it."}
          </p>
        )}

        {view && view.artifacts.length > 0 && (
          <div className={`grid gap-x-4 gap-y-8 ${several ? "sm:grid-cols-2" : ""}`}>
            {view.artifacts.map((a, i) => (
              <ArtifactCard
                key={a.id}
                artifact={a}
                index={i}
                disabled={busy}
                canAnimate={canAnimate}
                onPick={several ? (x) => onPick(turn, x) : undefined}
                picked={several && pickedId === a.id}
                dimmed={several && !!pickedId && pickedId !== a.id}
                upgradeEnabled
                onEdit={onEdit}
                onVariations={onVariations}
                onAnimate={onAnimate}
                onUpgrade={onUpgrade}
              />
            ))}
          </div>
        )}

        {turn.stopped && !failed && (
          <p className="text-[14px] text-muted">
            Stopped.{" "}
            <button type="button" className="font-medium text-ink underline underline-offset-4" onClick={() => onRetry(turn)}>
              Run it again
            </button>
          </p>
        )}

        {failed && (
          <div role="alert" className="rounded-[20px] bg-err-soft p-5">
            <p className="flex items-start gap-2.5 text-[16px] font-medium leading-snug">
              <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-err" />
              {turn.error?.message ?? turn.snapshot?.error?.message ?? "The agent could not finish this."}
            </p>
            {turn.error?.hint && <p className="mt-1 pl-4 text-[15px] leading-snug text-muted">{turn.error.hint}</p>}
            <button type="button" disabled={busy} onClick={() => onRetry(turn)} className={`${ghostPill} mt-4`}>
              Try again
            </button>
          </div>
        )}

        {view && view.finished && (seconds !== null || view.costUsd !== null) && (
          <p className="text-[13px] tabular-nums text-muted">
            {seconds !== null && `Worked for ${seconds} s`}
            {seconds !== null && view.costUsd ? " · " : ""}
            {view.costUsd ? formatUsd(view.costUsd) : ""}
          </p>
        )}
      </div>
    </div>
  );
}
