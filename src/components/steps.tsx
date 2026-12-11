"use client";

import { useState } from "react";
import type { SnapshotView } from "@/lib/snapshot";
import { IconCheck, IconChevronDown, IconSpinner } from "./icons";

interface Row {
  id: string;
  label: string;
  detail?: string;
  done: boolean;
}

// The agent's plan and the live progress of each generation, as a quiet tonal panel. If the
// agent sent no plan, the generations it actually ran are listed instead.
export function AgentSteps({ view, stopped }: { view: SnapshotView; stopped: boolean }) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const { plan, operations } = view;
  if (!plan && operations.length === 0) return null;

  const planSteps = plan?.steps ?? [];
  const completedOps = operations.filter((o) => o.status === "completed").length;

  const rows: Row[] =
    planSteps.length > 0
      ? planSteps.map((s, i) => ({
          id: s.id,
          label: s.label,
          detail: s.detail,
          done: view.finished || i < Math.min(completedOps, planSteps.length),
        }))
      : operations
          .filter((o) => o.status !== "failed" && o.status !== "cancelled")
          .map((o) => ({ id: o.id, label: o.name, done: o.status === "completed" }));

  const doneCount = rows.filter((r) => r.done).length;
  const activeIdx = view.finished || stopped ? -1 : rows.findIndex((r) => !r.done);
  const open = userOpen ?? !view.finished;
  // Nothing is running after a stop or while the agent waits for an answer.
  const running =
    stopped || view.waiting ? [] : operations.filter((o) => o.status === "in_progress" || o.status === "queued");
  const failed = operations.filter((o) => o.status === "failed");

  const title = plan?.title ?? (view.finished ? "Done" : "Working");
  const summary = stopped
    ? "Stopped"
    : view.waiting
      ? "Waiting for you"
      : view.finished
        ? `${doneCount} step${doneCount === 1 ? "" : "s"} done`
        : rows.length > 0
          ? `${doneCount} of ${rows.length} done`
          : "Working";

  return (
    <section className="rise rounded-[20px] bg-panel" aria-label="Agent plan">
      <button
        type="button"
        onClick={() => setUserOpen(!open)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[20px] px-5 py-3 text-left"
      >
        <span className="text-[15px] font-medium">{title}</span>
        <span className="flex items-center gap-2 text-[13px] text-muted">
          {summary}
          <IconChevronDown width={15} height={15} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open && (
        <div className="space-y-4 px-5 pb-5">
          {rows.length > 0 && (
            <ol className="space-y-3">
              {rows.map((r, i) => {
                const active = i === activeIdx;
                return (
                  <li key={r.id} className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full ${
                        r.done ? "bg-ink text-bg" : active ? "text-ink" : "border border-line-strong"
                      }`}
                    >
                      {r.done ? (
                        <IconCheck width={11} height={11} strokeWidth={3} />
                      ) : active && !view.waiting ? (
                        <IconSpinner width={16} height={16} />
                      ) : active ? (
                        <span className="size-1.5 rounded-full bg-ink" />
                      ) : null}
                    </span>
                    <span className="min-w-0 text-[15px] leading-snug">
                      <span className={r.done || active ? "text-ink" : "text-muted"}>{r.label}</span>
                      {r.detail && <span className="block text-[13px] text-muted">{r.detail}</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}

          {running.map((op) => {
            const pct = Math.round(((op.progress?.completed ?? 0) / Math.max(op.progress?.total ?? 100, 1)) * 100);
            return (
              <div key={op.id}>
                <div className="mb-2 flex items-center justify-between gap-3 text-[13px]">
                  <span className="truncate text-muted">{op.name}</span>
                  <span className="shrink-0 tabular-nums text-muted">{op.progress?.message ?? "Working"}</span>
                </div>
                {op.progress ? (
                  <div
                    role="progressbar"
                    aria-label={op.name}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct}
                    className="h-1 overflow-hidden rounded-full bg-line"
                  >
                    <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
                  </div>
                ) : (
                  // fal reports no numbers for some steps; flat pulse instead of a bar stuck at zero.
                  <div role="progressbar" aria-label={`${op.name} in progress`} className="pulse-bar h-1 rounded-full" />
                )}
              </div>
            );
          })}

          {failed.map((op) => (
            <p key={op.id} role="alert" className="flex items-start gap-2.5 text-[13px] leading-snug text-ink">
              <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-err" />
              {op.error?.message ?? `${op.name} failed.`}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
