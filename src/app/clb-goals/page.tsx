// RR-475 gap 14 · a static table of CLB goals by immigration program, from the frozen specs §8 only, with the
// date read and links to IRCC. Static (no database).

import type { Metadata } from "next";
import Link from "next/link";
import { SeoShell, Breadcrumb, Disclaimer } from "@/components/celpip-seo/kit";
import { CLB_GOALS, CLB_GOALS_DATE_READ, IRCC_LINKS, RESULTS_AGE_RULE } from "@/lib/celpip/clb-goals";

const SITE_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://almicelpip.almiworld.com";
const TITLE = "CLB goals by immigration program (CELPIP)";
const DESCRIPTION =
  "Which CELPIP test and which CLB each Canadian program asks for: Express Entry streams, ranking points and citizenship. Check IRCC before you book.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/clb-goals` },
  openGraph: { title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/clb-goals`, type: "article" },
};

export default function ClbGoalsPage() {
  return (
    <SeoShell>
      <Breadcrumb trail={[{ label: "Home", href: "/" }, { label: "CLB goals" }]} />
      <header className="mt-3">
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">CLB goals</p>
        <h1 className="mt-2 text-3xl font-semibold leading-tight text-almi-ink">{TITLE}</h1>
        <p className="mt-3 text-base text-almi-text">
          Each program reads every skill on its own: a strong skill does not make up for a weak one. CELPIP
          levels 3–12 equal CLB 3–12, so a CLB goal is the CELPIP level you need in each skill.
        </p>
      </header>

      <div className="mt-8 overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-almi-bg-peach text-left text-almi-ink">
              <th className="px-3 py-2 font-semibold">Program</th>
              <th className="px-3 py-2 font-semibold">Test</th>
              <th className="px-3 py-2 font-semibold">CLB goal</th>
            </tr>
          </thead>
          <tbody>
            {CLB_GOALS.map((g) => (
              <tr key={g.program} className="border-b border-almi-bg-peach bg-almi-paper align-top">
                <td className="px-3 py-2 font-semibold text-almi-ink">{g.program}</td>
                <td className="px-3 py-2 text-almi-text">{g.test}</td>
                <td className="px-3 py-2 text-almi-text">
                  {g.goal}
                  {g.note ? <span className="mt-1 block text-xs text-almi-text-muted">{g.note}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-almi-text">{RESULTS_AGE_RULE}</p>

      <section className="mt-8 rounded-2xl border border-almi-accent/40 bg-almi-accent/10 p-5">
        <h2 className="text-base font-semibold text-almi-ink">Check IRCC before you act</h2>
        <p className="mt-1 text-sm text-almi-text">
          Read from Paragon&apos;s and IRCC&apos;s pages on {CLB_GOALS_DATE_READ}. Rules change, and IRCC decides.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {IRCC_LINKS.map((l) => (
            <li key={l.url}>
              <a href={l.url} rel="noopener noreferrer" target="_blank" className="text-almi-coral-text hover:underline">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-8 text-sm text-almi-text">
        <Link href="/scores" className="text-almi-coral-text hover:underline">How the CELPIP 0–12 scale maps to CLB</Link>
        {" · "}
        <Link href="/study-plan" className="text-almi-coral-text hover:underline">Make a study plan for your CLB goal</Link>
      </p>

      <Disclaimer />
    </SeoShell>
  );
}
