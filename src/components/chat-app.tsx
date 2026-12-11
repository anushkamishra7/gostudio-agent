"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { kindFromMime, refToDraft, toRef, type DraftAttachment } from "@/lib/draft";
import { deriveView, formatUsd, isVideoArtifact, primaryFile } from "@/lib/snapshot";
import { readEvents } from "@/lib/sse";
import {
  loadAskFirst,
  loadOptions,
  loadQuality,
  saveAskFirst,
  saveOptions,
  saveQuality,
  type OptionsCount,
  type QualityId,
} from "@/lib/quality";
import type { UsageView } from "@/lib/limits";
import { applyTheme, loadTheme, saveTheme, type ThemePref } from "@/lib/theme";
import { loadThreads, mergeThreads, saveThreads, titleFrom, uid, type Thread, type Turn } from "@/lib/store";
import type {
  AgentAnswer,
  AgentArtifact,
  AgentInputRequest,
  AgentSnapshot,
  AnswerRequest,
  AppMode,
  ChatRequest,
} from "@/lib/types";
import { Composer } from "./composer";
import { IconMenu } from "./icons";
import { Library } from "./library";
import { MistLandscape } from "./mist";
import { Sidebar } from "./sidebar";
import { TurnView } from "./turn-view";

type View = "chat" | "library";

