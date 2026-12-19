"use client";

// In-progress composer for every CELPIP task type, dispatched by sub-test:
//   Listening (6 parts) → ListeningComposer (play-once audio + MCQ)
//   Reading (4 parts)   → ReadingComposer (passages + MCQ/match + timer)
//   Writing Email/Survey → WritingComposer (situation/options + response; AI grade Phase 2)
//   Speaking (8 tasks)   → SpeakingComposer (prompt + optional image; record → AI grade Phase 3)
//
// The server passes a SANITIZED payload (answer keys + audio scripts stripped).
// Objective answers post as { answers: { [questionId]: value } }.
//
// RR-475 · the real-test interface (specs §2–§5):
//   - Listening plays ONCE (audio-once.ts): a retry only when nothing has played yet; never a replay, not even after a reload.
//   - Part 5 shows its still scene; a Reading diagram shows its picture with the table behind "Show as a table".
//   - Writing: Task 1 27 min, Task 2 26 min from the server's startedAt; the survey needs an explicit Option A / B choice; a live word
//     counter by the ONE word rule (words.ts) the server also uses.
//   - Speaking: a PREP countdown, then recording starts by itself and a SPEAK countdown stops it at the limit (both from a deadline);
//     silence is measured while recording (delivery.ts) and sent with the audio.
//   - When a clock reaches zero while the learner is away (tab hidden or closed), an ask-first screen, never a silent submit.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { loadListeningAudio } from "@/lib/celpip/listening-audio";
import { deadlineFrom, nowMs, secondsUntil } from "@/lib/celpip/countdown";
import { canPress, onceNext, onceStorageKey, type OnceEvent, type OnceState } from "@/lib/celpip/audio-once";
import { countWords, WORD_RULE } from "@/lib/celpip/words";
import { createPauseTracker, rmsOf } from "@/lib/celpip/delivery";
import type { CelpipTaskType } from "@prisma/client";

const SUBMIT_BTN =
  "inline-flex min-h-[44px] items-center justify-center rounded-full bg-almi-coral px-6 py-3 text-sm font-semibold text-almi-ink hover:bg-almi-coral-deep disabled:opacity-60";
const SECOND_BTN =
  "inline-flex min-h-[44px] items-center justify-center rounded-full border border-almi-ink/15 bg-almi-paper px-6 py-3 text-sm font-semibold text-almi-ink hover:border-almi-coral";
const FIELD =
  "w-full rounded-lg border border-almi-bg-peach bg-almi-bg px-3 py-2 text-sm text-almi-ink";

/** RR-418 · a full test's timer reached zero: the open Listening/Reading part submits what has been answered so far.
 *  RR-452 · the mock's section clock fires the same event: Listening/Reading submit their answers, Writing submits its text. */
function useTimeUp(onTimeUp: () => void) {
  const ref = useRef(onTimeUp);
  ref.current = onTimeUp;
  useEffect(() => {
    const h = () => ref.current();
    window.addEventListener("celpip:time-up", h);
    return () => window.removeEventListener("celpip:time-up", h);
  }, []);
}

function useSubmit(attemptId: string) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startedAt = useState(() => Date.now())[0];

  async function submit(response: unknown): Promise<boolean> {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/celpip/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attemptId,
          response,
          timeSpentSeconds: Math.round((Date.now() - startedAt) / 1000),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Something went wrong. Try again.");
        setSubmitting(false);
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError("Network error. Try again.");
      setSubmitting(false);
      return false;
    }
  }
  return { submit, submitting, error };
}

/** RR-475 · a countdown that reads from a deadline fixed when it mounts (RR-457), re-syncs when the tab is shown again, and calls
 *  onZero ONCE at zero with `away` = the page was hidden when the deadline passed (the learner was not there to see it). */
