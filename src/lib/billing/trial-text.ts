// RR-480c · a signed-in learner never sees "Try free for 48 hours" (owner, 20 Dec). The offer line itself stays the
// owner's own words (OFFER_LINE); for someone already signed in, the trial clause is taken out and the price remains:
//   "Try free for 48 hours, no card. Then $12/month. Cancel anytime."  →  "$12/month. Cancel anytime."
export const TRIAL_PHRASE = "Try free for 48 hours";

export function withoutTrial(text: string): string {
  return text
    .replace(/Try free for 48 hours, no card\.\s+Then\s+\$12\/month/g, "$12/month")
    .replace(/Try free for 48 hours, no card[.,]?\s*/g, "")
    .replace(/Try free for 48 hours[.,]?\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** What a page shows for this auth state: the trial words only once /api/me has said "signed out". */
export function trialTextFor(state: "unknown" | "in" | "out", text: string, whenSignedIn?: string): string {
  // RR-495: `whenSignedIn` replaces the whole text where taking the clause out is not enough ("Free for 48 hours, …" lines)
  return state === "out" ? text : whenSignedIn ?? withoutTrial(text);
}
