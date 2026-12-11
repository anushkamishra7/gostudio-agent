"use client";

import { useState } from "react";
import type { AgentAnswer, AgentInputRequest, AgentQuestion } from "@/lib/types";
import { accentPill, ghostPill } from "./ui";

interface Props {
  request: AgentInputRequest;
  busy: boolean;
  onAnswer: (a: AgentAnswer) => void;
}

export function QuestionCard({ request, busy, onAnswer }: Props) {
  return request.kind === "approval" ? (
    <ApprovalBody prompt={request.prompt} busy={busy} onAnswer={onAnswer} />
  ) : (
    <ClarifyBody prompt={request.prompt} questions={request.questions} busy={busy} onAnswer={onAnswer} />
  );
}

function ClarifyBody({
  prompt,
  questions,
  busy,
  onAnswer,
}: {
  prompt: string;
  questions: AgentQuestion[];
  busy: boolean;
  onAnswer: (a: AgentAnswer) => void;
}) {
  const [sel, setSel] = useState<Record<string, string[]>>({});
  const [text, setText] = useState<Record<string, string>>({});

  const toggle = (q: AgentQuestion, id: string) =>
    setSel((s) => {
      const cur = s[q.id] ?? [];
      if (!q.multiple) return { ...s, [q.id]: [id] };
      return { ...s, [q.id]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
    });

  const ready = questions.every(
    (q) => (sel[q.id]?.length ?? 0) > 0 || (q.allow_text && (text[q.id]?.trim().length ?? 0) > 0),
  );

  const submit = () =>
    onAnswer({
      kind: "answers",
      answers: questions.map((q) => {
        const t = text[q.id]?.trim();
        return {
          question_id: q.id,
          selected_option_ids: sel[q.id] ?? [],
          ...(q.allow_text && t ? { text: t } : {}),
        };
      }),
    });

  return (
    <section className="rise rounded-[20px] bg-panel p-5 md:p-6" aria-label="Questions from the agent">
      <p className="text-[14px] text-muted">{prompt}</p>
      <div className="mt-5 space-y-7">
        {questions.map((q) => (
          <fieldset key={q.id} disabled={busy} className="min-w-0">
            <legend className="mb-3 text-[16px] font-medium leading-snug">{q.text}</legend>
            <div className="flex flex-wrap gap-2">
              {q.options.map((o) => {
                const on = sel[q.id]?.includes(o.id) ?? false;
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(q, o.id)}
                    className={`min-h-11 border px-4 py-2 text-left text-[15px] transition-colors ${
                      o.description ? "rounded-[20px]" : "rounded-full"
                    } ${on ? "border-ink bg-ink text-bg" : "border-line bg-bg hover:border-line-strong"}`}
                  >
                    <span className="block font-medium">{o.label}</span>
                    {o.description && (
                      <span className={`block text-[13px] leading-snug ${on ? "text-bg/80" : "text-muted"}`}>{o.description}</span>
                    )}
                  </button>
                );
              })}
            </div>
            {q.allow_text && (
              <input
                type="text"
                value={text[q.id] ?? ""}
                onChange={(e) => setText((t) => ({ ...t, [q.id]: e.target.value }))}
                placeholder="Or say it in your own words"
                aria-label={`${q.text} (your own words)`}
                className="mt-3 min-h-11 w-full rounded-[10px] border border-line bg-bg px-4 text-[16px] outline-none placeholder:text-muted focus:border-ink"
              />
            )}
          </fieldset>
        ))}
      </div>
      <button type="button" onClick={submit} disabled={!ready || busy} className={`${accentPill} mt-6`}>
        Continue
      </button>
    </section>
  );
}

function ApprovalBody({ prompt, busy, onAnswer }: { prompt: string; busy: boolean; onAnswer: (a: AgentAnswer) => void }) {
  return (
    <section className="rise rounded-[20px] border border-warn/40 bg-warn-soft p-5 md:p-6" aria-label="Approval needed">
      <p className="text-[14px] font-medium text-ink">Needs your OK</p>
      {/* fal rounds tiny estimates to "$0"; say what that means. */}
      <p className="mt-1 text-[16px] leading-snug">{prompt.replace(/\$0(?![.\d])/, "under $0.01")}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => onAnswer({ kind: "approval", decision: "approve" })} className={accentPill}>
          Approve
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onAnswer({ kind: "approval", decision: "reject" })}
          className={`${ghostPill} md:min-h-10 md:px-5 md:text-[14px]`}
        >
          Not now
        </button>
      </div>
    </section>
  );
}
