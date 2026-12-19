// RR-475 · /scores: the CELPIP scale (0–12) with the official level → CLB mapping, the note about the old "M",
// and gap 13: how AlmiCELPIP turns practice into an estimate, in plain words, with no accuracy claim.
// Static (no database). Every fact about the real test comes from the frozen specs §0, §6 and §7.

import type { Metadata } from "next";
import Link from "next/link";
import { SeoShell, Breadcrumb, Disclaimer } from "@/components/celpip-seo/kit";
import {
  OFFICIAL_LEVEL_TO_CLB,
  ESTIMATE_BUCKETS,
  OLDER_M_NOTE,
  NO_RAW_TABLE_NOTE,
  NOT_ENOUGH_TO_ASSESS,
  formatRange,
  rangeMidpoint,
  snapToScale,
} from "@/lib/celpip/scale";

const SITE_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://almicelpip.almiworld.com";
const TITLE = "CELPIP levels 0–12, the CLB beside each, and how AlmiCELPIP scores";
const DESCRIPTION =
  "The CELPIP scale runs 0–12. See the official level-to-CLB mapping, why older materials say “M”, and exactly how AlmiCELPIP turns your practice into an estimate.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/scores` },
  openGraph: { title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/scores`, type: "article" },
};

const DIMENSIONS = [
  { name: "Content and coherence", what: "how many ideas you give, how good they are, how they are organised and supported" },
  { name: "Vocabulary", what: "word choice, range, and how precisely words and phrases are used" },
  { name: "Readability (Writing) / Listenability (Speaking)", what: "paragraphing, connectors, grammar and sentence variety; in Speaking also flow and pauses" },
  { name: "Task fulfillment", what: "relevance, completeness, tone, and length or word count" },
] as const;

const pct = (n: number) => `${Math.round(n * 100)}%`;

export default function ScoresPage() {
  return (
    <SeoShell>
      <Breadcrumb trail={[{ label: "Home", href: "/" }, { label: "Scores" }]} />
      <header className="mt-3">
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">Scores</p>
        <h1 className="mt-2 text-3xl font-semibold leading-tight text-almi-ink">{TITLE}</h1>
        <p className="mt-3 text-base text-almi-text">
          CELPIP gives each skill its own level on a 0–12 scale. There is no overall score. Below is the
          official mapping to the Canadian Language Benchmark (CLB), then exactly how AlmiCELPIP estimates
          your level from practice.
        </p>
      </header>

      <section className="mt-10" id="scale">
        <h2 className="text-xl font-semibold text-almi-ink">The official scale: CELPIP level and CLB</h2>
        <table className="mt-4 w-full border-collapse overflow-hidden rounded-xl text-sm">
          <thead>
            <tr className="bg-almi-bg-peach text-left text-almi-ink">
              <th className="px-3 py-2 font-semibold">CELPIP level</th>
              <th className="px-3 py-2 font-semibold">CLB</th>
            </tr>
          </thead>
          <tbody>
            {OFFICIAL_LEVEL_TO_CLB.map((r) => (
              <tr key={r.level} className="border-b border-almi-bg-peach bg-almi-paper">
                <td className="px-3 py-1.5 font-semibold text-almi-ink">{r.level}</td>
                <td className="px-3 py-1.5 text-almi-text">{r.clb ? `CLB ${r.clb}` : `None (${NOT_ENOUGH_TO_ASSESS})`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-sm text-almi-text">{OLDER_M_NOTE}</p>
        <p className="mt-2 text-sm text-almi-text">
          On the real test, Paragon says Writing and Speaking are each rated by at least three certified raters. Listening and Reading are
          scored by counting correct answers; a wrong answer costs nothing beyond the missed mark.
        </p>
      </section>

      <section className="mt-10" id="how-almicelpip-scores">
        <h2 className="text-xl font-semibold text-almi-ink">How AlmiCELPIP scores</h2>
        <p className="mt-3 text-sm text-almi-text">
          <strong className="text-almi-ink">Every level we show is an estimate.</strong> {NO_RAW_TABLE_NOTE}
        </p>

        <h3 className="mt-6 text-base font-semibold text-almi-ink">Listening and Reading</h3>
        <p className="mt-2 text-sm text-almi-text">
          We mark each answer right or wrong and work out the share you got right. That share goes through
          the table below, which gives a likely CLB range. The middle of the range is the estimated CELPIP
          level we show.
        </p>

        <h3 className="mt-6 text-base font-semibold text-almi-ink">Writing and Speaking</h3>
        <p className="mt-2 text-sm text-almi-text">
          An AI model rates your answer on the four dimensions CELPIP uses, each as strong, adequate or limited:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-almi-text">
          {DIMENSIONS.map((d) => (
            <li key={d.name}>
              <span className="font-semibold text-almi-ink">{d.name}</span>: {d.what}.
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-almi-text">
          The four ratings become one share (a very short Writing answer counts for less), which goes through
          the same table. For Speaking the AI reads an automatic transcript of your recording. It cannot hear
          you, so it never judges your accent, and it cannot judge pronunciation or intonation either.
        </p>

        <h3 className="mt-6 text-base font-semibold text-almi-ink">The table we use</h3>
        <table className="mt-3 w-full border-collapse text-sm">
          <thead>
            <tr className="bg-almi-bg-peach text-left text-almi-ink">
              <th className="px-3 py-2 font-semibold">Share of the marks</th>
              <th className="px-3 py-2 font-semibold">Likely range</th>
              <th className="px-3 py-2 font-semibold">Estimated CELPIP level shown</th>
            </tr>
          </thead>
          <tbody>
            {ESTIMATE_BUCKETS.map((b, i) => {
              const next = ESTIMATE_BUCKETS[i + 1];
              return (
                <tr key={b.min} className="border-b border-almi-bg-peach bg-almi-paper">
                  <td className="px-3 py-1.5 text-almi-text">
                    {next ? `${pct(b.min)} to under ${pct(next.min)}` : `${pct(b.min)} or more`}
                  </td>
                  <td className="px-3 py-1.5 text-almi-text">{formatRange(b.range)}</td>
                  <td className="px-3 py-1.5 font-semibold text-almi-ink">{snapToScale(rangeMidpoint(b.range))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-sm text-almi-text">
          The ranges overlap on purpose: one practice task is not the real, calibrated test.
        </p>

        <h3 className="mt-6 text-base font-semibold text-almi-ink">What we do not claim</h3>
        <p className="mt-2 text-sm text-almi-text">
          We have not measured how closely our estimates match real CELPIP results, so we publish no accuracy
          figure and promise no score. Use the estimate to see which skill needs work, then confirm the CLB you
          need with IRCC or your program.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold text-almi-ink">Next</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
          <li><Link href="/clb-goals" className="text-almi-coral-text hover:underline">CLB goals by immigration program</Link></li>
          <li><Link href="/lessons" className="text-almi-coral-text hover:underline">A one-screen strategy lesson for every task</Link></li>
          <li><Link href="/learn/celpip-how-celpip-is-marked" className="text-almi-coral-text hover:underline">How the real CELPIP is marked, in depth</Link></li>
        </ul>
      </section>

      <Disclaimer />
    </SeoShell>
  );
}
