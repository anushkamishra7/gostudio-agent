import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Backdrop } from "@/components/site/backdrop";
import { SiteHeader } from "@/components/site/site-header";

export const metadata: Metadata = {
  title: "Studio, an AI creative agent",
  description: "Describe an image. An agent plans it, asks what it needs, and shows every step.",
};

// The public front page: one photograph, one sentence, one way in. The light palette is pinned
// here because the text sits on a bright sky in every theme.
export default function Home() {
  return (
    <div data-palette="mist" className="relative isolate flex min-h-dvh flex-col text-ink">
      <Backdrop centre develop />
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 pb-[12vh] pt-[8vh] text-center md:pt-[10vh]">
        <h1 className="hero-lines font-boska text-[46px] font-normal leading-[1.02] tracking-[-0.02em] md:text-[88px]">
          <span className="line">
            <span data-line style={{ "--i": 0 } as CSSProperties}>
              Describe it.
            </span>
          </span>
          <span className="line">
            <span data-line style={{ "--i": 1 } as CSSProperties}>
              Watch it <span className="develop-word">made.</span>
            </span>
          </span>
        </h1>
        <p data-load style={{ "--d": "620ms" } as CSSProperties} className="mx-auto mt-8 max-w-[34rem] text-[17px] leading-relaxed text-ink md:text-[19px]">
          An AI agent that plans your image, asks what it needs, and shows every step as it works.
        </p>
        <div data-load style={{ "--d": "700ms" } as CSSProperties} className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href="/signup" className="btn-pill btn-primary w-full sm:w-auto">
            Start creating
          </Link>
          <Link href="/studio" className="btn-pill btn-glass w-full sm:w-auto">
            Try it without an account
          </Link>
        </div>
      </main>

    </div>
  );
}
