// Honest per-skill display. CELPIP reports each skill (Listening, Reading,
// Writing, Speaking) on its own level on the 0–12 scale, with NO composite/overall.
// RR-475: the CELPIP level and its CLB are shown side by side, by the official
// mapping only (scale.ts). The number is unchanged from before RR-475: the
// midpoint of the estimate range, now worded as an estimated CELPIP level.
// Paragon publishes no raw-score table, so we say plainly that it is our estimate.

import Link from "next/link";
import {
  formatRange,
  CLB_EXPRESS_ENTRY_MIN,
  clbForCelpipLevel,
  estimateLevelLabel,
  NOT_ENOUGH_TO_ASSESS,
} from "@/lib/celpip/scale";
import type { ClbEstimate as ClbEstimateValue } from "@/lib/celpip/scale";

export const ESTIMATE_DISCLAIMER =
  "Practice estimate only — an AlmiCELPIP estimate, not an official CELPIP result. Paragon publishes no raw-score table. Confirm the CLB you need with IRCC or your immigration program.";

export function ClbEstimate({
  label,
  estimate,
}: {
  label: string;
  estimate: ClbEstimateValue | null;
}) {
  if (!estimate) {
    return (
      <div className="rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-3">
        <p className="text-sm font-semibold text-almi-ink">{label}</p>
        <p className="mt-1 text-xs text-almi-text-muted">Not enough practice yet.</p>
      </div>
    );
  }
  const atBenchmark = estimate.hi >= CLB_EXPRESS_ENTRY_MIN;
  const clb = clbForCelpipLevel(estimate.clb);
  return (
    <div className="rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-almi-ink">{label}</p>
        <span className="flex items-baseline gap-2" aria-label={estimateLevelLabel(estimate.clb)}>
          <span className="rounded-full bg-almi-coral/10 px-2.5 py-0.5 text-sm font-bold text-almi-coral-text">
            CELPIP ~{estimate.clb}
          </span>
          <span className="rounded-full bg-almi-bg-peach px-2.5 py-0.5 text-sm font-bold text-almi-ink">
            {clb ?? NOT_ENOUGH_TO_ASSESS}
          </span>
        </span>
      </div>
      <p className="mt-1 text-sm text-almi-text">
        {estimateLevelLabel(estimate.clb)} · likely range {formatRange([estimate.lo, estimate.hi])}
      </p>
      <p className="mt-1 text-xs text-almi-text-muted">
        {atBenchmark
          ? `Within reach of CLB ${CLB_EXPRESS_ENTRY_MIN} — the common Express Entry / PNP minimum.`
          : `Below the common CLB ${CLB_EXPRESS_ENTRY_MIN} benchmark. Confirm the CLB you need with IRCC.`}{" "}
        <Link href="/scores" className="underline hover:text-almi-ink">
          An AlmiCELPIP estimate — how we score
        </Link>
      </p>
    </div>
  );
}
