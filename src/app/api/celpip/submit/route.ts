// Unified submit endpoint for every CELPIP task. The route does NOT branch on task
// type — it looks the handler up in the registry, runs it, turns the result into
// an honest per-skill CLB estimate, and persists. AI tasks (Writing Email/Survey,
// Speaking) pass through aiGate() (RR-397); objective tasks (Listening, Reading) are
// auto-marked practice. Speaking arrives as multipart audio, which is transcribed
// (Whisper) before scoring.

import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { hasPaidAccess, hasMachineMarkedAccess, isEmailVerified } from "@/lib/billing/plans";
import { aiGate, hasPracticeAccess, lockedCopy } from "@/lib/billing/free-access";
import { prisma } from "@/lib/prisma";
import { CELPIP_HANDLERS } from "@/lib/celpip/registry";
import { fractionToEstimate } from "@/lib/celpip/scale";
import { transcribeAudio } from "@/lib/ai/openai";
import { surveyChoiceMissing } from "@/lib/celpip/tasks/writing";
import { deliveryMetrics } from "@/lib/celpip/delivery";

/** RR-475 · a Whisper prompt written with fillers, so the transcript keeps the learner's "um" / "uh" (no extra cost) */
const WHISPER_FILLER_PROMPT = "Umm, let me think, like, hmm... Okay, so, uh, I mean, you know, here's what I, um, think.";

export const runtime = "nodejs";

