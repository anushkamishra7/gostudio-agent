import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Studio, an AI creative agent",
  description: "Describe what you want. An agent makes or edits images and videos and shows its work.",
};

// Runs before the first paint so the page never flashes the wrong theme. Light is the Mist
// palette (white, teal, mountain green), dark is its companion.
const THEME_SCRIPT = `(function(){try{var p=localStorage.getItem('studio.theme')||'system';var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-palette',d?'mist-dark':'mist');}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="k h-full antialiased"
      data-palette="mist"
      data-type="editorial"
      data-shape="pill"
      data-density="regular"
      data-texture="none"
      data-motion="smooth"
      suppressHydrationWarning
    >
      <head>
        {/* Gambetta, Satoshi and Boska (the public pages' headlines), from Fontshare's CDN (Kaleido: Fontshare only, not re-hosted). */}
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="preconnect" href="https://cdn.fontshare.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=gambetta@variable&display=swap" />
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=satoshi@variable&display=swap" />
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=boska@variable&display=swap" />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="h-full">{children}</body>
    </html>
  );
}