export function ChatApp() {
  const [boot] = useState(() => loadThreads());
  const [threads, setThreads] = useState<Thread[]>(boot);
  const [activeId, setActiveId] = useState<string | null>(boot[0]?.id ?? null);
  const [view, setView] = useState<View>("chat");
  const [mode, setMode] = useState<AppMode | null>(null);
  const [video, setVideo] = useState(false);
  const [quality, setQualityState] = useState<QualityId>(() => loadQuality());
  const setQuality = useCallback((q: QualityId) => {
    setQualityState(q);
    saveQuality(q);
  }, []);
  const [askFirst, setAskFirstState] = useState<boolean>(() => loadAskFirst());
  const setAskFirst = useCallback((v: boolean) => {
    setAskFirstState(v);
    saveAskFirst(v);
  }, []);
  const [options, setOptionsState] = useState<OptionsCount>(() => loadOptions());
  const setOptions = useCallback((n: OptionsCount) => {
    setOptionsState(n);
    saveOptions(n);
  }, []);
  const [running, setRunning] = useState<{ threadId: string; turnId: string } | null>(null);
  const [drawer, setDrawer] = useState(false);
  // Desktop sidebar folded to an icon rail; remembered in this browser.
  const [railed, setRailed] = useState(() => {
    try {
      return window.localStorage.getItem("studio.sidebar.v1") === "rail";
    } catch {
      return false;
    }
  });
  const toggleRail = useCallback(() => {
    setRailed((r) => {
      try {
        window.localStorage.setItem("studio.sidebar.v1", r ? "open" : "rail");
      } catch {
        // storage blocked: the choice lasts for this visit only
      }
      return !r;
    });
  }, []);
  const [text, setText] = useState("");
  const [atts, setAtts] = useState<DraftAttachment[]>([]);

  // What is left of today's budget (live mode only), and whether the saved history has loaded.
  const [usage, setUsage] = useState<UsageView | null>(null);
  const [voiceOk, setVoiceOk] = useState(false);
  // The signed-in account, or null for a guest; undefined until the session check returns.
  const [account, setAccount] = useState<{ email: string } | null | undefined>(undefined);
  const [serverReady, setServerReady] = useState(false);
  // Conversation id -> the updatedAt last saved to the server, so only changes are sent.
  const synced = useRef(new Map<string, number>());
  const lastSnap = useRef<AgentSnapshot | null>(null);

  const [theme, setThemeState] = useState<ThemePref>(() => loadTheme());
  const setTheme = useCallback((t: ThemePref) => {
    setThemeState(t);
    saveTheme(t);
    applyTheme(t);
  }, []);
  // While the preference is "system", follow the device's light and dark setting.
  useEffect(() => {
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => applyTheme("system");
    mq.addEventListener("change", follow);
    return () => mq.removeEventListener("change", follow);
  }, [theme]);

  // Fixed when the page opens: the time of day for the greeting and when "today" began.
  const [dayStart] = useState(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  });
  const [part] = useState(() => {
    const h = new Date().getHours();
    return h < 5 ? "Late night" : h < 12 ? "Morning" : h < 18 ? "Afternoon" : "Evening";
  });

  const abortRef = useRef<AbortController | null>(null);
  const respRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stick = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const thread = useMemo(() => threads.find((t) => t.id === activeId) ?? null, [threads, activeId]);

  const refreshUsage = useCallback(async () => {
    try {
      const r = await fetch("/api/session");
      if (r.ok) setUsage(((await r.json()) as { usage: UsageView | null }).usage);
    } catch {
      // the budget display is a convenience; ignore a failed refresh
    }
  }, []);

  // On open: get a session cookie, then load the history saved on the server and merge it
  // with whatever this browser already has.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = (await (await fetch("/api/session")).json()) as {
          mode: AppMode;
          video: boolean;
          voice: boolean;
          usage: UsageView | null;
          user: { email: string } | null;
        };
        if (cancelled) return;
        setAccount(s.user);
        setVoiceOk(!!s.voice);
        setMode(s.mode);
        setVideo(s.video);
        setUsage(s.usage);
        const res = await fetch("/api/threads");
        if (res.ok && !cancelled) {
          const server = ((await res.json()) as { threads: Thread[] }).threads;
          for (const t of server) synced.current.set(t.id, t.updatedAt);
          setThreads((prev) => mergeThreads(prev, server));
        }
      } catch {
        // offline or the server is down: the browser's own copy still works
      } finally {
        if (!cancelled) setServerReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist history, but not on every streamed frame.
  useEffect(() => {
    if (!running) saveThreads(threads);
  }, [threads, running]);

  // Save changed conversations to the server shortly after things go quiet.
  useEffect(() => {
    if (running || !serverReady) return;
    const timer = setTimeout(() => {
      for (const t of threads) {
        if ((synced.current.get(t.id) ?? -1) >= t.updatedAt) continue;
        synced.current.set(t.id, t.updatedAt);
        fetch(`/api/threads/${t.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(t),
        })
          .then((r) => {
            if (!r.ok) synced.current.delete(t.id);
          })
          .catch(() => synced.current.delete(t.id));
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [threads, running, serverReady]);

  // Keep the newest content in view unless the user scrolled up to read.
  const lastSeq = thread?.turns.at(-1)?.snapshot?.fal.sequence_number ?? 0;
  const turnCount = thread?.turns.length ?? 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTo({ top: el.scrollHeight });
  }, [lastSeq, turnCount, activeId, view]);

  const updateTurn = useCallback((threadId: string, turnId: string, fn: (t: Turn) => Turn) => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id !== threadId
          ? t
          : { ...t, updatedAt: Date.now(), turns: t.turns.map((x) => (x.id === turnId ? fn(x) : x)) },
      ),
    );
  }, []);

  const patchSnapshot = useCallback((threadId: string, turnId: string, snapshot: AgentSnapshot) => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id !== threadId
          ? t
          : {
              ...t,
              conversationId: t.conversationId ?? snapshot.fal.conversation_id,
              updatedAt: Date.now(),
              turns: t.turns.map((x) => (x.id === turnId ? { ...x, snapshot, error: undefined } : x)),
            },
      ),
    );
  }, []);

  // fal's result links expire. Once a turn has finished, copy its results into this app's own
  // storage and point the saved conversation at the copy, so old chats keep their images.
  const saveResults = useCallback(
    async (threadId: string, turnId: string, snapshot: AgentSnapshot) => {
      const items = snapshot.output.flatMap((item) => {
        if (item.type !== "fal.artifact") return [];
        const url = item.files?.[0]?.url;
        return url && /^https:\/\/([\w-]+\.)?fal\.media\//.test(url) ? [{ id: item.id, url }] : [];
      });
      if (items.length === 0) return;
      try {
        const res = await fetch("/api/media/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: items.slice(0, 8) }),
        });
        if (!res.ok) return;
        const { media } = (await res.json()) as { media: Record<string, string> };
        if (Object.keys(media).length === 0) return;
        updateTurn(threadId, turnId, (t) =>
          !t.snapshot
            ? t
            : {
                ...t,
                snapshot: {
                  ...t.snapshot,
                  output: t.snapshot.output.map((item) => {
                    if (item.type !== "fal.artifact" || !media[item.id] || !item.files?.length) return item;
                    const [first, ...rest] = item.files;
                    return {
                      ...item,
                      files: [{ ...first, url: media[item.id], url_expires_at: null }, ...rest],
                      metadata: { ...item.metadata, source_url: first.url },
                    };
                  }),
                },
              },
        );
      } catch {
        // not saved this time; the original link still works until it expires
      }
    },
    [updateTurn],
  );

  // Chats made before results were saved still point at fal's expiring links. Copy them over
  // when the chat is opened. A turn is only tried once per visit, so an expired link does not
  // cause repeated requests.
  const backfilled = useRef(new Set<string>());
  useEffect(() => {
    if (mode !== "live" || !serverReady || running || !thread) return;
    for (const turn of thread.turns) {
      if (!turn.snapshot || backfilled.current.has(turn.id)) continue;
      backfilled.current.add(turn.id);
      void saveResults(thread.id, turn.id, turn.snapshot);
    }
  }, [mode, serverReady, running, thread, saveResults]);

  const stream = useCallback(
    async (url: string, payload: ChatRequest | AnswerRequest, threadId: string, turnId: string) => {
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      respRef.current = null;
      lastSnap.current = null;
      setRunning({ threadId, turnId });
      updateTurn(threadId, turnId, (t) => ({ ...t, runStartedAt: Date.now() }));
      let aborted = false;
      try {
        const open = () =>
          fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            signal: ctrl.signal,
          });
        let res = await open();
        if (res.status === 401) {
          // The session cookie was missing or expired: get a new one and try once more.
          await fetch("/api/session");
          res = await open();
        }
        if (!res.ok) {
          const j = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(j?.error ?? `The request failed (${res.status}).`);
        }
        for await (const ev of readEvents(res)) {
          if (ev.type === "meta") setMode(ev.mode);
          else if (ev.type === "snapshot") {
            respRef.current = ev.snapshot.id;
            lastSnap.current = ev.snapshot;
            patchSnapshot(threadId, turnId, ev.snapshot);
          } else {
            updateTurn(threadId, turnId, (t) => ({ ...t, error: { message: ev.message, hint: ev.hint } }));
          }
        }
      } catch (err) {
        if (ctrl.signal.aborted) aborted = true;
        else {
          const message = err instanceof Error ? err.message : "The request failed.";
          updateTurn(threadId, turnId, (t) => ({ ...t, error: { message } }));
        }
      } finally {
        updateTurn(threadId, turnId, (t) => ({ ...t, finishedAt: Date.now(), stopped: aborted ? true : t.stopped }));
        setRunning(null);
        abortRef.current = null;
        const done = lastSnap.current;
        if (done && done.fal.phase === "finished" && !backfilled.current.has(turnId)) {
          backfilled.current.add(turnId); // so the open-chat backfill does not copy it again
          void saveResults(threadId, turnId, done);
        }
        void refreshUsage();
      }
    },
    [patchSnapshot, updateTurn, saveResults, refreshUsage, backfilled],
  );

  const send = useCallback(
    async (
      raw: string,
      drafts: DraftAttachment[],
      // One-off overrides for buttons like "Make it Best", without touching the saved choices.
      opts?: { quality?: QualityId; options?: OptionsCount },
    ) => {
      if (running) return;
      const body = raw.trim();
      const refs = drafts.filter((d) => d.status === "ready").map(toRef);
      if (!body && refs.length === 0) return;

      const turn: Turn = { id: uid(), text: body, attachments: refs, snapshot: null, startedAt: Date.now() };
      let threadId: string;
      let conversationId: string | undefined;

      if (thread) {
        threadId = thread.id;
        conversationId = thread.conversationId;
        setThreads((prev) =>
          prev.map((t) =>
            t.id !== threadId
              ? t
              : {
                  ...t,
                  updatedAt: Date.now(),
                  title: t.turns.length ? t.title : titleFrom(body || refs[0]?.name || ""),
                  turns: [...t.turns, turn],
                },
          ),
        );
      } else {
        threadId = uid();
        const created: Thread = {
          id: threadId,
          title: titleFrom(body || refs[0]?.name || ""),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          turns: [turn],
        };
        setThreads((prev) => [created, ...prev]);
        setActiveId(threadId);
      }

      setView("chat");
      setText("");
      setAtts([]);
      stick.current = true;
      if (inputRef.current) inputRef.current.style.height = "auto";
      await stream(
        "/api/chat",
        {
          text: body,
          conversationId,
          attachments: refs,
          quality: opts?.quality ?? quality,
          options: opts?.options ?? options,
          askFirst,
        },
        threadId,
        turn.id,
      );
    },
    [running, thread, stream, quality, options, askFirst],
  );

  const answer = useCallback(
    async (turn: Turn, req: AgentInputRequest, ans: AgentAnswer) => {
      if (running || !thread || !turn.snapshot) return;
      await stream(
        "/api/answer",
        {
          responseId: turn.snapshot.id,
          inputRequestId: req.id,
          answer: ans,
          demo: {
            text: turn.text,
            attachments: turn.attachments,
            conversationId: thread.conversationId ?? "",
            options,
          },
        },
        thread.id,
        turn.id,
      );
    },
    [running, thread, stream, options],
  );

  const stop = useCallback(() => {
    const id = respRef.current;
    abortRef.current?.abort();
    // Closing the stream only stops watching. This asks fal to stop the work itself.
    if (id) {
      void fetch("/api/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ responseId: id }),
      }).catch(() => {});
    }
  }, []);

  const retry = useCallback(
    (turn: Turn) => {
      if (running || !thread) return;
      setThreads((prev) =>
        prev.map((t) => (t.id === thread.id ? { ...t, turns: t.turns.filter((x) => x.id !== turn.id) } : t)),
      );
      void send(
        turn.text,
        turn.attachments.map((a) => refToDraft(a, uid())),
      );
    },
    [running, thread, send],
  );

  // ----- attachments -----

  // Dropping files anywhere on the sheet attaches them. The counter copes with enter/leave firing on children.
  const dragDepth = useRef(0);
  const [dropping, setDropping] = useState(false);
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  const addFiles = useCallback((files: File[]) => {
    for (const file of files) {
      const id = uid();
      const draft: DraftAttachment = {
        id,
        name: file.name || "pasted file",
        kind: kindFromMime(file.type),
        status: "uploading",
        mime: file.type,
        previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
      };
      setAtts((p) => [...p, draft]);

      const form = new FormData();
      form.append("file", file);
      fetch("/api/upload", { method: "POST", body: form })
        .then(async (r) => {
          const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
          if (!r.ok || !j.url) throw new Error(j.error ?? "Upload failed");
          setAtts((p) => p.map((a) => (a.id === id ? { ...a, status: "ready", url: j.url } : a)));
        })
        .catch((e: unknown) =>
          setAtts((p) =>
            p.map((a) =>
              a.id === id ? { ...a, status: "error", error: e instanceof Error ? e.message : "Upload failed" } : a,
            ),
          ),
        );
    }
  }, []);

  const addLink = useCallback((url: string) => {
    let name = url;
    try {
      name = new URL(url).hostname;
    } catch {
      // keep the raw string
    }
    setAtts((p) => [
      ...p,
      {
        id: uid(),
        name,
        kind: "url",
        status: "ready",
        url,
      },
    ]);
  }, []);

  const removeAtt = useCallback((id: string) => {
    setAtts((p) => {
      const gone = p.find((a) => a.id === id);
      if (gone?.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(gone.previewUrl);
      return p.filter((a) => a.id !== id);
    });
  }, []);

  const artifactDraft = (a: AgentArtifact): DraftAttachment => {
    const f = primaryFile(a);
    const title = (a.metadata as { title?: string } | undefined)?.title ?? "previous result";
    return {
      id: uid(),
      name: title,
      kind: "artifact",
      status: "ready",
      url: f?.url,
      mime: f?.mime_type,
      artifactId: a.id,
      previewUrl: isVideoArtifact(a) ? undefined : f?.url,
    };
  };

  const onEdit = (a: AgentArtifact) => {
    setAtts((p) => [...p.filter((x) => x.kind !== "artifact"), artifactDraft(a)]);
    inputRef.current?.focus();
  };
  // Two, not three: credit on the issued key is limited, and each variation is a paid run.
  const onVariations = (a: AgentArtifact) =>
    void send("Make 2 variations of this.", [artifactDraft(a)], { options: 1 });
  const onAnimate = (a: AgentArtifact) =>
    void send("Animate this into a 5-second video.", [artifactDraft(a)], { options: 1 });
  // Explore cheap, then spend on the one you picked: re-render it at the top tier.
  const onUpgrade = (a: AgentArtifact) =>
    void send("Re-render this exactly as it is, at the highest quality.", [artifactDraft(a)], {
      quality: "best",
      options: 1,
    });

  const onPick = (turn: Turn, a: AgentArtifact) => {
    if (!thread) return;
    updateTurn(thread.id, turn.id, (t) => ({ ...t, pickedId: a.id }));
    // Keep the choice on fal's side too. A failure here is harmless: the local pick stands.
    if (turn.snapshot) {
      void fetch("/api/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          responseId: turn.snapshot.id,
          artifactId: a.id,
          sequenceNumber: turn.snapshot.fal.sequence_number,
        }),
      }).catch(() => {});
    }
  };

  // ----- navigation -----

  const newChat = () => {
    setActiveId(null);
    setView("chat");
    setDrawer(false);
    setText("");
    setAtts([]);
  };
  const openThread = (id: string) => {
    setActiveId(id);
    setView("chat");
    setDrawer(false);
    stick.current = true;
  };
  const deleteThread = (id: string) => {
    if (running?.threadId === id) return;
    setThreads((prev) => prev.filter((t) => t.id !== id));
    if (activeId === id) setActiveId(null);
    synced.current.delete(id);
    void fetch(`/api/threads/${id}`, { method: "DELETE" }).catch(() => {});
  };

  const spend = useMemo(() => {
    if (!thread) return 0;
    return thread.turns.reduce((sum, t) => sum + (t.snapshot ? (deriveView(t.snapshot).costUsd ?? 0) : 0), 0);
  }, [thread]);

  const empty = !thread || thread.turns.length === 0;
  const hasArtifactDraft = atts.some((a) => a.kind === "artifact");
  const placeholder = hasArtifactDraft
    ? "Describe the change you want"
    : empty
      ? "Describe what you want to make"
      : "Ask for a change, or something new";

  const sidebarProps: ComponentProps<typeof Sidebar> = {
    threads,
    activeId,
    view,
    mode,
    usage,
    account,
    theme,
    onTheme: setTheme,
    onSelect: openThread,
    onNew: newChat,
    onDelete: deleteThread,
    onLibrary: () => {
      setView("library");
      setDrawer(false);
    },
    onClose: () => setDrawer(false),
  };

  // The one fact today's greeting is built from: how many results were made since midnight.
  const madeToday = threads.reduce(
    (sum, t) =>
      sum +
      t.turns.reduce(
        (s, turn) => s + (turn.startedAt >= dayStart && turn.snapshot ? deriveView(turn.snapshot).artifacts.length : 0),
        0,
      ),
    0,
  );
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const greeting = `${part}. ${madeToday === 0 ? "Nothing made yet today" : `${plural(madeToday, "result")} made today`}${
    usage && !usage.disabled ? `, ${formatUsd(usage.usdLeft)} left.` : "."
  }`;

  const threadResults = thread
    ? thread.turns.reduce((s, t) => s + (t.snapshot ? deriveView(t.snapshot).artifacts.length : 0), 0)
    : 0;
  const allResults = threads.reduce(
    (s, t) => s + t.turns.reduce((n, turn) => n + (turn.snapshot ? deriveView(turn.snapshot).artifacts.length : 0), 0),
    0,
  );
  const composer = (
    <Composer
      text={text}
      onText={setText}
      attachments={atts}
      onRemove={removeAtt}
      onFiles={addFiles}
      onLink={addLink}
      onSend={() => void send(text, atts)}
      onStop={stop}
      running={!!running}
      placeholder={placeholder}
      inputRef={inputRef}
      quality={quality}
      onQuality={setQuality}
      showQuality={mode === "live"}
      options={options}
      onOptions={setOptions}
      askFirst={askFirst}
      onAskFirst={setAskFirst}
      voice={voiceOk}
      onVoice={(english) => setText((t) => (t.trim() ? `${t.trim()} ${english}` : english))}
    />
  );

  const showTitleRow = view === "library" || !empty;
  const title = view === "library" ? "Library" : (thread?.title ?? "New chat");
  const subline =
    view === "library"
      ? `${plural(allResults, "result")} across ${plural(threads.length, "chat")}`
      : `${threadResults === 0 ? "No results yet" : plural(threadResults, "result")}${
          spend > 0 ? ` · ${formatUsd(spend)} ${mode === "demo" ? "simulated" : "spent"} in this chat` : ""
        }`;

  return (
    <div className="flex h-dvh overflow-hidden bg-chrome">
      <aside className={`hidden shrink-0 transition-[width] duration-200 md:block ${railed ? "w-[72px]" : "w-64"}`}>
        <Sidebar {...sidebarProps} collapsed={railed} onToggleCollapse={toggleRail} />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink/40" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-[84%] max-w-xs bg-chrome shadow-float">
            <Sidebar {...sidebarProps} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* On a phone the frame becomes a 48px bar on the tinted ground, with the sheet below. */}
        <div className="flex h-12 shrink-0 items-center gap-1 px-2 md:hidden">
          <button type="button" onClick={() => setDrawer(true)} aria-label="Open menu" className="inline-flex size-11 items-center justify-center rounded-full hover:bg-bg">
            <IconMenu />
          </button>
        </div>

        <main className="flex min-h-0 flex-1 flex-col md:py-4 md:pr-4">
          <div
            onDragEnter={(e) => {
              if (view !== "chat" || !hasFiles(e)) return;
              e.preventDefault();
              dragDepth.current += 1;
              setDropping(true);
            }}
            onDragOver={(e) => {
              if (view === "chat" && hasFiles(e)) e.preventDefault();
            }}
            onDragLeave={(e) => {
              if (!hasFiles(e)) return;
              dragDepth.current = Math.max(0, dragDepth.current - 1);
              if (dragDepth.current === 0) setDropping(false);
            }}
            onDrop={(e) => {
              if (view !== "chat" || !hasFiles(e)) return;
              e.preventDefault();
              dragDepth.current = 0;
              setDropping(false);
              const files = Array.from(e.dataTransfer.files);
              if (files.length > 0) addFiles(files);
              inputRef.current?.focus();
            }}
            className="relative isolate flex min-h-0 flex-1 flex-col overflow-hidden bg-bg max-md:rounded-t-[20px] md:rounded-[20px] md:border md:border-line"
          >
            <MistLandscape />
            {dropping && (
              <div
                role="status"
                className="pointer-events-none absolute inset-3 z-30 flex flex-col items-center justify-center gap-2 rounded-[20px] border-2 border-dashed border-accent bg-bg/90 text-center"
              >
                <p className="font-display text-[26px] leading-tight">Drop to attach</p>
                <p className="text-[15px] text-muted">Photos, videos, PDFs or text files</p>
              </div>
            )}
            {showTitleRow && (
              <header className="shrink-0 px-5 pb-3 pt-6 md:px-8 md:pt-7">
                <div className="mx-auto w-full max-w-[44rem]">
                  <h1 className="truncate font-display text-[22px] font-medium leading-tight tracking-[-0.02em] md:text-[24px]">{title}</h1>
                  <p className="mt-1 text-[14px] tabular-nums text-muted">{subline}</p>
                </div>
              </header>
            )}

            {view === "library" ? (
              <div className="min-h-0 flex-1 overflow-y-auto">
                <Library threads={threads} onOpen={openThread} />
              </div>
            ) : (
              <>
                <div
                  ref={scrollRef}
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
                  }}
                  className="min-h-0 flex-1 overflow-y-auto"
                >
                  <div
                    className={`mx-auto w-full px-5 md:px-8 ${
                      empty ? "flex min-h-full max-w-[48rem] flex-col justify-center pb-[12vh] pt-10" : "max-w-[48rem] space-y-10 py-5"
                    }`}
                  >
                    {empty ? (
                      <div>
                        <h1 className="text-center font-display text-[28px] font-normal leading-[1.2] tracking-[-0.02em] text-balance md:text-[34px]">
                          {greeting}
                        </h1>
                      </div>
                    ) : (
                      thread.turns.map((turn) => (
                        <TurnView
                          key={turn.id}
                          turn={turn}
                          live={running?.turnId === turn.id}
                          busy={!!running}
                          canAnimate={video}
                          onAnswer={answer}
                          onEdit={onEdit}
                          onVariations={onVariations}
                          onAnimate={onAnimate}
                          onUpgrade={onUpgrade}
                          onPick={onPick}
                          onRetry={retry}
                        />
                      ))
                    )}
                  </div>
                </div>

                <div className="shrink-0 px-5 pb-5 pt-2 md:px-8">
                  <div className="mx-auto w-full max-w-[48rem]">{composer}</div>
                </div>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