export async function POST(req: Request): Promise<NextResponse> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Not authenticated" }, { status: 401 });
  }

  const contentType = req.headers.get("content-type") ?? "";
  let attemptId = "";
  let responseValue: unknown = {};
  let timeSpent = 0;
  let audio: { file: Blob; durationSeconds: number; longestPauseSec: number | null; spokeUntilSec: number | null } | null = null;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    attemptId = String(form.get("attemptId") ?? "");
    timeSpent = Number(form.get("timeSpentSeconds") ?? 0);
    const f = form.get("audio");
    // RR-475 · durationSec (the recording's length), longestPauseSec and spokeUntilSec come from the browser's silence detection
    const dur = Number(form.get("durationSec") ?? form.get("durationSeconds") ?? 0);
    const optNum = (k: string) => { const v = form.get(k); const n = v === null ? NaN : Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
    if (f instanceof Blob) {
      audio = { file: f, durationSeconds: Number.isFinite(dur) ? dur : 0, longestPauseSec: optNum("longestPauseSec"), spokeUntilSec: optNum("spokeUntilSec") };
    }
  } else {
    let body: { attemptId?: unknown; response?: unknown; timeSpentSeconds?: unknown };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
    }
    attemptId = typeof body.attemptId === "string" ? body.attemptId : "";
    responseValue = body.response ?? {};
    timeSpent = typeof body.timeSpentSeconds === "number" ? body.timeSpentSeconds : 0;
  }

  if (!attemptId) {
    return NextResponse.json({ ok: false, error: "Missing attemptId" }, { status: 400 });
  }

  const attempt = await prisma.celpipAttempt.findFirst({
    where: { id: attemptId, userId: user.id },
    include: { item: true, session: { select: { mode: true, status: true, currentStep: true } } },
  });
  if (!attempt) {
    return NextResponse.json({ ok: false, error: "Attempt not found" }, { status: 404 });
  }
  if (attempt.status === "SCORED") {
    return NextResponse.json({ ok: true, alreadyScored: true });
  }
  // RR-475 · page locking, as on the real test: in a session (full test, mock, practice set) only the part in progress can be
  // submitted. A part the test has moved past, or any part of a finished test, is locked and cannot be reopened or changed.
  if (attempt.session && (attempt.session.status === "COMPLETED" || attempt.sessionStep !== attempt.session.currentStep)) {
    return NextResponse.json({ ok: false, locked: true, error: "This part is locked: the test has moved on, so it cannot be changed." }, { status: 409 });
  }
  // RR-475 · Writing Task 2: the Option A / Option B choice is required before submit (checked before any AI call or free use)
  if (surveyChoiceMissing(attempt.taskType, responseValue)) {
    return NextResponse.json({ ok: false, error: "Choose Option A or Option B before you submit." }, { status: 400 });
  }

  const handler = CELPIP_HANDLERS[attempt.taskType];
  if (!handler) {
    return NextResponse.json(
      { ok: false, error: "This task is not available yet" },
      { status: 400 },
    );
  }

  // RR-397: who may have this attempt scored. hasPaidAccess() is asked first and is unchanged.
  //   - the full mock (a MOCK session): paid only, as before;
  //   - Listening and Reading (auto-marked, no AI): paid, the 3-day no-card window (unchanged), or the free 48 hours;
  //   - Writing and Speaking (AI): paid, or ONE AI-scored attempt of each in the free 48 hours, within today's free-AI budget.
  // RR-399 A3: the free door reserves the free use; if transcription or scoring then fails, the learner received nothing and
  // releaseFreeUse() gives it back (paid users, the full mock and auto-marked practice have nothing to give back).
  let releaseFreeUse: () => Promise<void> = async () => {};
  if (attempt.session?.mode === "MOCK") {
    // RR-397: the full mock stays behind hasPaidAccess(), never part of the free 48 hours.
    if (!hasPaidAccess(user)) {
      return NextResponse.json(
        { ok: false, error: "The full mock is part of a subscription. Unlock for $15/month.", upgradeUrl: "/pricing" },
        { status: 402 },
      );
    }
  } else {
    if (!hasPaidAccess(user) && !isEmailVerified(user)) {
      return NextResponse.json(
        { ok: false, error: "Please verify your email before practising." },
        { status: 403 },
      );
    }
    if (attempt.subTest === "WRITING" || attempt.subTest === "SPEAKING") {
      const subTest = attempt.subTest;
      const gate = await aiGate(user, subTest, () =>
        prisma.celpipAttempt.count({ where: { userId: user.id, subTest, status: "SCORED" } }),
      );
      if (!gate.ok) return NextResponse.json(gate.body, { status: gate.status });
      releaseFreeUse = gate.release;
    } else if (!hasMachineMarkedAccess(user) && !hasPracticeAccess(user)) {
      const c = lockedCopy(user);
      return NextResponse.json({ ok: false, error: `${c.title}. ${c.line}`, upgradeUrl: "/pricing" }, { status: 402 });
    }
  }

  // Speaking: transcribe the uploaded audio before scoring.
  if (audio) {
    try {
      const transcript = await transcribeAudio({
        file: audio.file,
        filename: "speech.webm",
        durationSeconds: audio.durationSeconds,
        userId: user.id,
        prompt: WHISPER_FILLER_PROMPT,
      });
      // RR-475 · delivery metrics (wpm, longest pause, fillers, % of the speaking time used), computed here from the transcript and
      // the browser's numbers, stored with the transcript and shown in the result
      const speakSeconds = Number((attempt.item.payload as { speakSeconds?: unknown } | null)?.speakSeconds) || 0;
      const delivery = deliveryMetrics({ transcript, speakSeconds, durationSec: audio.durationSeconds, longestPauseSec: audio.longestPauseSec, spokeUntilSec: audio.spokeUntilSec });
      responseValue = { transcript, delivery };
    } catch (err) {
      console.error("[celpip.submit] transcription failed:", err);
      await releaseFreeUse();
      return NextResponse.json(
        { ok: false, error: "Could not transcribe your recording. Try again." },
        { status: 500 },
      );
    }
  }

  let run;
  try {
    run = await handler.run({
      payload: attempt.item.payload,
      response: responseValue,
      userId: user.id,
    });
  } catch (err) {
    console.error("[celpip.submit] scoring failed:", err);
    await releaseFreeUse();
    return NextResponse.json(
      { ok: false, error: "Could not score this attempt. Try again in a moment." },
      { status: 500 },
    );
  }

  // CELPIP reports each skill independently on the CLB scale (1–12), no composite.
  const clbEstimate = fractionToEstimate(run.fraction);
  const timeSpentSeconds =
    Number.isFinite(timeSpent) && timeSpent >= 0 ? Math.round(timeSpent) : 0;

  await prisma.celpipAttempt.update({
    where: { id: attempt.id },
    data: {
      status: "SCORED",
      response: (responseValue ?? {}) as Prisma.InputJsonValue,
      pointsEarned: run.pointsEarned,
      pointsMax: run.pointsMax,
      clbEstimate: clbEstimate as unknown as Prisma.InputJsonValue,
      feedback: (run.feedback ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      aiModel: run.telemetry?.aiModel ?? null,
      costCents: run.telemetry?.costCents ?? null,
      latencyMs: run.telemetry?.latencyMs ?? null,
      submittedAt: new Date(),
      timeSpentSeconds,
    },
  });

  return NextResponse.json({ ok: true, clbEstimate });
}