function useDeadlineClock(seconds: number, onZero: (away: boolean) => void): number {
  const [left, setLeft] = useState(seconds);
  const cb = useRef(onZero);
  cb.current = onZero;
  useEffect(() => {
    const deadline = deadlineFrom(seconds, nowMs());
    let hiddenFrom: number | null = document.hidden ? nowMs() : null;
    let fired = false;
    const tick = () => {
      const now = nowMs();
      const s = secondsUntil(deadline, now);
      setLeft(s);
      if (s === 0 && !fired) {
        fired = true;
        cb.current(document.hidden || (hiddenFrom !== null && hiddenFrom < deadline));
      }
      if (document.hidden) { if (hiddenFrom === null) hiddenFrom = now; } else hiddenFrom = null;
    };
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
    // the deadline is fixed once, at mount: a stage that needs a new clock is a new (keyed) component
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return left;
}

/** RR-475 · the ask-first screen when a clock ran out while the learner was away */
function AwayScreen({ onResults, resultsLabel = "See your results", resultsNote, restartHref, onRestart, busy }: {
  onResults?: () => void;
  resultsLabel?: string;
  resultsNote?: string;
  restartHref?: string;
  onRestart?: () => void;
  busy?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-almi-coral/40 bg-almi-coral/5 p-5" data-away="">
      <p className="text-base font-semibold text-almi-ink">Time ran out while you were away.</p>
      <p className="mt-1 text-sm text-almi-text">
        On the real test the clock does not stop. Nothing was submitted for you: choose what happens next.
      </p>
      {resultsNote && <p className="mt-2 text-sm text-almi-text-muted">{resultsNote}</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        {onResults && (
          <button type="button" onClick={onResults} disabled={busy} className={SUBMIT_BTN}>
            {busy ? "Submitting…" : resultsLabel}
          </button>
        )}
        {onRestart ? (
          <button type="button" onClick={onRestart} className={SECOND_BTN}>Start again</button>
        ) : restartHref ? (
          <a href={restartHref} className={SECOND_BTN}>Start again</a>
        ) : null}
      </div>
    </div>
  );
}

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const store = {
  get: (k: string): string | null => { try { return window.localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { window.localStorage.setItem(k, v); } catch { /* private mode: nothing to keep */ } },
  del: (k: string) => { try { window.localStorage.removeItem(k); } catch { /* nothing to remove */ } },
};

// ---- Shared question types (sanitized — no answer keys) ----
type Option = { id: string; text: string };
type Question = { id: string; stem?: string; label?: string; options?: Option[] };

function QuestionField({
  q,
  value,
  onChange,
}: {
  q: Question;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-3">
      <p className="text-sm font-medium text-almi-ink">{q.stem ?? q.label ?? q.id}</p>
      {q.options && q.options.length > 0 ? (
        <div className="mt-2 space-y-1.5">
          {q.options.map((o) => (
            <label key={o.id} className="flex items-start gap-2 text-sm text-almi-text">
              <input
                type="radio"
                name={q.id}
                value={o.id}
                checked={value === o.id}
                onChange={() => onChange(o.id)}
                className="mt-1"
              />
              <span>{o.text}</span>
            </label>
          ))}
        </div>
      ) : (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`mt-2 ${FIELD}`}
          placeholder="Type your answer"
        />
      )}
    </div>
  );
}

// ---- Listening: play-once audio + questions ----
/** RR-475 · one clip that plays ONCE (audio-once.ts). `load` resolves the URL to play. The start is remembered in localStorage, so a
 *  reload shows "Played" instead of offering the clip again. onHeard fires once the clip has ended or stopped part-way. */
function usePlayOnce(storageKey: string, load: () => Promise<string>, onHeard?: () => void) {
  const [state, setState] = useState<OnceState>("idle");
  const stateRef = useRef<OnceState>("idle");
  const heardRef = useRef(onHeard);
  heardRef.current = onHeard;
  const dispatch = (e: OnceEvent) => {
    const next = onceNext(stateRef.current, e);
    stateRef.current = next;
    setState(next);
    if (next === "done" || next === "stopped") heardRef.current?.();
  };
  useEffect(() => {
    // a clip that already started before a reload is not offered again
    if (store.get(storageKey) && stateRef.current === "idle") {
      stateRef.current = "done";
      const t = setTimeout(() => { setState("done"); heardRef.current?.(); }, 0);
      return () => clearTimeout(t);
    }
  }, [storageKey]);

  async function play() {
    if (!canPress(stateRef.current)) return; // no replay once any sound has played
    dispatch("press");
    try {
      const url = await load();
      const audio = new Audio(url);
      audio.addEventListener("playing", () => {
        store.set(storageKey, "1");
        if (stateRef.current === "loading") dispatch("sound");
      });
      audio.onended = () => dispatch("ended");
      audio.onerror = () => dispatch("error");
      await audio.play();
      if (stateRef.current === "loading") { store.set(storageKey, "1"); dispatch("sound"); }
    } catch {
      dispatch("error");
    }
  }
  return { state, play };
}

function PlayOnceBox({ title, note, state, onPlay }: { title: string; note: string; state: OnceState; onPlay: () => void }) {
  return (
    <div className="rounded-xl border border-almi-teal/30 bg-almi-teal/5 px-4 py-4" data-audio-state={state}>
      <div className="flex items-center gap-3">
        <span aria-hidden className="text-xl">🎧</span>
        <div className="flex-1">
          <p className="text-sm font-semibold text-almi-ink">{title}</p>
          <p className="text-xs text-almi-text-muted">{note}</p>
        </div>
        <button
          type="button"
          onClick={onPlay}
          disabled={!canPress(state)}
          className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-almi-teal px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          {state === "idle" && "Play audio"}
          {state === "loading" && "Loading…"}
          {state === "playing" && "Playing…"}
          {state === "done" && "Played"}
          {state === "failed" && "Try again"}
          {state === "stopped" && "Stopped"}
        </button>
      </div>
      {state === "failed" && (
        <p className="mt-2 text-xs font-medium text-almi-coral-text">
          The audio could not load. Nothing has played yet, so you can try again. If it still will not play, refresh the page.
        </p>
      )}
      {state === "stopped" && (
        <p className="mt-2 text-xs font-medium text-almi-coral-text">
          The audio stopped part-way. On the real test a recording plays once, so it cannot be played again. Answer what you can.
        </p>
      )}
    </div>
  );
}

function ListeningAudio({ attemptId, audioUrl }: { attemptId: string; audioUrl: string | null }) {
  const urlRef = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );
  const { state, play } = usePlayOnce(onceStorageKey(attemptId, "main"), async () => {
    // Stored clip → played straight from its URL. No route call, no synthesiser.
    // No stored clip → today's fallback, unchanged.
    const loaded = await loadListeningAudio({ attemptId, audioUrl });
    urlRef.current = loaded.objectUrl;
    return loaded.playbackUrl;
  });
  return <PlayOnceBox title="Audio" note="Plays once, like the real test. Read the questions first." state={state} onPlay={play} />;
}

// RR-418 · Listening Part 1 of a full test: three sections, each its own clip that plays once; a section's questions appear only after
// its clip has played, and the next section can be played only after that (like the real test, where the questions come in between).
// RR-475 · moving to the next section locks the one before: its questions are no longer shown.
type Section = { id: string; label: string; audioUrl: string };
function SectionedListening({ attemptId, prompt, sections, questions }: { attemptId: string; prompt: string; sections: Section[]; questions: Question[] }) {
  const { submit, submitting, error } = useSubmit(attemptId);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [at, setAt] = useState(0); // the section being played or answered
  const [heard, setHeard] = useState<Record<string, boolean>>({});
  useTimeUp(() => { if (!submitting) void submit({ answers }); });
  const s = sections[at];
  const mine = questions.filter((q) => (q as { section?: string }).section === s.id);
  const last = at === sections.length - 1;
  return (
    <div className="space-y-5" data-sections={sections.length}>
      <p className="text-sm text-almi-text">{prompt}</p>
      <ol className="flex gap-2 text-xs font-semibold">
        {sections.map((x, i) => (
          <li key={x.id} className={`rounded-full px-3 py-1 ${i === at ? "bg-almi-teal text-white" : i < at ? "bg-almi-teal/15 text-almi-teal-text" : "bg-almi-bg-peach text-almi-text-muted"}`}>{x.label}</li>
        ))}
      </ol>
      <SectionAudio key={s.id} attemptId={attemptId} id={s.id} label={s.label} audioUrl={s.audioUrl} onHeard={() => setHeard((h) => ({ ...h, [s.id]: true }))} />
      {heard[s.id] ? (
        <div className="space-y-3">
          {mine.map((q) => (
            <QuestionField key={q.id} q={q} value={answers[q.id] ?? ""} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-3 text-sm text-almi-text-muted">
          The questions for {s.label.toLowerCase()} appear after you have heard it.
        </p>
      )}
      {error && <p className="text-sm font-medium text-almi-coral-text">{error}</p>}
      {heard[s.id] && !last && (
        <button type="button" onClick={() => setAt(at + 1)} className={SUBMIT_BTN}>
          Go to {sections[at + 1].label.toLowerCase()} →
        </button>
      )}
      {heard[s.id] && last && (
        <button type="button" onClick={() => submit({ answers })} disabled={submitting} className={SUBMIT_BTN}>
          {submitting ? "Checking…" : "Submit answers"}
        </button>
      )}
    </div>
  );
}

function SectionAudio({ attemptId, id, label, audioUrl, onHeard }: { attemptId: string; id: string; label: string; audioUrl: string; onHeard: () => void }) {
  const { state, play } = usePlayOnce(onceStorageKey(attemptId, id), async () => audioUrl, onHeard);
  return <PlayOnceBox title={label} note="Plays once, like the real test." state={state} onPlay={play} />;
}

type Scene = { text: string; imageUrl: string; imageAlt: string };

function ListeningComposer({
  attemptId,
  prompt,
  payload,
  audioUrl,
}: {
  attemptId: string;
  prompt: string;
  payload: unknown;
  audioUrl: string | null;
}) {
  const p = (payload ?? {}) as { questions?: Question[]; sections?: Section[]; note?: string };
  if (p.sections && p.sections.length > 0) return <SectionedListening attemptId={attemptId} prompt={prompt} sections={p.sections} questions={p.questions ?? []} />;
  return <PlainListening attemptId={attemptId} prompt={prompt} payload={payload} audioUrl={audioUrl} />;
}

/** RR-475 · Listening Part 5: on the real test a video. Here, the still picture and the scene text, shown with the audio. */
function SceneStill({ scene }: { scene: Scene }) {
  return (
    <figure className="overflow-hidden rounded-xl border border-almi-bg-peach bg-almi-paper" data-scene="">
      <Image src={scene.imageUrl} alt={scene.imageAlt || "The scene of this discussion"} width={960} height={540} className="h-auto w-full object-cover" unoptimized />
      <figcaption className="space-y-1 px-4 py-3">
        {scene.text && <p className="text-sm text-almi-text">{scene.text}</p>}
        <p className="text-xs text-almi-text-muted">On the real test this part is a video. Here you see a still picture and hear the audio.</p>
      </figcaption>
    </figure>
  );
}

function PlainListening({ attemptId, prompt, payload, audioUrl }: { attemptId: string; prompt: string; payload: unknown; audioUrl: string | null }) {
  const { submit, submitting, error } = useSubmit(attemptId);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  useTimeUp(() => { if (!submitting) void submit({ answers }); });
  const p = (payload ?? {}) as { questions?: Question[]; note?: string; scene?: Scene };
  const questions: Question[] = p.questions ?? [];

  return (
    <div className="space-y-5">
      <p className="text-sm text-almi-text">{prompt}</p>
      {p.scene?.imageUrl ? (
        <SceneStill scene={p.scene} />
      ) : (
        p.note && <p className="rounded-xl border border-almi-accent/40 bg-almi-accent/10 px-4 py-3 text-sm text-almi-ink">{p.note}</p>
      )}
      <ListeningAudio attemptId={attemptId} audioUrl={audioUrl} />
      <div className="space-y-3">
        {questions.map((q) => (
          <QuestionField
            key={q.id}
            q={q}
            value={answers[q.id] ?? ""}
            onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
          />
        ))}
      </div>
      {error && <p className="text-sm font-medium text-almi-coral-text">{error}</p>}
      <button type="button" onClick={() => submit({ answers })} disabled={submitting} className={SUBMIT_BTN}>
        {submitting ? "Checking…" : "Submit answers"}
      </button>
    </div>
  );
}

// ---- Reading: passages + questions + elapsed timer ----
/** time spent so far, read from the moment it mounted (never a tally of ticks) */
function ElapsedTimer() {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const from = nowMs();
    const sync = () => setSecs(Math.max(0, Math.floor((nowMs() - from) / 1000)));
    const t = setInterval(sync, 1000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return (
    <span className="rounded-full bg-almi-bg-peach px-3 py-1 text-xs font-semibold text-almi-text-muted">
      ⏱ {mmss(secs)}
    </span>
  );
}

type ReadingText = { id: string; heading?: string; body: string; kind?: string; imageUrl?: string; imageAlt?: string };
type RQuestion = Question & { kind?: string; blank?: number; passage?: string };

/** a passage's body, with "| a | b |" lines shown as a table (the diagram) and every [n] mark of a blank shown as its drop-down */
function PassageBody({ body, blanks, answers, onChange }: { body: string; blanks: RQuestion[]; answers: Record<string, string>; onChange: (id: string, v: string) => void }) {
  const lines = body.split("\n");
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*\|/.test(lines[i])) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim())); i++; }
      i--;
      out.push(
        <div key={`t${i}`} className="my-2 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead><tr>{rows[0].map((c, k) => <th key={k} className="border border-almi-bg-peach bg-almi-bg px-2 py-1 font-semibold text-almi-ink">{c}</th>)}</tr></thead>
            <tbody>{rows.slice(1).map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} className="border border-almi-bg-peach px-2 py-1 align-top">{c}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    const parts = lines[i].split(/(\[\d+\])/g);
    out.push(
      <span key={`l${i}`}>
        {parts.map((part, k) => {
          const m = /^\[(\d+)\]$/.exec(part);
          const q = m ? blanks.find((b) => b.blank === Number(m[1])) : undefined;
          if (!q) return <span key={k}>{part}</span>;
          return (
            <select
              key={k}
              aria-label={`Blank ${q.blank}`}
              data-blank={q.blank}
              value={answers[q.id] ?? ""}
              onChange={(e) => onChange(q.id, e.target.value)}
              className="mx-1 inline-block max-w-[16rem] rounded-md border border-almi-accent bg-almi-bg px-1.5 py-0.5 text-sm text-almi-ink"
            >
              <option value="">{`(${q.blank}) choose…`}</option>
              {(q.options ?? []).map((o) => <option key={o.id} value={o.id}>{o.text}</option>)}
            </select>
          );
        })}
        {i < lines.length - 1 ? "\n" : ""}
      </span>,
    );
  }
  return <div className="mt-1 whitespace-pre-wrap text-sm leading-7 text-almi-text">{out}</div>;
}

function ReadingComposer({
  attemptId,
  prompt,
  payload,
}: {
  attemptId: string;
  prompt: string;
  payload: unknown;
}) {
  const { submit, submitting, error } = useSubmit(attemptId);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const p = (payload ?? {}) as {
    passages?: ReadingText[];
    questions?: RQuestion[];
  };
  const passages = p.passages ?? [];
  const questions: RQuestion[] = p.questions ?? [];
  const blanks = questions.filter((q) => q.kind === "blank");
  const set = (id: string, v: string) => setAnswers((a) => ({ ...a, [id]: v }));
  useTimeUp(() => { if (!submitting) void submit({ answers }); });
  // RR-418: a text with blanks (the reply, email or comment) comes AFTER the questions on the first text, as in the real test
  const withBlanks = passages.filter((t) => blanks.some((b) => b.passage === t.id));
  const first = passages.filter((t) => !withBlanks.includes(t));
  const card = (t: ReadingText) => {
    const mine = blanks.filter((b) => b.passage === t.id);
    // RR-475 · a drawn diagram is shown as the picture; its "|" table text stays one click away for screen readers and zoom users
    const drawn = Boolean(t.imageUrl) && mine.length === 0;
    return (
      <div key={t.id} className="rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-3" data-passage={t.kind ?? t.id}>
        {t.heading && <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{t.heading}</p>}
        {drawn ? (
          <>
            <div className="mt-2 overflow-hidden rounded-lg border border-almi-bg-peach bg-white" data-diagram-image="">
              <Image src={t.imageUrl!} alt={t.imageAlt || "The diagram for these questions"} width={960} height={640} className="h-auto w-full" unoptimized />
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer text-xs font-semibold text-almi-text-muted underline">Show as a table</summary>
              <PassageBody body={t.body} blanks={mine} answers={answers} onChange={set} />
            </details>
          </>
        ) : (
          <PassageBody body={t.body} blanks={mine} answers={answers} onChange={set} />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-almi-text">{prompt}</p>
        <ElapsedTimer />
      </div>

      <div className="space-y-3">{first.map(card)}</div>

      <div className="space-y-3">
        {questions.filter((q) => q.kind !== "blank").map((q) => (
          <QuestionField
            key={q.id}
            q={q}
            value={answers[q.id] ?? ""}
            onChange={(v) => set(q.id, v)}
          />
        ))}
      </div>

      {withBlanks.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-almi-text-muted">Choose the best option for each blank</p>
          {withBlanks.map(card)}
        </div>
      )}
      {error && <p className="text-sm font-medium text-almi-coral-text">{error}</p>}
      <button type="button" onClick={() => submit({ answers })} disabled={submitting} className={SUBMIT_BTN}>
        {submitting ? "Checking…" : "Submit answers"}
      </button>
    </div>
  );
}

// ---- Writing: Email (respond to a situation) and Survey (choose + justify) ----
/** RR-475 · the task clock of a Writing task, from the server's seconds left; at zero it tells the composer (away or not) */
function WritingClock({ seconds, onZero }: { seconds: number; onZero: (away: boolean) => void }) {
  const left = useDeadlineClock(seconds, onZero);
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${left <= 300 ? "bg-almi-coral/20 text-almi-coral-text" : "bg-almi-bg-peach text-almi-text-muted"}`} data-writing-clock={left}>
      {left > 0 ? `Time left ${mmss(left)}` : "Time is up"}
    </span>
  );
}

function WritingComposer({ attemptId, prompt, payload, secondsLeft, restartHref }: { attemptId: string; prompt: string; payload: unknown; secondsLeft: number | null; restartHref: string }) {
  const { submit: send, submitting, error } = useSubmit(attemptId);
  const draftKey = `celpip:draft:${attemptId}`;
  const [text, setText] = useState("");
  const [choice, setChoice] = useState<"A" | "B" | null>(null);
  const [needChoice, setNeedChoice] = useState(false);
  // "writing" → the clock runs; "over" → it reached zero with the learner here; "away" → it ran out while they were away
  const [stage, setStage] = useState<"writing" | "over" | "away">(secondsLeft === 0 ? "away" : "writing");
  const p = payload as {
    // Email
    situation?: string;
    instruction?: string;
    // Survey
    topic?: string;
    optionA?: string;
    optionB?: string;
    wordMin?: number;
    wordMax?: number;
  };
  const isSurvey = !!p.topic;
  // the draft is kept in this browser, so a reload (or the "away" screen) still has what was written
  useEffect(() => {
    const saved = store.get(draftKey);
    if (!saved) return;
    const t = setTimeout(() => {
      try {
        const d = JSON.parse(saved) as { text?: string; choice?: "A" | "B" | null };
        if (typeof d.text === "string") setText(d.text);
        if (d.choice === "A" || d.choice === "B") setChoice(d.choice);
      } catch { /* an unreadable draft is ignored */ }
    }, 0);
    return () => clearTimeout(t);
  }, [draftKey]);
  useEffect(() => { if (text || choice) store.set(draftKey, JSON.stringify({ text, choice })); }, [draftKey, text, choice]);

  /** the response sent: the text, the survey choice, and whether the clock (not the learner) submitted it */
  const submit = (r: { text: string }, timedOut = true) =>
    send({ ...r, ...(isSurvey && choice ? { choice } : {}), ...(timedOut ? { timedOut: true } : {}) }).then((ok) => { if (ok) store.del(draftKey); return ok; });
  // RR-452: the mock's Writing clock reached zero: what has been written is submitted (an empty box is left unscored)
  useTimeUp(() => { if (!submitting && text.trim()) void submit({ text }); });
  const words = countWords(text);

  function onSubmit() {
    if (isSurvey && !choice) { setNeedChoice(true); return; } // RR-475: the survey choice is required before submit
    void submit({ text }, false);
  }
  function onClockZero(away: boolean) {
    if (away) { setStage("away"); return; }
    setStage("over");
    if (!submitting && text.trim()) void submit({ text });
  }

  if (stage === "away") {
    return (
      <div className="space-y-5">
        <p className="text-sm text-almi-text">{prompt}</p>
        <AwayScreen
          onResults={text.trim() ? () => void submit({ text }) : undefined}
          resultsNote={text.trim() ? `You had written ${words} words. "See your results" submits them as they are.` : "Nothing was written, so there is nothing to score."}
          restartHref={restartHref}
          busy={submitting}
        />
        {error && <p className="text-sm font-medium text-almi-coral-text">{error}</p>}
      </div>
    );
  }

  const over = stage === "over";
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-almi-text">{prompt}</p>
        {secondsLeft !== null && <WritingClock seconds={secondsLeft} onZero={onClockZero} />}
      </div>
      <div className="rounded-xl border border-almi-bg-peach bg-almi-paper p-4">
        {isSurvey ? (
          <>
            <p className="text-xs font-bold uppercase tracking-wider text-almi-text-muted">Survey topic</p>
            <p className="mt-1 text-sm text-almi-text">{p.topic}</p>
            {/* RR-475 · the explicit Option A / Option B choice, as on the real test; required before submit */}
            <fieldset className="mt-3 space-y-2" data-survey-choice="">
              <legend className="text-xs font-bold uppercase tracking-wider text-almi-text-muted">Choose one option</legend>
              {(["A", "B"] as const).map((k) => (
                <label key={k} className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${choice === k ? "border-almi-coral bg-almi-coral/5" : "border-almi-bg-peach"}`}>
                  <input type="radio" name={`survey-${attemptId}`} value={k} checked={choice === k} disabled={over} onChange={() => { setChoice(k); setNeedChoice(false); }} className="mt-1" />
                  <span><span className="font-semibold">Option {k}:</span> {k === "A" ? p.optionA : p.optionB}</span>
                </label>
              ))}
            </fieldset>
            {needChoice && <p className="mt-2 text-sm font-medium text-almi-coral-text">Choose Option A or Option B before you submit.</p>}
          </>
        ) : (
          p.situation && (
            <>
              <p className="text-xs font-bold uppercase tracking-wider text-almi-text-muted">The situation</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-almi-text">{p.situation}</p>
            </>
          )
        )}
        {p.instruction && <p className="mt-3 whitespace-pre-line text-sm text-almi-text">{p.instruction}</p>}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        readOnly={over}
        rows={12}
        className="w-full rounded-xl border border-almi-bg-peach bg-almi-bg px-4 py-3 text-sm"
        placeholder={isSurvey ? "Explain why you chose your option…" : "Write your email here…"}
      />
      <p className="text-xs text-almi-text-muted" data-word-count={words} title={WORD_RULE}>
        <span className={p.wordMin && (words < p.wordMin || (p.wordMax && words > p.wordMax)) ? "font-semibold text-almi-accent-deep" : "font-semibold text-almi-teal-text"}>{words} words</span>
        {p.wordMin ? ` · CELPIP expects ${p.wordMin}–${p.wordMax ?? p.wordMin}` : ""}. You&apos;ll get
        honest feedback against the four CELPIP writing criteria.
      </p>
      {over && !submitting && !text.trim() && (
        <p className="rounded-xl border border-almi-coral/40 bg-almi-coral/5 px-4 py-3 text-sm text-almi-coral-text">
          Time is up. Nothing was written, so there is nothing to score. <a href={restartHref} className="font-semibold underline">Start again</a>
        </p>
      )}
      {error && <p className="text-sm font-medium text-almi-coral-text">{error}</p>}
      <button type="button" onClick={onSubmit} disabled={submitting || (over && !text.trim())} className={SUBMIT_BTN}>
        {submitting ? "Submitting…" : isSurvey ? "Submit response" : "Submit email"}
      </button>
    </div>
  );
}

