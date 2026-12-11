"use client";

import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import type { DraftAttachment } from "@/lib/draft";
import { OPTION_COUNTS, TIERS, tierOf, type OptionsCount, type QualityId } from "@/lib/quality";
import { IconArrowUp, IconChevronDown, IconFile, IconLink, IconMic, IconPaperclip, IconPlus, IconSpinner, IconStop, IconX } from "./icons";
import { languageName, micSupported, startRecording, type Recording } from "@/lib/voice-client";

function usd(n: number): string {
  return n < 0.01 ? `$${n.toFixed(3).replace(/0+$/, "")}` : `$${n.toFixed(2)}`;
}

interface Props {
  text: string;
  onText: (t: string) => void;
  attachments: DraftAttachment[];
  onRemove: (id: string) => void;
  onFiles: (files: File[]) => void;
  onLink: (url: string) => void;
  onSend: () => void;
  onStop: () => void;
  running: boolean;
  placeholder: string;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  quality: QualityId;
  onQuality: (q: QualityId) => void;
  /** Hide the quality picker (demo mode has no real models to choose between). */
  showQuality: boolean;
  options: OptionsCount;
  onOptions: (n: OptionsCount) => void;
  askFirst: boolean;
  onAskFirst: (v: boolean) => void;
  /** The server can translate speech (a Sarvam key is set). */
  voice: boolean;
  /** The English translation of what was said, to put in the box. */
  onVoice: (english: string) => void;
}

