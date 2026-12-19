// Honest single-attempt / step result. Shows the per-skill practice CLB estimate
// (range + most-likely CLB), the points earned, and any AI trait feedback. CELPIP
// has no composite/overall, so a single attempt simply shows its own skill
// estimate. Rich per-task review UIs land with each skill's phase.

import Link from "next/link";
import type { CelpipAttempt, CelpipItem } from "@prisma/client";
import type { TaskDef } from "@/lib/celpip/registry";
import { SUBTEST_LABEL } from "@/lib/celpip/types";
import type { ClbEstimate as ClbEstimateValue } from "@/lib/celpip/scale";
import { ClbEstimate, ESTIMATE_DISCLAIMER } from "@/components/celpip/ClbEstimate";
import { buildObjectiveReview } from "@/lib/celpip/review";
import { ModelAnswers } from "@/components/celpip/ModelAnswers";
import { WhyBox } from "@/components/celpip/WhyBox";
import { transcriptOf } from "@/lib/celpip/transcript";
import type { DeliveryMetrics } from "@/lib/celpip/delivery";

function ObjectiveReview({ def, item, attempt }: { def: TaskDef; item: CelpipItem; attempt: CelpipAttempt }) {
  const review = buildObjectiveReview(def.taskType, item.payload, attempt.response);
  if (!review || review.total === 0) return null;
  return (
    <section className="rounded-2xl border border-almi-bg-peach bg-almi-bg p-5">
      <h2 className="text-sm font-bold uppercase tracking-wider text-almi-text-muted">
        Answer review · {review.correct}/{review.total} correct
      </h2>
      <ul className="mt-3 space-y-3">
        {review.rows.map((r, i) => (
          <li key={i} className="rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-3">
            <div className="flex items-start gap-2">
              <span aria-hidden className={r.ok ? "text-almi-teal" : "text-almi-coral-deep"}>
                {r.ok ? "✓" : "✗"}
              </span>
              <p className="text-sm font-medium text-almi-ink">{r.label}</p>
            </div>
            <p className="mt-1 pl-6 text-sm text-almi-text">
              Your answer: <span className={r.ok ? "text-almi-teal-text" : "text-almi-coral-text"}>{r.your}</span>
            </p>
            {/* RR-475 · the correct option on EVERY question, not only the ones missed, with its one-line reason */}
            <p className="pl-6 text-sm text-almi-text" data-correct="">
              Correct answer: <span className="font-medium text-almi-ink">{r.correct}</span>
            </p>
            <WhyBox text={r.why} />
          </li>
        ))}
      </ul>
    </section>
  );
}

