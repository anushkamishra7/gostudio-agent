// Shared control styles. Targets are 44px on a phone and 36-40px on desktop; the accent is
// reserved for the one primary action in view.
export const ghostPill =
  "inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border border-line bg-bg px-4 text-[14px] font-medium text-ink transition-colors hover:border-line-strong hover:bg-panel disabled:opacity-50 disabled:hover:bg-bg md:min-h-9 md:px-3.5 md:text-[13px]";

export const accentPill =
  "inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] bg-accent px-5 text-[14px] font-medium text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40 md:min-h-10";

export const inkPill =
  "inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] bg-ink px-5 text-[14px] font-medium text-bg transition-opacity hover:opacity-90 disabled:opacity-40 md:min-h-10";

export const iconButton =
  "inline-flex size-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-panel hover:text-ink disabled:opacity-40";
