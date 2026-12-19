// RR-475 · the sign-in probe, per PATH (pure, no React, so scripts/rr475 can test it).
//
// Before RR-475 one /api/me answer was kept for the whole page load. Signing in is a server action whose redirect
// is a client-side navigation: the module stays loaded, so the "signed out" answer cached on /login kept "Log in" in
// the header on every page after sign-in until a full reload. Now a new path asks again, and components on one path
// still share one request. Same fix as AlmiPrep RR-473.

export type SignedInFetcher = () => Promise<boolean>;

export function createPathProbe(fetcher: SignedInFetcher): (path: string) => Promise<boolean> {
  let probe: Promise<boolean> | null = null;
  let probedPath: string | null = null;
  return (path: string) => {
    if (probedPath !== path) {
      probe = null;
      probedPath = path;
    }
    probe ??= fetcher();
    return probe;
  };
}

export const fetchSignedIn: SignedInFetcher = () =>
  fetch("/api/me", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { loggedIn: false }))
    .then((d: { loggedIn?: unknown }) => d.loggedIn === true)
    .catch(() => false);