export function Composer({
  text,
  onText,
  attachments,
  onRemove,
  onFiles,
  onLink,
  onSend,
  onStop,
  running,
  placeholder,
  inputRef,
  quality,
  onQuality,
  showQuality,
  options,
  onOptions,
  askFirst,
  onAskFirst,
  voice,
  onVoice,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  // Voice: tap the mic, speak, tap again. The clip is sent for translation into English.
  const [voiceState, setVoiceState] = useState<"idle" | "listening" | "translating">("idle");
  const [level, setLevel] = useState(0);
  const [voiceNote, setVoiceNote] = useState<{ original: string | null; language: string | null } | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recRef = useRef<Recording | null>(null);
  const canMic = voice && micSupported();
  const addRef = useRef<HTMLDivElement>(null);
  const addTriggerRef = useRef<HTMLButtonElement>(null);

  const tier = tierOf(quality);
  const uploading = attachments.some((a) => a.status === "uploading");
  const canSend =
    !running && !uploading && (text.trim().length > 0 || attachments.some((a) => a.status === "ready"));

  // The settings popover closes on Escape or a click outside, and returns focus to its button.
  useEffect(() => {
    if (!settingsOpen) return;
    popRef.current?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!popRef.current?.contains(t) && !triggerRef.current?.contains(t)) setSettingsOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setSettingsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [settingsOpen]);

  // The "+" menu: same rules as the settings popover.
  useEffect(() => {
    if (!addOpen) return;
    addRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!addRef.current?.contains(t) && !addTriggerRef.current?.contains(t)) setAddOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setAddOpen(false);
        addTriggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [addOpen]);

  // Keep the box sized to its text when the text is set from outside (voice, a starter, an edit).
  useEffect(() => {
    const el = inputRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
    }
  }, [text, inputRef]);

  // Leaving the page while recording must release the microphone.
  useEffect(() => () => recRef.current?.cancel(), []);

  const stopListening = async () => {
    const rec = recRef.current;
    if (!rec) return;
    recRef.current = null;
    setVoiceState("translating");
    try {
      const wav = await rec.stop();
      const fd = new FormData();
      fd.append("file", wav, "voice.wav");
      const res = await fetch("/api/voice", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { english?: string; original?: string | null; language?: string | null; error?: string };
      if (!res.ok || !data.english) {
        setVoiceError(data.error ?? "Voice translation failed. Try again.");
      } else {
        onVoice(data.english);
        setVoiceNote({ original: data.original ?? null, language: data.language ?? null });
      }
    } catch {
      setVoiceError("Couldn't read the recording. Try again.");
    }
    setVoiceState("idle");
    inputRef.current?.focus();
  };

  const toggleMic = async () => {
    if (voiceState === "translating") return;
    if (voiceState === "listening") return void stopListening();
    setVoiceError(null);
    setVoiceNote(null);
    try {
      recRef.current = await startRecording(setLevel, () => void stopListening());
      setVoiceState("listening");
    } catch {
      setVoiceError("Allow the microphone in your browser to use voice.");
    }
  };

  const resize = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) onSend();
    }
  };

  const onPaste = (e: ClipboardEvent) => {
    const files = Array.from(e.clipboardData.files);
    if (files.length > 0) {
      e.preventDefault();
      onFiles(files);
    }
  };

  const addLink = () => {
    const v = link.trim();
    try {
      const u = new URL(v);
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("scheme");
      onLink(u.toString());
      setLink("");
      setLinkOpen(false);
      setLinkError(false);
    } catch {
      setLinkError(true);
    }
  };

  const chipLabel = `${showQuality ? `${tier.label} · ` : ""}${options === 1 ? "1 result" : `${options} options`}`;
  const segment = (on: boolean) =>
    `min-h-11 rounded-[10px] border px-4 text-[14px] transition-colors md:min-h-10 ${
      on ? "border-ink bg-ink font-medium text-bg" : "border-line bg-card text-ink hover:border-line-strong"
    }`;

  return (
    <div className="relative">
      {settingsOpen && (
        <div
          ref={popRef}
          tabIndex={-1}
          role="dialog"
          aria-label="Generation settings"
          className="absolute bottom-full right-0 z-20 mb-3 w-full max-w-[24rem] rounded-[20px] border border-line bg-card p-5 shadow-float outline-none"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[15px] font-medium">Ask me first</p>
              <p className="mt-0.5 text-[13px] leading-snug text-muted">
                For a short or vague request, the agent asks a few questions before it spends credit.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={askFirst}
              aria-label="Ask me first"
              onClick={() => onAskFirst(!askFirst)}
              className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors max-md:h-8 max-md:w-14 ${
                askFirst ? "border-ink bg-ink" : "border-line-strong bg-bg"
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute size-5 rounded-full transition-all max-md:size-6 ${
                  askFirst ? "left-[calc(100%-1.5rem)] bg-bg max-md:left-[calc(100%-1.8rem)]" : "left-1 bg-ink"
                }`}
              />
            </button>
          </div>

          {showQuality && (
            <div className="mt-5">
              <p className="mb-2 text-[13px] text-muted">Quality, price per image</p>
              <div className="grid grid-cols-3 gap-2">
                {TIERS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={quality === t.id}
                    title={t.blurb}
                    onClick={() => onQuality(t.id)}
                    className={`min-h-11 rounded-[20px] border px-3 py-2 text-left transition-colors ${
                      quality === t.id ? "border-ink bg-ink text-bg" : "border-line bg-card hover:border-line-strong"
                    }`}
                  >
                    <span className="block text-[14px] font-medium">{t.label}</span>
                    <span className={`block text-[13px] tabular-nums ${quality === t.id ? "text-bg/80" : "text-muted"}`}>
                      {usd(t.approxUsd)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-5">
            <p className="mb-2 text-[13px] text-muted">Results per request</p>
            <div className="flex gap-2">
              {OPTION_COUNTS.map((n) => (
                <button key={n} type="button" aria-pressed={options === n} onClick={() => onOptions(n)} className={`${segment(options === n)} flex-1`}>
                  {n === 1 ? "1 result" : `${n} options`}
                </button>
              ))}
            </div>
          </div>

          {showQuality && (
            <p className="mt-4 text-[13px] tabular-nums text-muted">
              About {usd(tier.approxUsd * options)} for this request.
            </p>
          )}
        </div>
      )}

      {addOpen && (
        <div
          ref={addRef}
          role="menu"
          aria-label="Add to your message"
          className="absolute bottom-full left-0 z-20 mb-3 w-64 rounded-[16px] border border-line bg-card p-1.5 shadow-float"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setAddOpen(false);
              fileRef.current?.click();
            }}
            className="flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-[15px] hover:bg-panel focus-visible:bg-panel"
          >
            <IconPaperclip width={17} height={17} className="text-muted" /> Add photos and files
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setAddOpen(false);
              setLinkOpen(true);
            }}
            className="flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-[15px] hover:bg-panel focus-visible:bg-panel"
          >
            <IconLink width={17} height={17} className="text-muted" /> Add a link
          </button>
        </div>
      )}

      <div className="rounded-[24px] border border-line bg-card shadow-float transition-colors focus-within:border-line-strong">
        {attachments.length > 0 && (
          <ul className="flex flex-wrap gap-2 px-3 pt-3" aria-label="Attachments">
            {attachments.map((a) => (
              <li
                key={a.id}
                className={`flex min-h-11 items-center gap-2 rounded-[14px] py-1 pl-1 pr-1 text-[13px] ${
                  a.status === "error" ? "bg-err-soft" : "bg-panel"
                }`}
              >
                {a.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.previewUrl} alt="" className="size-9 rounded-[10px] object-cover" />
                ) : (
                  <span className="flex size-9 items-center justify-center rounded-[10px] bg-bg text-muted">
                    {a.kind === "url" ? <IconLink width={15} height={15} /> : <IconFile width={15} height={15} />}
                  </span>
                )}
                <span className="max-w-36 truncate">{a.kind === "artifact" ? `Editing: ${a.name}` : a.name}</span>
                {a.status === "uploading" && <IconSpinner width={14} height={14} className="text-muted" />}
                {a.status === "error" && <span className="text-ink">{a.error ?? "Failed"}</span>}
                <button
                  type="button"
                  onClick={() => onRemove(a.id)}
                  aria-label={`Remove ${a.name}`}
                  className="inline-flex size-9 items-center justify-center rounded-full text-muted hover:bg-line hover:text-ink"
                >
                  <IconX width={14} height={14} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {linkOpen && (
          <div className="flex items-center gap-2 px-3 pt-3">
            <input
              autoFocus
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setLinkError(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addLink();
                }
                if (e.key === "Escape") setLinkOpen(false);
              }}
              placeholder="Paste a link to an image, video or page"
              aria-label="Link to attach"
              aria-invalid={linkError}
              className={`min-h-11 min-w-0 flex-1 rounded-[14px] border bg-bg px-4 text-[16px] outline-none placeholder:text-muted focus:border-ink ${
                linkError ? "border-err" : "border-line"
              }`}
            />
            <button type="button" onClick={addLink} className="min-h-11 rounded-[14px] bg-panel px-4 text-[14px] font-medium hover:bg-line">
              Add
            </button>
          </div>
        )}
        {linkError && <p className="px-5 pt-1 text-[13px] text-ink">That does not look like a web link (http or https).</p>}

        {voiceState !== "idle" && (
          <div role="status" className="mx-3 mt-3 flex items-center gap-3 rounded-[14px] bg-panel px-4 py-2.5 text-[14px]">
            {voiceState === "listening" ? (
              <>
                <span className="flex h-5 items-end gap-[3px]" aria-hidden="true">
                  {[0.5, 0.85, 1, 0.7, 0.4].map((k, i) => (
                    <span key={i} className="w-[3px] rounded-full bg-accent transition-[height] duration-75" style={{ height: `${22 + level * k * 78}%` }} />
                  ))}
                </span>
                <span>Listening in any language… tap the mic to finish.</span>
              </>
            ) : (
              <>
                <IconSpinner width={16} height={16} className="text-muted" />
                <span>Translating to English…</span>
              </>
            )}
          </div>
        )}
        {voiceError && (
          <p role="alert" className="mx-3 mt-3 rounded-[14px] bg-err-soft px-4 py-2.5 text-[14px]">
            {voiceError}
          </p>
        )}
        {voiceNote && voiceState === "idle" && (
          <p className="mx-3 mt-3 flex items-start justify-between gap-3 rounded-[14px] bg-panel px-4 py-2.5 text-[14px] leading-snug">
            <span>
              <span className="text-muted">Heard{languageName(voiceNote.language) ? ` in ${languageName(voiceNote.language)}` : ""}: </span>
              {voiceNote.original ?? "your voice"}
            </span>
            <button type="button" onClick={() => setVoiceNote(null)} aria-label="Dismiss" className="-mr-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted hover:text-ink">
              <IconX width={13} height={13} />
            </button>
          </p>
        )}

        {/* Two rows: the message on top, then the tools: add and settings on the left, send on the right. */}
        <label htmlFor="composer-input" className="sr-only">
          Message
        </label>
        <textarea
          id="composer-input"
          ref={inputRef}
          value={text}
          rows={1}
          onChange={(e) => {
            onText(e.target.value);
            resize(e.target);
          }}
          onKeyDown={onKey}
          onPaste={onPaste}
          placeholder={placeholder}
          className="block max-h-[200px] min-h-[52px] w-full resize-none bg-transparent px-5 pb-1 pt-4 text-[16px] leading-[24px] outline-none placeholder:text-muted focus-visible:outline-none"
        />

        <div className="flex items-center gap-2 px-3 pb-3 pt-1">
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/*,video/*,application/pdf,text/plain"
            className="hidden"
            onChange={(e) => {
              onFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <button
            ref={addTriggerRef}
            type="button"
            onClick={() => setAddOpen((o) => !o)}
            aria-label="Add photos, files or a link"
            aria-haspopup="menu"
            aria-expanded={addOpen}
            title="Add photos, files or a link"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-panel text-ink transition-colors hover:bg-line max-md:size-11"
          >
            <IconPlus width={19} height={19} />
          </button>

          <button
            ref={triggerRef}
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            aria-haspopup="dialog"
            aria-expanded={settingsOpen}
            aria-label={`Generation settings: ${chipLabel}`}
            className="inline-flex min-h-10 min-w-0 items-center gap-1.5 rounded-full border border-line px-3.5 text-[14px] text-muted transition-colors hover:border-line-strong hover:text-ink max-md:min-h-11"
          >
            <span className="max-w-[10rem] truncate">{chipLabel}</span>
            <IconChevronDown width={15} height={15} className={`shrink-0 transition-transform ${settingsOpen ? "rotate-180" : ""}`} />
          </button>

          {canMic && (
            <button
              type="button"
              onClick={() => void toggleMic()}
              disabled={voiceState === "translating"}
              aria-label={voiceState === "listening" ? "Stop listening" : "Speak in any language"}
              aria-pressed={voiceState === "listening"}
              title="Speak in any language: Studio translates it to English"
              className={`ml-auto inline-flex size-10 shrink-0 items-center justify-center rounded-full transition-colors max-md:size-11 ${
                voiceState === "listening" ? "bg-accent text-accent-ink" : "bg-panel text-ink hover:bg-line"
              } disabled:opacity-50`}
            >
              <IconMic width={19} height={19} className={voiceState === "listening" ? "animate-pulse" : ""} />
            </button>
          )}

          {running ? (
            <button type="button" onClick={onStop} aria-label="Stop the agent" className={`${canMic ? "" : "ml-auto "}inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-bg max-md:size-11`}>
              <IconStop />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!canSend}
              aria-label="Send"
              className={`${canMic ? "" : "ml-auto "}inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-bg transition-opacity disabled:opacity-30 max-md:size-11`}
            >
              {uploading ? <IconSpinner /> : <IconArrowUp />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