// ---- RR-418 · a countdown that calls onDone once at zero ----
// RR-457 · read from a deadline fixed when it starts running, never a per-tick tally (hidden tabs slow timers down).
function useCountdown(seconds: number, running: boolean, onDone: () => void) {
  const [left, setLeft] = useState(seconds);
  const done = useRef(false);
  const leftRef = useRef(seconds); // what was left when it last paused, so a restart resumes from there
  useEffect(() => {
    if (!running) return;
    const deadline = deadlineFrom(leftRef.current, nowMs());
    const sync = () => {
      const v = secondsUntil(deadline, nowMs());
      leftRef.current = v;
      setLeft(v);
    };
    const t = setInterval(sync, 1000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [running]);
  useEffect(() => {
    if (running && left === 0 && !done.current) { done.current = true; onDone(); }
  }, [left, running, onDone]);
  return left;
}
/** the stored Part 1 / Part 2 texts start mid-sentence ("choose Option A, …"): shown with a capital first letter */
const capFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// ---- RR-418 · Speaking Task 5, screen 1 of 2: choose Option A or B. No recording here. ----
function ChooseScreen({ text, seconds, onChosen }: { text: string; seconds: number; onChosen: (c: "A" | "B" | null) => void }) {
  const left = useCountdown(seconds, true, () => onChosen(null));
  return (
    <div className="space-y-4" data-screen="choose">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">Part 1 of 2 · Choose</p>
        <span className="rounded-full bg-almi-bg-peach px-3 py-1 text-xs font-semibold text-almi-text-muted">⏱ {mmss(left)}</span>
      </div>
      <div className="rounded-xl border border-almi-bg-peach bg-almi-paper p-4">
        <p className="text-sm text-almi-text">{capFirst(text)}</p>
        <p className="mt-3 text-xs text-almi-text-muted">You do not speak on this screen. Choose one option; the next screen gives you 60 seconds to prepare and 60 seconds to speak.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => onChosen("A")} className={SUBMIT_BTN}>Option A</button>
        <button type="button" onClick={() => onChosen("B")} className={SUBMIT_BTN}>Option B</button>
      </div>
    </div>
  );
}

// ---- Speaking: prep countdown → recording starts by itself → speak countdown stops it → Whisper → AI grade ----
type SpeakingPayload = {
  taskPrompt?: string;
  prepSeconds?: number;
  speakSeconds?: number;
  imageUrl?: string;
  imageAlt?: string;
  chooseSeconds?: number;
  part1?: string;
  part2?: string;
  thirdOption?: string;
};
type SpeakStage = "ready" | "choose" | "prep" | "speak" | "recorded" | "away" | "typed";

/** RR-475 · the picture of a Speaking task, as on the real test. Its description is reachable only behind a small disclosure. */
function TaskPicture({ p }: { p: SpeakingPayload }) {
  if (p.imageUrl) {
    return (
      <div className="mt-3" data-task-picture="">
        <div className="overflow-hidden rounded-lg border border-almi-bg-peach bg-white">
          <Image src={p.imageUrl} alt="The picture for this task (a description is available below)" width={960} height={640} className="h-auto w-full object-cover" unoptimized />
        </div>
        {p.imageAlt && (
          <details className="mt-1">
            <summary className="cursor-pointer text-xs font-semibold text-almi-text-muted underline">Can&apos;t see the picture? Read a description</summary>
            <p className="mt-1 text-sm italic text-almi-text">{p.imageAlt}</p>
          </details>
        )}
      </div>
    );
  }
  // No artwork: present the scene as a text description so the task is fully usable. The grader is given the same description.
  return p.imageAlt ? (
    <div className="mt-3 rounded-lg border border-dashed border-almi-bg-peach bg-almi-bg/40 p-3">
      <p className="text-xs font-bold uppercase tracking-wider text-almi-text-muted">The scene</p>
      <p className="mt-1 text-sm italic text-almi-text">{p.imageAlt}</p>
    </div>
  ) : null;
}

/** RR-475 · the PREP countdown (deadline-based). At zero the parent starts recording; away at zero → the ask-first screen. */
function PrepStage({ seconds, onZero }: { seconds: number; onZero: (away: boolean) => void }) {
  const left = useDeadlineClock(seconds, onZero);
  return (
    <div className="flex items-center gap-3" data-stage="prep" data-prep={seconds}>
      <span className="rounded-full bg-almi-accent/15 px-3 py-1 text-sm font-semibold text-almi-accent-deep">Preparation {mmss(left)}</span>
      <span className="text-xs text-almi-text-muted">Recording starts by itself when preparation time ends.</span>
    </div>
  );
}

/** RR-475 · the SPEAK countdown (deadline-based). At zero the parent stops the recording at the limit. */
function SpeakStage({ seconds, onZero, onFinish }: { seconds: number; onZero: (away: boolean) => void; onFinish: () => void }) {
  const left = useDeadlineClock(seconds, onZero);
  return (
    <div className="flex items-center gap-3" data-stage="speak" data-speak={seconds}>
      <span className="inline-block h-3 w-3 animate-pulse rounded-full bg-almi-coral" aria-hidden />
      <span className="text-sm font-semibold text-almi-ink">Recording · {mmss(left)} left</span>
      <button type="button" onClick={onFinish} className="ml-auto inline-flex min-h-[40px] items-center rounded-full border border-almi-ink/15 bg-almi-paper px-4 py-2 text-sm font-semibold text-almi-ink hover:border-almi-coral">
        ■ Finish now
      </button>
    </div>
  );
}

function SpeakingComposer({ attemptId, prompt, payload, restartHref }: { attemptId: string; prompt: string; payload: unknown; restartHref: string }) {
  const router = useRouter();
  const p = (payload ?? {}) as SpeakingPayload;
  const twoScreens = Boolean(p.part1 && p.part2 && p.chooseSeconds);
  const prepSeconds = p.prepSeconds ?? (twoScreens ? 60 : 30);
  const speakSeconds = p.speakSeconds ?? 60;
  const stageKey = `celpip:speaking:${attemptId}`;
  const startedAt = useState(() => Date.now())[0];

  const [stage, setStage] = useState<SpeakStage>("ready");
  const [choice, setChoice] = useState<"A" | "B" | null>(null);
  const [awayWhy, setAwayWhy] = useState<"ran-out" | "left">("ran-out");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [recordedSec, setRecordedSec] = useState(0);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const meterRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const trackerRef = useRef<ReturnType<typeof createPauseTracker> | null>(null);
  const recStartRef = useRef(0);
  const metricsRef = useRef({ durationSec: 0, longestPauseSec: 0, spokeUntilSec: 0 });
  const awayAtEndRef = useRef(false);

  // a task left while its clock was running (reload or closed tab) cannot be resumed: the recording is gone. Ask first.
  useEffect(() => {
    const saved = store.get(stageKey);
    if (!saved) return;
    let why: "ran-out" | "left" = "left";
    try {
      const s = JSON.parse(saved) as { deadline?: number };
      if (typeof s.deadline === "number" && s.deadline <= nowMs()) why = "ran-out";
    } catch { /* unreadable: treat as left */ }
    const t = setTimeout(() => { setAwayWhy(why); setStage("away"); }, 0);
    return () => clearTimeout(t);
  }, [stageKey]);

  const release = () => {
    if (meterRef.current) clearInterval(meterRef.current);
    meterRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
  };
  useEffect(() => () => release(), []); // eslint-disable-line react-hooks/exhaustive-deps

  /** "Start task": the microphone is opened now (a click, so the browser may ask), then the clock runs without stopping */
  async function startTask() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx) { const ctx = new Ctx(); ctxRef.current = ctx; void ctx.resume().catch(() => undefined); }
      } catch { ctxRef.current = null; } // no Web Audio: the recording still works, only the pause metric is missing
      if (twoScreens) { setStage("choose"); return; }
      beginPrep();
    } catch {
      setError("Microphone not available. You can type your response instead.");
      setStage("typed");
    }
  }
  function beginPrep() {
    store.set(stageKey, JSON.stringify({ stage: "prep", deadline: deadlineFrom(prepSeconds + speakSeconds, nowMs()) }));
    setStage("prep");
  }
  function onPrepZero(away: boolean) {
    if (away) { release(); setAwayWhy("ran-out"); setStage("away"); return; }
    startRecording();
  }
  function startRecording() {
    const stream = streamRef.current;
    if (!stream) { setError("Microphone not available. You can type your response instead."); setStage("typed"); return; }
    const rec = new MediaRecorder(stream);
    recorderRef.current = rec;
    chunksRef.current = [];
    blobRef.current = null;
    rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
    rec.onstop = () => {
      blobRef.current = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
      const durationSec = Math.min(speakSeconds, Math.max(0, (nowMs() - recStartRef.current) / 1000));
      const r = trackerRef.current?.result() ?? { longestPauseSec: 0, spokeUntilSec: 0 };
      metricsRef.current = { durationSec, longestPauseSec: r.longestPauseSec, spokeUntilSec: r.spokeUntilSec };
      setRecordedSec(Math.round(durationSec));
      store.set(stageKey, JSON.stringify({ stage: "recorded" })); // a reload now loses the recording: "left", not "ran out"
      release();
      if (awayAtEndRef.current) { setAwayWhy("ran-out"); setStage("away"); } else setStage("recorded");
    };
    // silence detection: the loudness ~20 times a second, into the pause tracker
    trackerRef.current = createPauseTracker();
    const ctx = ctxRef.current;
    if (ctx) {
      try {
        const an = ctx.createAnalyser();
        an.fftSize = 2048;
        ctx.createMediaStreamSource(stream).connect(an);
        const buf = new Float32Array(an.fftSize);
        meterRef.current = setInterval(() => { an.getFloatTimeDomainData(buf); trackerRef.current?.push(rmsOf(buf), nowMs()); }, 50);
      } catch { /* no analyser: no pause metric */ }
    }
    recStartRef.current = nowMs();
    rec.start();
    store.set(stageKey, JSON.stringify({ stage: "speak", deadline: deadlineFrom(speakSeconds, nowMs()) }));
    setStage("speak");
  }
  function stopRecording(away: boolean) {
    awayAtEndRef.current = away;
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
  }
  function startAgain() {
    release();
    store.del(stageKey);
    blobRef.current = null;
    awayAtEndRef.current = false;
    setChoice(null);
    setError(null);
    setStage("ready");
  }

  async function post(body: FormData | string, json: boolean) {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/celpip/submit", { method: "POST", ...(json ? { headers: { "Content-Type": "application/json" } } : {}), body });
      const data = await res.json();
      if (!res.ok || !data.ok) { setError(data.error ?? "Could not submit. Try again."); setSubmitting(false); return; }
      store.del(stageKey);
      router.refresh();
    } catch {
      setError("Network error. Try again.");
      setSubmitting(false);
    }
  }
  function submitAudio() {
    if (!blobRef.current) return;
    const m = metricsRef.current;
    const form = new FormData();
    form.append("attemptId", attemptId);
    form.append("timeSpentSeconds", String(Math.round((Date.now() - startedAt) / 1000)));
    form.append("durationSec", String(Math.round(m.durationSec * 10) / 10));
    form.append("longestPauseSec", String(m.longestPauseSec));
    form.append("spokeUntilSec", String(m.spokeUntilSec));
    form.append("audio", blobRef.current, "speech.webm");
    void post(form, false);
  }
  function submitTyped() {
    void post(JSON.stringify({ attemptId, response: { transcript: typed }, timeSpentSeconds: Math.round((Date.now() - startedAt) / 1000) }), true);
  }

  if (stage === "choose") {
    return <ChooseScreen text={p.part1!} seconds={p.chooseSeconds!} onChosen={(c) => { setChoice(c); beginPrep(); }} />;
  }
  if (stage === "away") {
    const hasRecording = Boolean(blobRef.current);
    return (
      <div className="space-y-5">
        <p className="text-sm text-almi-text">{prompt}</p>
        {awayWhy === "ran-out" ? (
          <AwayScreen
            onResults={hasRecording ? submitAudio : undefined}
            resultsNote={hasRecording ? `Your recording (${recordedSec} s) was kept. "See your results" sends it for feedback.` : "Nothing was recorded, so there is nothing to score."}
            onRestart={startAgain}
            busy={submitting}
          />
        ) : (
          <div className="rounded-2xl border border-almi-coral/40 bg-almi-coral/5 p-5" data-away="">
            <p className="text-base font-semibold text-almi-ink">You left this task while its clock was running.</p>
            <p className="mt-1 text-sm text-almi-text">The recording was not kept. Start the task again when you are ready.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={startAgain} className={SUBMIT_BTN}>Start again</button>
              <a href={restartHref} className={SECOND_BTN}>Choose another task</a>
            </div>
          </div>
        )}
        {error && <p className="text-sm font-medium text-almi-coral-text">{error}</p>}
      </div>
    );
  }

  const showTask = stage !== "ready" && stage !== "typed";
  return (
    <div className="space-y-5">
      <p className="text-sm text-almi-text">{prompt}</p>
      <div className="rounded-xl border border-almi-bg-peach bg-almi-paper p-4" data-screen={twoScreens ? "speak" : undefined}>
        {twoScreens && showTask ? (
          <>
            <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">Part 2 of 2 · Persuade</p>
            <p className="mt-1 text-sm font-semibold text-almi-ink">{choice ? `You chose Option ${choice}.` : "You did not choose in time: pick the option you prefer now."}</p>
            <p className="mt-2 text-sm text-almi-text">{capFirst(p.part2!)}</p>
          </>
        ) : (
          (showTask || stage === "typed") && p.taskPrompt && <p className="text-sm text-almi-text">{p.taskPrompt}</p>
        )}
        {(showTask || stage === "typed") && <TaskPicture p={p} />}
        {stage === "ready" && (
          <p className="text-sm text-almi-text">
            {twoScreens ? `First you have ${p.chooseSeconds} seconds to choose an option (no recording). Then ` : ""}
            you have {prepSeconds} seconds to prepare and {speakSeconds} seconds to speak, like the real test. The task appears when you start;
            recording starts by itself when preparation time ends and stops at the time limit.
          </p>
        )}
      </div>

      <p className="text-xs text-almi-text-muted">
        We transcribe what you say and grade the words only — never your accent or audio. While you speak, the app also measures your
        pauses (from loudness only) for your delivery feedback.
      </p>

      {stage !== "typed" && (
        <div className="rounded-xl border border-almi-teal/30 bg-almi-teal/5 px-4 py-4">
          {stage === "ready" && (
            <button type="button" onClick={startTask} className={SUBMIT_BTN}>● Start task</button>
          )}
          {stage === "prep" && <PrepStage key="prep" seconds={prepSeconds} onZero={onPrepZero} />}
          {stage === "speak" && <SpeakStage key="speak" seconds={speakSeconds} onZero={(away) => stopRecording(away)} onFinish={() => stopRecording(false)} />}
          {stage === "recorded" && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm text-almi-text">Recorded {mmss(recordedSec)}.</span>
              <button type="button" onClick={submitAudio} disabled={submitting} className={`ml-auto ${SUBMIT_BTN}`}>
                {submitting ? "Transcribing & grading…" : "Submit response →"}
              </button>
            </div>
          )}
        </div>
      )}

      {stage === "typed" && (
        <div className="space-y-3">
          <textarea
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            rows={8}
            className="w-full rounded-xl border border-almi-bg-peach bg-almi-bg px-4 py-3 text-sm"
            placeholder="Type a transcript of your spoken response…"
          />
          <p className="text-xs text-almi-text-muted" data-word-count={countWords(typed)}>{countWords(typed)} words</p>
          <button type="button" onClick={submitTyped} disabled={submitting || !typed.trim()} className={SUBMIT_BTN}>
            {submitting ? "Grading…" : "Submit transcript"}
          </button>
        </div>
      )}

      {stage === "ready" && (
        <button type="button" onClick={() => setStage("typed")} className="text-xs font-semibold text-almi-text-muted underline">
          No microphone? Type your response instead
        </button>
      )}

      {error && <p className="text-sm font-medium text-almi-coral-text">{error}</p>}
    </div>
  );
}

