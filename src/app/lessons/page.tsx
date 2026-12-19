// RR-475 gap 10 · /lessons: a one-screen strategy lesson for every CELPIP task (Listening Parts 1–6, Reading
// Parts 1–4, Writing Tasks 1–2, Speaking Tasks 1–8). Static. Each lesson links to its longer /learn guide.

import type { Metadata } from "next";
import Link from "next/link";
import { SeoShell, Breadcrumb, Disclaimer } from "@/components/celpip-seo/kit";
import { LessonCard } from "@/components/celpip/LessonCard";
import { LESSONS, lessonAnchor } from "@/lib/celpip/lessons";
import { CELPIP_TASKS } from "@/lib/celpip/registry";
import { SUBTEST_LABEL } from "@/lib/celpip/types";
import type { CelpipSubTest } from "@prisma/client";

const SITE_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://almicelpip.almiworld.com";
const TITLE = "CELPIP strategy lessons: every task on one screen";
const DESCRIPTION =
  "A one-screen lesson for each CELPIP task: the format, a structure that works, a timing plan and the mistakes that cost marks.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/lessons` },
  openGraph: { title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/lessons`, type: "article" },
};

const ORDER: CelpipSubTest[] = ["LISTENING", "READING", "WRITING", "SPEAKING"];

export default function LessonsPage() {
  return (
    <SeoShell>
      <Breadcrumb trail={[{ label: "Home", href: "/" }, { label: "Learn", href: "/learn" }, { label: "Lessons" }]} />
      <header className="mt-3">
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">Lessons</p>
        <h1 className="mt-2 text-3xl font-semibold leading-tight text-almi-ink">{TITLE}</h1>
        <p className="mt-3 text-base text-almi-text">{DESCRIPTION} Written by AlmiCELPIP, never copied from CELPIP.</p>
      </header>

      <nav aria-label="Lessons" className="mt-6 flex flex-wrap gap-2 text-xs">
        {LESSONS.map((l) => (
          <a key={l.taskType} href={`#${lessonAnchor(l.taskType)}`} className="rounded-full border border-almi-bg-peach bg-almi-paper px-3 py-1 text-almi-ink hover:border-almi-coral">
            {l.part}
          </a>
        ))}
      </nav>

      {ORDER.map((st) => (
        <section key={st} className="mt-10">
          <h2 className="text-xl font-semibold text-almi-ink">{SUBTEST_LABEL[st]}</h2>
          <div className="mt-4 space-y-4">
            {LESSONS.filter((l) => CELPIP_TASKS[l.taskType].subTest === st).map((l) => (
              <LessonCard key={l.taskType} lesson={l} headingLevel="h3" />
            ))}
          </div>
        </section>
      ))}

      <p className="mt-10 text-sm text-almi-text">
        <Link href="/scores" className="text-almi-coral-text hover:underline">How AlmiCELPIP scores</Link>
        {" · "}
        <Link href="/clb-goals" className="text-almi-coral-text hover:underline">CLB goals by program</Link>
      </p>
      <Disclaimer />
    </SeoShell>
  );
}
