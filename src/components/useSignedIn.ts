"use client";

// RR-452 · whether the visitor is signed in, for the header. One request to /api/me per page load, shared by the desktop
// nav and the mobile menu. Until it answers (and on the server) the answer is "signed out", which matches the static
// HTML, so there is no hydration mismatch; the links swap once it answers (the accepted short flash).
import { useEffect, useState } from "react";

let probe: Promise<boolean> | null = null;

function ask(): Promise<boolean> {
  probe ??= fetch("/api/me", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { loggedIn: false }))
    .then((d: { loggedIn?: unknown }) => d.loggedIn === true)
    .catch(() => false);
  return probe;
}

export function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let alive = true;
    void ask().then((v) => {
      if (alive) setSignedIn(v);
    });
    return () => {
      alive = false;
    };
  }, []);
  return signedIn;
}
