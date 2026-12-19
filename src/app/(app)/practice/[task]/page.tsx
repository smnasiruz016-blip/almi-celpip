// Task start page: opens a practice session for the task and routes into it.
// Objective tasks (Listening/Reading) run a short practice set inside the 3-day
// no-card window; AI tasks (Writing/Speaking) run a single item, for paid users and
// inside the free 48 hours (one AI-scored attempt of each, RR-397), because each calls a
// paid model. CELPIP has no profession axis, so no per-profession
// routing is needed.

import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { openPractice, wouldRefusePractice } from "@/lib/billing/free-window";
import { startSession } from "@/lib/celpip/session";
import { taskBySlug } from "@/lib/celpip/registry";
import { SUBTEST_LABEL } from "@/lib/celpip/types";
import { FreeTimeBanner } from "@/components/FreeTimeBanner";
import { isTasteActive } from "@/lib/billing/taste";
import { lessonFor } from "@/lib/celpip/lessons";
import { LessonCard } from "@/components/celpip/LessonCard";
import { prisma } from "@/lib/prisma";
import { taskSecondsLeft } from "@/lib/celpip/task-clock";

async function beginAction(formData: FormData) {
  "use server";
  const slug = String(formData.get("slug") ?? "");
  const def = taskBySlug(slug);
  if (!def || !def.live) redirect("/practice");
  const user = await requireUser();
  // ACCESS DECISION — resolved against #9 (billing: single plan, no free tier).
  //
  // #9 replaced `scoringMode === "AI" && !hasPaidAccess(user)` with a bare
  // `!hasPaidAccess(user)`, removing the tier that made Listening and Reading free
  // FOREVER. openPractice() keeps that removal: nothing is unconditionally free any
  // more. What it adds on top is the 3-day no-card window the network settled on
  // 23 Aug, which AlmiPrep already ships alongside its single $12 plan — "no Free
  // tier" is about PLANS, and the window is a time-boxed mechanism, not a plan.
  //
  // If that reading is wrong and #9 meant to exclude the window at the gate too,
  // the switch is ONE constant: empty FREE_WINDOW_SUBTESTS in plans.ts makes
  // openPractice() reduce exactly to hasPaidAccess(). No other code changes.
  //
  // Do not put a hasPaidAccess() check in front of this call: refusing before the
  // clock is set is the 2026-08-18 AlmiPrep deadlock, where the clock was never set.
  const decision = await openPractice(user, def.subTest);
  if (!decision.allowed) redirect("/pricing");
  const id = await startSession({
    userId: user.id,
    mode: "PRACTICE_SET",
    taskType: def.taskType,
  });
  if (!id) redirect(`/practice/${def.slug}?empty=1`);
  redirect(`/practice/session/${id}`);
}

export default async function TaskStartPage({
  params,
  searchParams,
}: {
  params: Promise<{ task: string }>;
  searchParams: Promise<{ empty?: string }>;
}) {
  const user = await requireUser();
  const { task } = await params;
  const { empty } = await searchParams;
  const def = taskBySlug(task);
  if (!def || !def.live) notFound();

  const isObjective = def.scoringMode === "DETERMINISTIC";
  // Same decision as beginAction, WITHOUT the clock write. Two predicates that
  // disagree about who is refused is how a page shows "start" on a button that then
  // redirects to /pricing. #9's `!hasPaidAccess(user)` is the non-window case of this.
  const needsPaid = wouldRefusePractice(user, def.subTest);
  // RR-475 · a timed Writing or Speaking task left unfinished is offered first: "Resume" or begin a new one
  const open = isObjective || needsPaid
    ? null
    : await prisma.celpipAttempt.findFirst({
        where: { userId: user.id, taskType: def.taskType, status: "IN_PROGRESS", session: { mode: "PRACTICE_SET", status: "IN_PROGRESS" } },
        orderBy: { startedAt: "desc" },
        select: { sessionId: true, startedAt: true },
      });
  const openLeft = open ? taskSecondsLeft(def.taskType, open.startedAt, Date.now()) : null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">
        AlmiCELPIP · {SUBTEST_LABEL[def.subTest]}
      </p>
      <h1 className="text-3xl font-semibold text-almi-ink">{def.label}</h1>
      <p className="text-base text-almi-text">{def.blurb}</p>

      <div className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-5 text-sm text-almi-text">
        <p>
          <span className="font-semibold text-almi-ink">Scoring:</span>{" "}
          {isObjective ? "auto-marked instantly" : "honest AI trait feedback"}, turned into a practice
          CLB estimate for {SUBTEST_LABEL[def.subTest]}. Confirm the CLB you need with IRCC.
        </p>
      </div>

      {empty && (
        <p className="rounded-xl border border-almi-coral/40 bg-almi-coral/5 px-4 py-3 text-sm text-almi-coral-text">
          No practice items are seeded for this task yet.
        </p>
      )}

      {/* RR-397: the free-48-hours banner (hours left, or "Your free 48 hours are over" + "Unlock for $12/month"; nothing for
          paid users). On Listening and Reading it is shown only when it matters, so the 3-day window is never contradicted. */}
      {(needsPaid || !isObjective || isTasteActive(user)) && (
        <FreeTimeBanner
          user={user}
          ai={def.subTest === "WRITING" ? "WRITING" : def.subTest === "SPEAKING" ? "SPEAKING" : undefined}
        />
      )}

      {open?.sessionId && (
        <div className="rounded-xl border border-almi-teal/30 bg-almi-teal/5 px-4 py-4" data-resume="">
          <p className="text-sm font-semibold text-almi-ink">
            You have this task in progress
            {openLeft === null ? "." : openLeft > 0 ? ` — ${Math.ceil(openLeft / 60)} min left on its clock.` : " — its time has run out."}
          </p>
          <a href={`/practice/session/${open.sessionId}`} className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-full bg-almi-teal px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90">
            Resume →
          </a>
        </div>
      )}

      {needsPaid ? null : (
        <form action={beginAction}>
          <input type="hidden" name="slug" value={def.slug} />
          <button
            type="submit"
            className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-almi-coral px-7 py-3 text-base font-semibold text-almi-ink hover:bg-almi-coral-deep"
          >
            {open?.sessionId ? "Start new →" : "Begin practice →"}
          </button>
        </form>
      )}

      {/* RR-475 gap 10: the one-screen strategy lesson for this task, folded so the start button stays on top */}
      <details className="rounded-2xl border border-almi-bg-peach bg-almi-bg p-4">
        <summary className="cursor-pointer text-sm font-semibold text-almi-ink">Strategy in one screen: structure, timing, mistakes</summary>
        <div className="mt-3">
          <LessonCard lesson={lessonFor(def.taskType)} headingLevel="h3" />
        </div>
      </details>

      <p className="text-xs text-almi-text-muted">
        Original to AlmiCELPIP — never copied from CELPIP. Results are a practice estimate, not an official
        Canadian English Language Proficiency Index Program result.
      </p>
    </div>
  );
}
