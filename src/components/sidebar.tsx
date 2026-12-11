"use client";

import Link from "next/link";
import { useState } from "react";
import type { UsageView } from "@/lib/limits";
import { formatUsd } from "@/lib/snapshot";
import type { Thread } from "@/lib/store";
import type { ThemePref } from "@/lib/theme";
import type { AppMode } from "@/lib/types";
import { IconChat, IconChevronDown, IconGrid, IconMoon, IconNewChat, IconPlus, IconSidebar, IconSun, IconTrash, IconUser, IconX } from "./icons";

interface Props {
  threads: Thread[];
  activeId: string | null;
  view: "chat" | "library";
  mode: AppMode | null;
  usage: UsageView | null;
  /** The signed-in account, null for a guest, undefined while unknown. */
  account?: { email: string } | null;
  theme: ThemePref;
  onTheme: (t: ThemePref) => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onLibrary: () => void;
  onClose?: () => void;
  /** Desktop only: fold the sidebar to a rail of icons. */
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

// "system" follows the device until the visitor flips the switch, which then sets light or dark.
function isDark(theme: ThemePref): boolean {
  if (theme === "system") return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
  return theme === "dark";
}

// The sidebar sits on the tinted frame ground, not on the white sheet, with no rule between them.
export function Sidebar({ threads, activeId, view, mode, usage, account, theme, onTheme, onSelect, onNew, onDelete, onLibrary, onClose, collapsed, onToggleCollapse }: Props) {
  const [listOpen, setListOpen] = useState(true);
  const sorted = [...threads].sort((a, b) => b.updatedAt - a.updatedAt);
  const ratio = usage && usage.usdLimit > 0 ? Math.min(1, usage.usdLeft / usage.usdLimit) : 0;
  const low = !!usage && ratio < 0.2;

  if (collapsed) {
    return <Rail view={view} account={account} onNew={onNew} onLibrary={onLibrary} onExpand={onToggleCollapse} />;
  }

  return (
    <nav aria-label="Conversations" className="flex h-full w-full flex-col px-3 pb-4 pt-4 md:pt-4">
      <div className="flex items-center justify-end px-2 pb-3 md:hidden">
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close menu" className="inline-flex size-11 items-center justify-center rounded-full hover:bg-bg md:hidden">
            <IconX />
          </button>
        )}
      </div>

