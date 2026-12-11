import Link from "next/link";

// Under the login and signup cards: the studio works without an account too.
export function GuestLink() {
  return (
    <Link
      href="/studio"
      className="btn-pill btn-glass mt-5 !min-h-11 !px-5 !text-[14px]"
    >
      Continue without an account
    </Link>
  );
}