// RR-475 · the Listening transcript, shown only here, after submit (this component renders only a SCORED attempt, on the server).
// Built from the stored audioScript with each speaker's name on their lines; Part 1 of a full test is shown section by section.
function ListeningTranscript({ item }: { item: CelpipItem }) {
  if (!item.taskType.startsWith("LISTENING")) return null;
  const sections = transcriptOf(item.payload);
  if (sections.length === 0) return null;
  return (
    <section className="rounded-2xl border border-almi-bg-peach bg-almi-bg p-5" data-transcript="">
      <h2 className="text-sm font-bold uppercase tracking-wider text-almi-text-muted">Transcript</h2>
      <p className="mt-1 text-xs text-almi-text-muted">What was said in the recording, now that you have answered.</p>
      <div className="mt-3 space-y-4">
        {sections.map((s, i) => (
          <div key={i}>
            {s.label && <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{s.label}</p>}
            <div className="mt-1 space-y-1.5">
              {s.lines.map((l, j) => (
                <p key={j} className="text-sm leading-6 text-almi-text">
                  {l.speaker && <span className="font-semibold text-almi-ink">{l.speaker}: </span>}
                  {l.text}
                </p>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// RR-475 · Speaking: the learner's own words (the transcript the app made) and the delivery metrics computed from it on the server.
function SpeakingDelivery({ attempt }: { attempt: CelpipAttempt }) {
  if (attempt.subTest !== "SPEAKING") return null;
  const r = (attempt.response ?? {}) as { transcript?: unknown; delivery?: Partial<DeliveryMetrics> };
  const transcript = typeof r.transcript === "string" ? r.transcript.trim() : "";
  const d = r.delivery;
  if (!transcript && !d) return null;
  const fillerWords = d?.fillersByWord ? Object.entries(d.fillersByWord).map(([w, n]) => `${w} ×${n}`).join(", ") : "";
  const cells: [string, string][] = d
    ? [
        ["Words per minute", d.wpm == null ? "—" : String(d.wpm)],
        ["Longest pause", d.longestPauseSec == null ? "—" : `${d.longestPauseSec} s`],
        ["Filler words", String(d.fillers ?? 0)],
        ["Speaking time used", d.timeUsedPct == null ? "—" : `${d.timeUsedPct}% of ${d.speakSeconds ?? "?"} s`],
      ]
    : [];
  return (
    <section className="rounded-2xl border border-almi-bg-peach bg-almi-bg p-5" data-delivery="">
      <h2 className="text-sm font-bold uppercase tracking-wider text-almi-text-muted">Your delivery</h2>
      {cells.length > 0 && (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {cells.map(([k, v]) => (
              <div key={k} className="rounded-lg border border-almi-bg-peach bg-almi-paper px-3 py-2">
                <dt className="text-xs text-almi-text-muted">{k}</dt>
                <dd className="text-lg font-semibold text-almi-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {fillerWords && <p className="mt-2 text-xs text-almi-text-muted">Fillers heard: {fillerWords}.</p>}
          <p className="mt-2 text-xs text-almi-text-muted">
            Approximate. Pauses come from the loudness of your recording (a noisy room can hide them); speech recognition often drops
            fillers such as &quot;um&quot;, so the filler count is a minimum; &quot;like&quot; counts only when set off by commas.
          </p>
        </>
      )}
      {transcript && (
        <div className="mt-3">
          <p className="text-xs font-bold uppercase tracking-wider text-almi-text-muted">Your words (automatic transcript)</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-almi-text">{transcript}</p>
        </div>
      )}
    </section>
  );
}

// RR-475 · the learner's own answer rewritten about one level higher, from the same AI call that scored it
function RevisedAnswer({ feedback }: { feedback: AnyFeedback }) {
  const revised = typeof feedback?.revised === "string" ? feedback.revised.trim() : "";
  if (!revised) return null;
  return (
    <section className="rounded-2xl border border-almi-teal/30 bg-almi-teal/5 p-5" data-revised="">
      <h2 className="text-sm font-bold uppercase tracking-wider text-almi-teal-text">Your answer, revised to about one level higher (AI estimate)</h2>
      <p className="mt-1 text-xs text-almi-text-muted">Your ideas, kept; the language lifted. Compare it with what you wrote or said.</p>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-almi-text">{revised}</p>
    </section>
  );
}

/** RR-475 · every AI Writing/Speaking score is labelled as an estimate */
export const AI_ESTIMATE_LABEL = "Estimated by AI · not an official CELPIP score";

type AnyFeedback =
  | ({
      strengths?: string[];
      improvements?: string[];
      overallComment?: string;
    } & Record<string, unknown>)
  | null;

// The four CELPIP scoring criteria — Writing and Speaking share Content/Coherence,
// Vocabulary and Task Fulfillment; the fourth differs (Readability vs Listenability).
const TRAIT_LABEL: Record<string, string> = {
  contentCoherence: "Content & coherence",
  vocabulary: "Vocabulary",
  readability: "Readability",
  listenability: "Listenability",
  taskFulfillment: "Task fulfillment",
};
const TRAIT_LEVELS = new Set(["strong", "adequate", "limited"]);
const TRAIT_TONE: Record<string, string> = {
  strong: "bg-almi-teal/15 text-almi-teal-text",
  adequate: "bg-almi-accent/15 text-almi-accent-deep",
  limited: "bg-almi-coral/15 text-almi-coral-text",
};

function TraitGrid({ feedback }: { feedback: AnyFeedback }) {
  if (!feedback) return null;
  const traits = Object.entries(feedback).filter(
    ([, v]) => typeof v === "string" && TRAIT_LEVELS.has(v as string),
  ) as [string, string][];
  if (traits.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {traits.map(([k, v]) => (
        <div key={k} className="flex items-center justify-between gap-2 rounded-lg border border-almi-bg-peach bg-almi-paper px-3 py-2">
          <span className="text-sm text-almi-text">{TRAIT_LABEL[k] ?? k}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${TRAIT_TONE[v] ?? ""}`}>{v}</span>
        </div>
      ))}
    </div>
  );
}

function FeedbackBlock({ feedback }: { feedback: AnyFeedback }) {
  if (!feedback) return null;
  return (
    <div className="space-y-4">
      <TraitGrid feedback={feedback} />
      {feedback.overallComment && <p className="text-sm text-almi-text">{feedback.overallComment}</p>}
      {feedback.strengths && feedback.strengths.length > 0 && (
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-almi-teal-text">What worked</p>
          <ul className="mt-1 space-y-1 text-sm text-almi-text">
            {feedback.strengths.map((s, i) => (
              <li key={i} className="flex gap-2"><span aria-hidden className="text-almi-teal">✓</span>{s}</li>
            ))}
          </ul>
        </div>
      )}
      {feedback.improvements && feedback.improvements.length > 0 && (
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">Improvement opportunities</p>
          <ul className="mt-1 space-y-1 text-sm text-almi-text">
            {feedback.improvements.map((s, i) => (
              <li key={i} className="flex gap-2"><span aria-hidden className="text-almi-accent-deep">→</span>{s}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function CelpipResult({
  def,
  item,
  attempt,
  variant = "single",
}: {
  def: TaskDef;
  item: CelpipItem;
  attempt: CelpipAttempt;
  variant?: "single" | "step";
}) {
  const estimate = (attempt.clbEstimate as ClbEstimateValue | null) ?? null;
  const feedback = (attempt.feedback as AnyFeedback) ?? null;
  const isAi = def.scoringMode === "AI";
  const choice = (attempt.response as { choice?: unknown } | null)?.choice;
  const surveyChoice = item.taskType === "WRITING_SURVEY" && (choice === "A" || choice === "B") ? choice : null;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">
          {def.label} · practice result
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-almi-ink">
          {variant === "step" ? "This question" : "Your practice estimate"}
        </h1>
        <p className="mt-2 text-sm text-almi-text-muted">
          {attempt.pointsEarned} / {attempt.pointsMax} practice points · {item.title}
        </p>
      </header>

      {isAi && (
        <p className="rounded-full bg-almi-accent/10 px-3 py-1 text-xs font-semibold text-almi-accent-deep" data-ai-estimate="">
          {AI_ESTIMATE_LABEL}
        </p>
      )}
      <ClbEstimate label={`${SUBTEST_LABEL[attempt.subTest]} (this item)${isAi ? " · AI estimate" : ""}`} estimate={estimate} />

      <ObjectiveReview def={def} item={item} attempt={attempt} />
      <ListeningTranscript item={item} />

      {surveyChoice && (
        <p className="text-sm text-almi-text">You chose <span className="font-semibold text-almi-ink">Option {surveyChoice}</span>.</p>
      )}

      {feedback && (
        <section className="rounded-2xl border border-almi-bg-peach bg-almi-bg p-5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-almi-text-muted">Feedback</h2>
          {isAi && <p className="mt-1 text-xs text-almi-text-muted">{AI_ESTIMATE_LABEL}</p>}
          <div className="mt-3"><FeedbackBlock feedback={feedback} /></div>
        </section>
      )}

      <SpeakingDelivery attempt={attempt} />
      <RevisedAnswer feedback={feedback} />

      <ModelAnswers taskType={item.taskType} title={item.title} itemId={item.id} />

      {variant === "single" && (
        <>
          <p className="rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-3 text-xs text-almi-text-muted">
            {ESTIMATE_DISCLAIMER} We show a range, not a single number, because honest prep means
            showing the uncertainty.
          </p>
          <Link
            href={`/practice/${def.slug}`}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-almi-coral px-6 py-3 text-sm font-semibold text-almi-ink hover:bg-almi-coral-deep"
          >
            Practise again →
          </Link>
        </>
      )}
    </div>
  );
}