      {/* Top row: the Library and, on desktop, the button that folds the sidebar to a rail. */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onLibrary}
          aria-current={view === "library" ? "page" : undefined}
          className={`flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-[10px] px-4 text-[14px] transition-colors hover:bg-bg/70 ${
            view === "library" ? "bg-bg font-medium text-ink" : "text-ink"
          }`}
        >
          <IconGrid width={16} height={16} /> Library
        </button>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Close sidebar"
            title="Close sidebar"
            className="hidden size-11 shrink-0 items-center justify-center rounded-[10px] text-ink/80 transition-colors hover:bg-bg hover:text-ink md:inline-flex"
          >
            <IconSidebar width={26} height={26} strokeWidth={1.6} />
          </button>
        )}
      </div>

      {/* The chats header: a quiet row that folds the list, with a square "+" for a new chat. */}
      <div className="mt-4 flex min-h-12 items-center justify-between rounded-[14px] bg-bg/70 py-1.5 pl-1.5 pr-1.5">
        <button
          type="button"
          onClick={() => setListOpen((o) => !o)}
          aria-expanded={listOpen}
          aria-controls="chat-list"
          className="flex min-h-9 items-center gap-1.5 rounded-[10px] px-2.5 text-[15px] font-medium text-ink transition-colors hover:bg-panel max-md:min-h-11"
        >
          Chats
          <IconChevronDown width={16} height={16} className={`text-muted transition-transform duration-200 ${listOpen ? "" : "-rotate-90"}`} />
        </button>
        <button
          type="button"
          onClick={onNew}
          aria-label="New chat"
          title="New chat"
          className="inline-flex size-9 items-center justify-center rounded-[10px] bg-panel text-ink transition-colors hover:bg-line max-md:size-11"
        >
          <IconPlus width={20} height={20} />
        </button>
      </div>
      {!listOpen && <div className="flex-1" />}
      <ul id="chat-list" hidden={!listOpen} className="-mx-1 mt-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1 pb-2">
        {sorted.length === 0 && <li className="px-4 py-2 text-[14px] text-muted">Your chats will appear here.</li>}
        {sorted.map((t) => {
          const active = view === "chat" && t.id === activeId;
          return (
            <li key={t.id} className="group relative">
              <button
                type="button"
                onClick={() => onSelect(t.id)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 w-full items-center gap-2.5 rounded-[10px] pl-4 pr-12 text-left text-[14px] transition-colors hover:bg-bg/70 ${
                  active ? "bg-bg font-medium" : ""
                }`}
              >
                <IconChat width={15} height={15} className="shrink-0 text-muted" />
                <span className="truncate">{t.title}</span>
              </button>
              <button
                type="button"
                onClick={() => onDelete(t.id)}
                aria-label={`Delete chat: ${t.title}`}
                className="absolute right-1 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted opacity-100 hover:bg-line hover:text-ink focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
              >
                <IconTrash width={15} height={15} />
              </button>
            </li>
          );
        })}
      </ul>

      <AccountRow account={account} />

      {/* The budget ruler: what is left of today, drawn at its true ratio. */}
      {usage && (
        <div className="px-4 pb-4 pt-3">
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="text-muted">Today&rsquo;s budget</span>
            <span className="tabular-nums text-ink">{usage.disabled ? "Paused" : `${formatUsd(usage.usdLeft)} left`}</span>
          </div>
          <div
            role="progressbar"
            aria-label="Budget left today"
            aria-valuemin={0}
            aria-valuemax={usage.usdLimit}
            aria-valuenow={usage.usdLeft}
            className="mt-2 h-1 overflow-hidden rounded-full bg-line"
          >
            <div className={`h-full rounded-full ${low || usage.disabled ? "bg-warn" : "bg-ink"}`} style={{ width: `${(usage.disabled ? 0 : ratio) * 100}%` }} />
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 px-2 pt-1">
        <p
          className="flex min-w-0 items-center gap-2 whitespace-nowrap text-[13px] text-muted"
          title={mode === "demo" ? "Demo mode: the agent is simulated" : mode === "live" ? "Connected to fal Agent" : "Connecting"}
        >
          <span
            aria-hidden="true"
            className={`size-1.5 shrink-0 rounded-full ${mode === "live" ? "bg-ok" : mode === "demo" ? "bg-warn" : "bg-line-strong"}`}
          />
          {mode === "demo" ? "Demo mode" : mode === "live" ? "fal Agent" : "Connecting"}
          <span className="sr-only">{mode === "demo" ? ": the agent is simulated" : mode === "live" ? " connected" : ""}</span>
        </p>
        <ThemeSwitch dark={isDark(theme)} onChange={(dark) => onTheme(dark ? "dark" : "light")} />
      </div>
    </nav>
  );
}

// Log out forgets the session cookie and the chats this browser kept, then returns to the front page.
async function logOut() {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    // even offline, clear what this browser holds
  }
  try {
    window.localStorage.removeItem("studio.threads.v1");
  } catch {
    // storage blocked
  }
  window.location.replace("/");
}

function AccountRow({ account }: { account: { email: string } | null | undefined }) {
  if (account === undefined) return null;
  if (!account) {
    return (
      <div className="mx-2 mb-1 mt-3 flex items-center justify-between gap-2 rounded-[12px] bg-bg px-3 py-2.5">
        <span className="text-[13px] leading-snug text-muted">Guest. Sign up to keep your chats on any device.</span>
        <Link href="/signup" className="inline-flex min-h-9 shrink-0 items-center rounded-[10px] px-2.5 text-[13px] font-medium text-accent hover:underline max-md:min-h-11">
          Sign up
        </Link>
      </div>
    );
  }
  return (
    <div className="mx-2 mb-1 mt-3 flex items-center justify-between gap-2 px-2">
      <span className="min-w-0 truncate text-[13px] text-ink" title={account.email}>
        {account.email}
      </span>
      <button
        type="button"
        onClick={() => void logOut()}
        className="inline-flex min-h-9 shrink-0 items-center rounded-[10px] px-2.5 text-[13px] font-medium text-muted hover:bg-bg hover:text-ink max-md:min-h-11"
      >
        Log out
      </button>
    </div>
  );
}

// The folded sidebar: one column of icons, like a tool rail. Chats and the account open it again.
function Rail({
  view,
  account,
  onNew,
  onLibrary,
  onExpand,
}: {
  view: "chat" | "library";
  account: { email: string } | null | undefined;
  onNew: () => void;
  onLibrary: () => void;
  onExpand?: () => void;
}) {
  const item =
    "inline-flex size-11 items-center justify-center rounded-[12px] text-ink/80 transition-colors hover:bg-bg hover:text-ink";
  return (
    <nav aria-label="Conversations" className="flex h-full w-full flex-col items-center gap-1 pb-4 pt-4">
      <button type="button" onClick={onExpand} aria-label="Open sidebar" title="Open sidebar" className={item}>
        <IconSidebar width={26} height={26} strokeWidth={1.6} />
      </button>
      <button type="button" onClick={onNew} aria-label="New chat" title="New chat" className={`${item} mt-3 bg-bg text-ink`}>
        <IconNewChat width={20} height={20} />
      </button>
      <button type="button" onClick={onExpand} aria-label="Your chats" title="Your chats" className={item}>
        <IconChat width={20} height={20} />
      </button>
      <button
        type="button"
        onClick={onLibrary}
        aria-label="Library"
        aria-current={view === "library" ? "page" : undefined}
        title="Library"
        className={`${item} ${view === "library" ? "bg-bg text-ink" : ""}`}
      >
        <IconGrid width={20} height={20} />
      </button>
      <div className="mt-auto">
        {account ? (
          <button
            type="button"
            onClick={onExpand}
            aria-label={`Account: ${account.email}`}
            title={account.email}
            className="inline-flex size-9 items-center justify-center rounded-full bg-accent text-[13px] font-medium uppercase text-accent-ink"
          >
            {account.email.slice(0, 2)}
          </button>
        ) : account === null ? (
          <Link href="/signup" aria-label="Sign up" title="Sign up" className={item}>
            <IconUser width={20} height={20} />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

// One switch: light on the left, dark on the right. The knob carries the current icon.
function ThemeSwitch({ dark, onChange }: { dark: boolean; onChange: (dark: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? "Switch to light" : "Switch to dark"}
      onClick={() => onChange(!dark)}
      className="relative inline-flex h-8 w-14 shrink-0 items-center rounded-full bg-bg p-1 transition-colors max-md:h-9 max-md:w-16"
    >
      <span
        aria-hidden="true"
        className={`inline-flex size-6 items-center justify-center rounded-full bg-ink text-bg transition-transform duration-200 max-md:size-7 ${
          dark ? "translate-x-6 max-md:translate-x-7" : "translate-x-0"
        }`}
      >
        {dark ? <IconMoon width={13} height={13} /> : <IconSun width={13} height={13} />}
      </span>
    </button>
  );
}
