"use client";

import { useState } from "react";
import type { Thread } from "@/lib/store";
import type { AgentArtifact } from "@/lib/types";
import { deriveView, isVideoArtifact, primaryFile } from "@/lib/snapshot";
import { modelLabel } from "@/lib/quality";

interface Item {
  artifact: AgentArtifact;
  threadId: string;
  threadTitle: string;
  at: number;
}

type Filter = "all" | "image" | "video";

// Every generation across every conversation, newest first, as a contact sheet.
export function Library({ threads, onOpen }: { threads: Thread[]; onOpen: (threadId: string) => void }) {
  const [filter, setFilter] = useState<Filter>("all");

  const items: Item[] = [];
  for (const t of threads) {
    for (const turn of t.turns) {
      if (!turn.snapshot) continue;
      for (const artifact of deriveView(turn.snapshot).artifacts) {
        items.push({ artifact, threadId: t.id, threadTitle: t.title, at: turn.finishedAt ?? turn.startedAt });
      }
    }
  }
  items.sort((a, b) => b.at - a.at);

  const shown = items.filter((i) =>
    filter === "all" ? true : filter === "video" ? isVideoArtifact(i.artifact) : !isVideoArtifact(i.artifact),
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-6 md:px-8">
      <div role="group" aria-label="Filter by type" className="mb-6 inline-flex rounded-full bg-panel p-1">
        {(["all", "image", "video"] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`min-h-11 rounded-[10px] px-5 text-[14px] transition-colors md:min-h-9 md:px-4 ${
              filter === f ? "bg-ink font-medium text-bg" : "text-muted hover:text-ink"
            }`}
          >
            {f === "all" ? "All" : f === "image" ? "Images" : "Videos"}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="rounded-[20px] border border-dashed border-line px-6 py-16 text-center text-[15px] text-muted">
          {items.length === 0
            ? "Nothing here yet. Everything the agent makes collects in this library."
            : "Nothing matches this filter."}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((i) => {
            const f = primaryFile(i.artifact);
            if (!f) return null;
            const video = isVideoArtifact(i.artifact);
            const meta = i.artifact.metadata as { model?: string; demo?: boolean } | undefined;
            const model = meta?.demo ? null : modelLabel(meta?.model);
            return (
              <li key={i.artifact.id}>
                <button type="button" onClick={() => onOpen(i.threadId)} className="group block w-full text-left">
                  <span className="relative block aspect-square overflow-hidden rounded-[20px] bg-sunken">
                    {f.mime_type.startsWith("video/") ? (
                      <video src={f.url} muted playsInline preload="metadata" className="size-full object-cover" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={f.url} alt={i.threadTitle} className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
                    )}
                    {video && (
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-bg/90 px-2 py-0.5 text-[12px] font-medium">Video</span>
                    )}
                  </span>
                  <span className="mt-2 block truncate px-1 text-[13px] text-ink">{i.threadTitle}</span>
                  {model && <span className="block truncate px-1 text-[13px] text-muted">{model}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
