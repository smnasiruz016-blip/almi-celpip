"use client";

// RR-452 · whether the visitor is signed in, for the header. Until /api/me answers (and on the server) the answer is
// "signed out", which matches the static HTML, so there is no hydration mismatch; the links swap once it answers.
// RR-475: the answer is cached per PATH, not per page load (see auth-probe.ts), and both hooks re-ask when the path
// changes ([path] deps), so after a form sign-in the header stops saying "Log in" on the very next page.
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createPathProbe, fetchSignedIn } from "./auth-probe";

const ask = createPathProbe(fetchSignedIn);

/**
 * RR-475 · the same probe, three states: "unknown" until /api/me answers. A "Log in" link waits for "out" before it
 * shows, so a signed-in learner never sees it, not even for the moment before the probe answers.
 */
export function useAuthState(): "unknown" | "in" | "out" {
  const path = usePathname() ?? "";
  const [state, setState] = useState<"unknown" | "in" | "out">("unknown");
  useEffect(() => {
    let alive = true;
    void ask(path).then((v) => {
      if (alive) setState(v ? "in" : "out");
    });
    return () => {
      alive = false;
    };
  }, [path]);
  return state;
}

export function useSignedIn(): boolean {
  const path = usePathname() ?? "";
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let alive = true;
    void ask(path).then((v) => {
      if (alive) setSignedIn(v);
    });
    return () => {
      alive = false;
    };
  }, [path]);
  return signedIn;
}
