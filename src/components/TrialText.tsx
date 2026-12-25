"use client";

// RR-480c · text that carries the 48-hour offer. Public pages are static, so this asks /api/me (the same per-path probe
// as the header) and shows the trial words only once the answer is "signed out". Signed in, or before the answer,
// the same text is shown without the trial clause ("$15/month. Cancel anytime."), so a signed-in learner never sees it.
import { useAuthState } from "./useSignedIn";
import { trialTextFor } from "@/lib/billing/trial-text";

export function TrialText({ children, signedIn }: { children: string; signedIn?: string }) {
  const state = useAuthState();
  return <>{trialTextFor(state, children, signedIn)}</>;
}