/** the practice page of a task type (the registry's slug rule: LISTENING_NEWS → listening-news) */
const practiceHref = (taskType: CelpipTaskType) => `/practice/${taskType.toLowerCase().replace(/_/g, "-")}`;

export function CelpipComposer({
  attemptId,
  taskType,
  prompt,
  payload,
  audioUrl,
  secondsLeft = null,
  restartHref,
}: {
  attemptId: string;
  taskType: CelpipTaskType;
  prompt: string;
  payload: unknown;
  /** Pre-rendered Listening clip, or null when none is stored yet. */
  audioUrl: string | null;
  /** RR-475 · a Writing task's clock: seconds left, computed on the server from the attempt's startedAt (null = untimed) */
  secondsLeft?: number | null;
  /** RR-475 · where "Start again" leads (the task page, the mock page or the full-test page) */
  restartHref?: string;
}) {
  const again = restartHref ?? practiceHref(taskType);
  if (taskType.startsWith("WRITING")) {
    return <WritingComposer attemptId={attemptId} prompt={prompt} payload={payload} secondsLeft={secondsLeft} restartHref={again} />;
  }
  if (taskType.startsWith("SPEAKING")) {
    return <SpeakingComposer attemptId={attemptId} prompt={prompt} payload={payload} restartHref={again} />;
  }
  if (taskType.startsWith("LISTENING")) {
    return <ListeningComposer attemptId={attemptId} prompt={prompt} payload={payload} audioUrl={audioUrl} />;
  }
  return <ReadingComposer attemptId={attemptId} prompt={prompt} payload={payload} />;
}

export type ComposerArgs = { attemptId: string; prompt: string; payload: unknown };
