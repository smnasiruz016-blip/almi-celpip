// Session driver: walks the user through a practice set or the full mock.
// IN_PROGRESS step → composer; SCORED step → per-step result + advance; all
// steps done → the aggregate result. Advancing is an explicit server action.
// RR-418 · a full Listening or Reading test runs the same way, part by part in its stored order, with its official-window countdown;
// when the time is up the test ends (finishFullTest).

import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getSessionView, advanceSession, fullTestPlanOf, fullTestSecondsLeft, finishFullTest, mockSectionSecondsLeft, expireMockSection, startFullTest, startSession } from "@/lib/celpip/session";
import { openPractice } from "@/lib/billing/free-window";
import { hasPaidAccess } from "@/lib/billing/plans";
import { taskSecondsLeft } from "@/lib/celpip/task-clock";
import { SUBTEST_LABEL } from "@/lib/celpip/types";
import { CELPIP_TASKS } from "@/lib/celpip/registry";
import { CelpipComposer } from "@/components/celpip/composer-map";
import { CelpipResult } from "@/components/celpip/CelpipResult";
import { CelpipSessionResult } from "@/components/celpip/CelpipSessionResult";
import { MockProgress } from "@/components/celpip/MockProgress";
import { FullTestTimer } from "@/components/celpip/FullTestTimer";
import { buildComposerProps } from "@/lib/celpip/client-payload";
import type { CelpipTaskType } from "@prisma/client";

export default async function SessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const user = await requireUser();
  const { sessionId } = await params;
  const session = await getSessionView(sessionId, user.id);
  if (!session) notFound();

  const full = fullTestPlanOf(session.plan);
  // RR-475 · a clock that ran out while the learner was away (the page closed or reloaded) is not ended silently any more: the page
  // asks first — "See your results" (the RR-418 / RR-452 server ending, unchanged) or "Start again" (a new test or mock).
  const fullExpired = Boolean(full && session.status !== "COMPLETED" && fullTestSecondsLeft(session) === 0);
  // RR-452: the mock's section clock ran out (e.g. the page was closed): that section is ended on the server once the learner chooses
  let mockExpired = false;
  if (mockSectionSecondsLeft(session) === 0) {
    mockExpired = true;
  }

  async function seeResultsAfterAway() {
    "use server";
    const user = await requireUser();
    if (fullTestPlanOf((await getSessionView(sessionId, user.id))?.plan)) await finishFullTest(sessionId, user.id);
    else await expireMockSection(sessionId, user.id);
    redirect(`/practice/session/${sessionId}`);
  }
  async function startAgain() {
    "use server";
    const u = await requireUser();
    const s = await getSessionView(sessionId, u.id);
    const f = s ? fullTestPlanOf(s.plan) : null;
    if (f) {
      const decision = await openPractice(u, f.skill === "L" ? "LISTENING" : "READING");
      if (!decision.allowed) redirect("/pricing");
      const id = await startFullTest(u.id, f.test);
      redirect(id ? `/practice/session/${id}` : "/practice/full-test?unavailable=1");
    }
    if (!hasPaidAccess(u)) redirect("/pricing");
    if (!u.targetVersion) redirect("/account?needversion=1");
    const id = await startSession({ userId: u.id, mode: "MOCK", version: u.targetVersion });
    redirect(id ? `/practice/session/${id}` : "/practice?mockempty=1");
  }

  if (fullExpired || mockExpired) {
    return (
      <div className="mx-auto max-w-2xl space-y-6" data-away="">
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{full ? full.title : "Timed mock"}</p>
        <h1 className="text-2xl font-semibold text-almi-ink">Time ran out while you were away.</h1>
        <p className="text-sm text-almi-text">
          On the real test the clock does not stop, and it kept running here. Nothing was submitted for you.{" "}
          {full
            ? "See your results to have the parts you finished marked (parts not reached count as unanswered), or start the test again."
            : "See your results to have this section marked as it stands (parts not reached count as unanswered) and go on to the next skill, or start a new mock."}
        </p>
        <div className="flex flex-wrap gap-3">
          <form action={seeResultsAfterAway}>
            <button type="submit" className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-almi-coral px-7 py-3 text-base font-semibold text-almi-ink hover:bg-almi-coral-deep">
              See your results
            </button>
          </form>
          <form action={startAgain}>
            <button type="submit" className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-almi-ink/15 bg-almi-paper px-7 py-3 text-base font-semibold text-almi-ink hover:border-almi-coral">
              Start again
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (session.status === "COMPLETED") {
    return <CelpipSessionResult session={session} attempts={session.attempts} />;
  }

  const current = session.attempts.find((a) => a.sessionStep === session!.currentStep);
  if (!current) notFound();

  const def = CELPIP_TASKS[current.taskType];
  const stepLabel = full ? `Part ${session.currentStep + 1} of ${session.targetCount}` : `Step ${session.currentStep + 1} of ${session.targetCount}`;
  const isLast = session.currentStep + 1 >= session.targetCount;
  const mockPlanSteps =
    session.mode === "MOCK" ? ((session.plan as CelpipTaskType[] | null) ?? []) : [];

  async function finish() {
    "use server";
    const u = await requireUser();
    await finishFullTest(sessionId, u.id);
    redirect(`/practice/session/${sessionId}`);
  }
  async function endSection() {
    "use server";
    const u = await requireUser();
    await expireMockSection(sessionId, u.id);
    redirect(`/practice/session/${sessionId}`);
  }
  const mockLeft = mockSectionSecondsLeft(session);
  const timer = full ? (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-2">
      <p className="text-sm font-semibold text-almi-ink">{full.title}</p>
      <FullTestTimer secondsLeft={fullTestSecondsLeft(session) ?? 0} finish={finish} restart={startAgain} />
    </div>
  ) : mockLeft !== null ? (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-2">
      <p className="text-sm font-semibold text-almi-ink">{SUBTEST_LABEL[current.subTest]} section</p>
      <FullTestTimer key={current.subTest} secondsLeft={mockLeft} finish={endSection} restart={startAgain} />
    </div>
  ) : null;

  if (current.status === "SCORED") {
    async function advance() {
      "use server";
      const u = await requireUser();
      await advanceSession(sessionId, u.id);
      redirect(`/practice/session/${sessionId}`);
    }
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        {timer}
        {mockPlanSteps.length > 0 && (
          <MockProgress plan={mockPlanSteps} currentStep={session.currentStep} />
        )}
        <p className="text-xs font-bold uppercase tracking-wider text-almi-text-muted">{stepLabel}</p>
        <CelpipResult def={def} item={current.item} attempt={current} variant="step" />
        <form action={advance}>
          <button
            type="submit"
            className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-almi-coral px-7 py-3 text-base font-semibold text-almi-ink hover:bg-almi-coral-deep"
          >
            {isLast ? "See results →" : full ? "Next part →" : "Next step →"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {timer}
      {mockPlanSteps.length > 0 && (
        <MockProgress plan={mockPlanSteps} currentStep={session.currentStep} />
      )}
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">
          {def.label} · {stepLabel}
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-almi-ink">{current.item.title}</h1>
      </header>
      <CelpipComposer
        {...buildComposerProps({
          attemptId: current.id,
          taskType: current.taskType,
          prompt: current.item.prompt,
          payload: current.item.payload,
          audioUrl: current.item.audioUrl,
        })}
        secondsLeft={taskSecondsLeft(current.taskType, current.startedAt, Date.now())}
        restartHref={full ? "/practice/full-test" : session.mode === "MOCK" ? "/practice/mock" : `/practice/${def.slug}`}
      />
    </div>
  );
}
