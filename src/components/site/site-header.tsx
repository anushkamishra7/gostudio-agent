import Link from "next/link";

// Both links share one height and type size so they sit on the same line; only the fill differs.
const linkCls =
  "inline-flex h-11 items-center justify-center rounded-full px-5 text-[15px] font-medium leading-none text-ink transition-colors hover:bg-white/55";
const primaryCls = "btn-pill btn-primary !min-h-11 !px-5 !text-[15px] leading-none";

// The bar across the public pages: the account links, pinned to the right edge of the window.
export function SiteHeader({ show = "both" }: { show?: "both" | "login" | "signup" }) {
  return (
    <header className="flex w-full items-center justify-end px-4 py-4 md:px-8 md:py-5">
      <nav aria-label="Account" className="flex items-center gap-2">
        {show !== "signup" && (
          <Link href="/login" className={linkCls}>
            Log in
          </Link>
        )}
        {show !== "login" && (
          <Link href="/signup" className={primaryCls}>
            Sign up
          </Link>
        )}
      </nav>
    </header>
  );
}
