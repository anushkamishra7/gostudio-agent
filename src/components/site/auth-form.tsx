"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { passwordChecks, passwordOk } from "@/lib/auth-rules";

type Mode = "login" | "signup";

const COPY = {
  login: {
    title: "Welcome back",
    sub: "Log in to continue to Studio.",
    button: "Log in",
    busy: "Logging in…",
    other: { lead: "New here?", label: "Create an account", href: "/signup" },
  },
  signup: {
    title: "Create your account",
    sub: "Your chats and pictures stay with you on any device.",
    button: "Create account",
    busy: "Creating your account…",
    other: { lead: "Already have an account?", label: "Log in", href: "/login" },
  },
} as const;

// The chats a browser keeps for an anonymous visitor (see lib/store.ts). Cleared when the browser
// switches to another account's session, so one person's chats are never copied into another's.
const THREADS_KEY = "studio.threads.v1";

const inputCls =
  "block min-h-11 w-full rounded-[10px] border border-line bg-white px-3.5 text-[16px] text-ink outline-none transition-colors placeholder:text-ink-3 hover:border-line-strong focus:border-accent focus-visible:outline-none focus:ring-3 focus:ring-accent/15 aria-[invalid=true]:border-err";

export function AuthForm({ mode }: { mode: Mode }) {
  const c = COPY[mode];
  const router = useRouter();
  const ids = { email: useId(), password: useId(), error: useId(), rules: useId() };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; field?: "email" | "password" } | null>(null);
  const checks = passwordChecks(password);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (mode === "signup" && !passwordOk(password)) {
      setError({ message: "Your password needs at least 8 characters, with a letter and a number.", field: "password" });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        field?: "email" | "password";
        switched?: boolean;
        fresh?: boolean;
      };
      if (!res.ok) {
        setError({ message: data.error ?? "Something went wrong. Try again.", field: data.field });
        setBusy(false);
        return;
      }
      if (data.switched || data.fresh) {
        try {
          window.localStorage.removeItem(THREADS_KEY);
        } catch {
          // storage blocked: nothing kept, nothing to clear
        }
      }
      // The studio reads its history when it mounts, so it starts from this account's chats.
      router.push("/studio");
    } catch {
      setError({ message: "Couldn't reach the server. Check your connection and try again." });
      setBusy(false);
    }
  }

  const emailErr = error?.field === "email";
  const pwErr = error?.field === "password";

  return (
    <div className="w-full max-w-[25rem] rounded-[18px] border border-white/70 bg-white/90 p-6 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_20px_48px_-20px_rgb(16_40_36/0.35)] backdrop-blur-md md:p-8">
      <h1 className="text-center font-boska text-[34px] font-normal leading-tight tracking-[-0.015em]">{c.title}</h1>
      <p className="mt-1.5 text-center text-[15px] text-ink-2">{c.sub}</p>

      <form onSubmit={submit} noValidate className="mt-7 space-y-4">
        <div>
          <label htmlFor={ids.email} className="mb-1.5 block text-[14px] font-medium">
            Email
          </label>
          <input
            id={ids.email}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            aria-invalid={emailErr || undefined}
            aria-describedby={emailErr ? ids.error : undefined}
            className={inputCls}
          />
          {emailErr && <FieldError id={ids.error} message={error.message} />}
        </div>

        <div>
          <label htmlFor={ids.password} className="mb-1.5 block text-[14px] font-medium">
            Password
          </label>
          <div className="relative">
            <input
              id={ids.password}
              type={show ? "text" : "password"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "login" ? "Your password" : "Choose a password"}
              aria-invalid={pwErr || undefined}
              aria-describedby={[mode === "signup" ? ids.rules : "", pwErr ? ids.error : ""].filter(Boolean).join(" ") || undefined}
              className={`${inputCls} pr-12`}
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide password" : "Show password"}
              aria-pressed={show}
              className="absolute right-1 top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-[8px] text-ink-3 transition-colors hover:text-ink"
            >
              <EyeIcon open={show} />
            </button>
          </div>
          {pwErr && <FieldError id={ids.error} message={error.message} />}
          {mode === "signup" && (
            <ul id={ids.rules} aria-label="Password rules" className="mt-3 space-y-1.5">
              {checks.map((r) => (
                <li key={r.id} className={`flex items-center gap-2 text-[14px] ${r.ok ? "text-ink" : "text-ink-3"}`}>
                  <span
                    aria-hidden="true"
                    className={`inline-flex size-4 items-center justify-center rounded-full border transition-colors ${
                      r.ok ? "border-accent bg-accent text-accent-ink" : "border-line-strong"
                    }`}
                  >
                    {r.ok && (
                      <svg viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M2.5 6.2 5 8.5l4.5-5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </span>
                  {r.label}
                  <span className="sr-only">{r.ok ? ", met" : ", not met yet"}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {error && !error.field && <FieldError id={ids.error} message={error.message} />}

        <button
          type="submit"
          disabled={busy}
          className="btn-pill btn-primary mt-3 w-full disabled:opacity-60"
        >
          {busy ? c.busy : c.button}
        </button>
      </form>

      <p className="mt-6 text-center text-[14px] text-ink-2">
        {c.other.lead}{" "}
        <Link href={c.other.href} className="font-medium text-accent underline-offset-4 hover:underline">
          {c.other.label}
        </Link>
      </p>
    </div>
  );
}

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} role="alert" className="mt-2 text-[14px] leading-snug text-err">
      {message}
    </p>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
      {open && <path d="M4 4l16 16" />}
    </svg>
  );
}
