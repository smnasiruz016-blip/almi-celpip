// Practice hub — the logged-in "Choose a Test" page. Lists every CELPIP task type
// from the registry grouped by skill, plus the full mock. Listening + Reading are
// free in the 3-day window; Writing + Speaking are AI-graded (one of each in the free 48 hours,
// RR-397); the mock needs a subscription.

import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { FreeTimeBanner } from "@/components/FreeTimeBanner";
import { CELPIP_TASKS } from "@/lib/celpip/registry";
import type { TaskDef } from "@/lib/celpip/registry";
import { SUBTEST_LABEL } from "@/lib/celpip/types";
import type { CelpipSubTest } from "@prisma/client";
import { BankCounts } from "@/components/celpip/BankCounts";
import { getBankCounts } from "@/lib/celpip/bank-counts-server";

const SUBTEST_ORDER: CelpipSubTest[] = ["LISTENING", "READING", "WRITING", "SPEAKING"];

function TaskCard({ def }: { def: TaskDef }) {
  const tag = def.scoringMode === "AI" ? "AI feedback" : "Auto-marked";
  const inner = (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-semibold text-almi-ink">{def.label}</h3>
        <span className="text-xs text-almi-text-muted">{def.live ? tag : "Coming soon"}</span>
      </div>
      <p className="mt-2 text-sm text-almi-text">{def.blurb}</p>
      <p className="mt-3 text-sm font-semibold">
        {def.live ? (
          <span className="text-almi-coral-text">Practise →</span>
        ) : (
          <span className="text-almi-text-muted">Coming soon</span>
        )}
      </p>
    </>
  );
  return def.live ? (
    <Link
      href={`/practice/${def.slug}`}
      className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-5 shadow-sm transition hover:border-almi-accent"
    >
      {inner}
    </Link>
  ) : (
    <div className="rounded-2xl border border-almi-bg-peach bg-almi-bg p-5 opacity-80">{inner}</div>
  );
}

export default async function PracticePage() {
  const user = await requireUser();
  const tasks = Object.values(CELPIP_TASKS);
  const counts = await getBankCounts();

  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">
          AlmiCELPIP · Canadian English Language Proficiency Index Program practice
        </p>
        <h1 className="mt-1 text-3xl font-semibold text-almi-ink">Choose a task</h1>
        <p className="mt-2 max-w-2xl text-sm text-almi-text">
          Listening and Reading are auto-marked, and free to practise for 3 days from your first set. Writing and Speaking are graded
          with honest AI feedback against the four CELPIP criteria. Each skill gets an estimated CELPIP
          level on the 0–12 scale with its Canadian Language Benchmark (CLB) beside it, plus a likely range.{" "}
          <Link href="/scores" className="underline hover:text-almi-ink">How we score</Link>.
        </p>
      </header>

      <FreeTimeBanner user={user} />

      {/* RR-475: counted from the database, cached for an hour; nothing when the database is unreachable */}
      <BankCounts counts={counts} />

      <p className="text-sm text-almi-text">
        <Link href="/study-plan" className="font-semibold text-almi-coral-text hover:underline">Make a study plan for your test date →</Link>
        {" · "}
        <Link href="/lessons" className="font-semibold text-almi-coral-text hover:underline">Strategy lessons for every task</Link>
      </p>

      {SUBTEST_ORDER.map((subTest) => {
        const group = tasks.filter((t) => t.subTest === subTest);
        if (group.length === 0) return null;
        return (
          <section key={subTest}>
            <h2 className="text-sm font-bold uppercase tracking-wider text-almi-text-muted">
              {SUBTEST_LABEL[subTest]}
            </h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group.map((def) => (
                <TaskCard key={def.taskType} def={def} />
              ))}
            </div>
          </section>
        );
      })}

      <Link
        href="/practice/full-test"
        className="block rounded-2xl border border-almi-teal/40 bg-almi-teal/5 p-6 shadow-sm transition hover:border-almi-teal"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-almi-ink">Full Listening test · Full Reading test</h2>
            <p className="mt-2 max-w-xl text-sm text-almi-text">
              The real length and format: 38 questions each, in the official parts, timed. Auto-marked, with a &quot;Why&quot; for every answer.
            </p>
          </div>
          <span className="text-sm font-semibold text-almi-teal-text">Choose a full test →</span>
        </div>
      </Link>

      <Link
        href="/practice/mock"
        className="block rounded-2xl border border-almi-coral/40 bg-almi-coral/10 p-6 shadow-sm transition hover:border-almi-coral"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span aria-hidden className="text-xl">🏁</span>
              <h2 className="text-lg font-semibold text-almi-ink">Timed mock</h2>
              <span className="rounded-full bg-almi-coral px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-almi-ink">
                Pro
              </span>
            </div>
            <p className="mt-2 max-w-xl text-sm text-almi-text">
              Your CELPIP version&apos;s skills in test order, then an honest per-skill CLB estimate for
              each. No fabricated overall.
            </p>
          </div>
          <span className="text-sm font-semibold text-almi-coral-text">Start timed mock →</span>
        </div>
      </Link>

      <p className="text-xs text-almi-text-muted">
        Every task here is written from scratch by AlmiCELPIP. We never copy or reproduce CELPIP&apos;s test
        material. Estimates are for practice, not official CELPIP results —
        confirm the CLB you need with IRCC.
      </p>
    </div>
  );
}
