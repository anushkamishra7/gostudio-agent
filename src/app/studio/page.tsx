import type { Metadata } from "next";
import { ChatShell } from "@/components/chat-shell";

export const metadata: Metadata = {
  title: "Studio",
};

export default function StudioPage() {
  return <ChatShell />;
}
