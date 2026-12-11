"use client";

import dynamic from "next/dynamic";

// History lives in this browser's localStorage, so the app renders on the client only.
const ChatApp = dynamic(() => import("./chat-app").then((m) => m.ChatApp), {
  ssr: false,
  loading: () => (
    <div className="flex h-dvh items-center justify-center text-sm text-muted" role="status">
      Loading studio…
    </div>
  ),
});

export function ChatShell() {
  return <ChatApp />;
}
