import type { Metadata } from "next";
import { AuthForm } from "@/components/site/auth-form";
import { Backdrop } from "@/components/site/backdrop";
import { GuestLink } from "@/components/site/guest-link";
import { SiteHeader } from "@/components/site/site-header";

export const metadata: Metadata = { title: "Sign up · Studio" };

export default function SignupPage() {
  return (
    <div data-palette="mist" className="relative isolate flex min-h-dvh flex-col text-ink">
      <Backdrop centre />
      <SiteHeader show="login" />
      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-16 pt-4">
        <AuthForm mode="signup" />
        <GuestLink />
      </main>
    </div>
  );
}
