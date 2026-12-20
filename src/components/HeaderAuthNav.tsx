"use client";

// RR-452 · AlmiCELPIP's own header actions (desktop). Signed out: Practice · Log in · [Try free for 48 hours].
// Signed in: Practice · Mock tests · Account. Before RR-452 the header always said "Log in", also to a signed-in learner.
import Link from "next/link";
import { GET_STARTED_HREF, GET_STARTED_LABEL, navForState } from "./header-nav";
import { useAuthState } from "./useSignedIn";

const LINK =
  "rounded-sm text-base font-semibold text-almi-ink hover:text-almi-coral focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-almi-coral focus-visible:ring-offset-2 focus-visible:ring-offset-almi-bg";

export function HeaderAuthNav() {
  const authState = useAuthState(); // RR-475: "Log in" only once the probe says signed out
  return (
    <div className="flex items-center gap-x-4">
      {navForState(authState).map((item) => (
        <Link key={item.href} href={item.href} className={LINK}>
          {item.label}
        </Link>
      ))}
      {/* RR-480c: the 48-hour button only once /api/me says signed out (it flashed to signed-in learners) */}
      {authState !== "out" ? null : (
        <Link
          href={GET_STARTED_HREF}
          className="inline-flex min-h-[40px] items-center justify-center bg-almi-coral px-5 py-2 text-sm font-semibold text-almi-ink hover:bg-almi-coral-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-almi-coral/30"
          style={{ borderRadius: 9999 }}
        >
          {GET_STARTED_LABEL}
        </Link>
      )}
    </div>
  );
}
