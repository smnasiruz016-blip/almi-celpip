"use client";

// RR-475 · a signed-in learner never sees "Log in" anywhere. Public pages stay static; this small client link asks
// /api/me through the same per-path probe as the header and swaps itself once the answer arrives:
//   signed out → the link as written (e.g. "Already have an account? Log in →");
//   signed in  → `signedIn` instead (e.g. "Go to practice →" pointing at /practice), or nothing when `signedIn` is null.
// A link to /login is not drawn until the probe says "signed out", so it never flashes to a signed-in learner.
// RR-480c: the same for /signup (the "Try free for 48 hours" buttons): a signed-in learner never sees one.
// Same component as AlmiPrep RR-473.
import Link from "next/link";
import type { ReactNode } from "react";
import { useAuthState } from "./useSignedIn";

export function AuthAwareLink({
  href,
  className,
  children,
  signedIn,
}: {
  href: string;
  className?: string;
  children: ReactNode;
  signedIn: { href: string; label?: ReactNode } | null;
}) {
  const state = useAuthState();
  if (state === "unknown" && (href === "/login" || href === "/signup")) return null;
  if (state === "in") {
    if (!signedIn) return null;
    return (
      <Link href={signedIn.href} className={className}>
        {signedIn.label ?? children}
      </Link>
    );
  }
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}
