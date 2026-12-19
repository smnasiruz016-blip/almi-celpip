"use client";
// RR-418 · the full test's countdown (the official window). At zero it tells the open part to submit what has been answered
// (event "celpip:time-up"), then ends the test on the server: every part not reached is marked with no answers.
// RR-457 · the time left is read from a fixed deadline on every tick and whenever the tab is shown again, so a tab that sat
// in the background shows the true time and ends the section at zero (a per-tick tally fell 10 minutes behind live).
// RR-475 · when the deadline passed while the page was hidden (the learner was away), nothing is submitted silently: on return an
// ask-first screen offers "See your results" (submit what was answered and end, as before) or "Start again".
import { useEffect, useRef, useState } from "react";
import { deadlineFrom, nowMs, secondsUntil } from "@/lib/celpip/countdown";

export const TIME_UP_EVENT = "celpip:time-up";

export function FullTestTimer({ secondsLeft, finish, restart }: { secondsLeft: number; finish: () => Promise<void>; restart?: () => Promise<void> }) {
  const [left, setLeft] = useState(secondsLeft);
  const [away, setAway] = useState(false);
  const [busy, setBusy] = useState(false);
  const fired = useRef(false);
  const deadlineRef = useRef(0);
  const hiddenRef = useRef<{ from: number | null; lastSpan: { from: number; to: number } | null }>({ from: null, lastSpan: null });
  useEffect(() => {
    const deadline = deadlineFrom(secondsLeft, nowMs());
    deadlineRef.current = deadline;
    const sync = () => setLeft(secondsUntil(deadline, nowMs()));
    const t = setInterval(sync, 1000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, [secondsLeft]);
  // RR-475 · remember when the page was hidden, so a zero reached while away is recognised on return
  useEffect(() => {
    const h = hiddenRef.current;
    if (document.hidden) h.from = nowMs();
    const onVis = () => {
      const now = nowMs();
      if (document.hidden) h.from = now;
      else if (h.from !== null) { h.lastSpan = { from: h.from, to: now }; h.from = null; }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  useEffect(() => {
    if (left > 0 || fired.current) return;
    fired.current = true;
    const h = hiddenRef.current, d = deadlineRef.current;
    const wasAway = document.hidden || (h.lastSpan !== null && h.lastSpan.from < d && h.lastSpan.to >= d);
    if (wasAway) {
      setAway(true); // shown once, when the zero is first seen
      return;
    }
    window.dispatchEvent(new Event(TIME_UP_EVENT));
    const t = setTimeout(() => { void finish(); }, 2500);
    return () => clearTimeout(t);
  }, [left, finish]);
  const seeResults = () => {
    setBusy(true);
    window.dispatchEvent(new Event(TIME_UP_EVENT));
    setTimeout(() => { void finish(); }, 2500);
  };
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  return (
    <>
      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${left <= 300 ? "bg-almi-coral/20 text-almi-coral-text" : "bg-almi-bg-peach text-almi-text-muted"}`} data-full-test-timer={left}>
        {left > 0 ? `Time left ${mm}:${ss}` : "Time is up"}
      </span>
      {away && (
        <div role="dialog" aria-modal="true" aria-labelledby="away-title" className="fixed inset-0 z-50 flex items-center justify-center bg-almi-ink/40 p-4" data-away="">
          <div className="max-w-md rounded-2xl border border-almi-coral/40 bg-almi-paper p-6 shadow-xl">
            <p id="away-title" className="text-base font-semibold text-almi-ink">Time ran out while you were away.</p>
            <p className="mt-1 text-sm text-almi-text">
              On the real test the clock does not stop. Nothing was submitted for you: see your results with the answers you gave, or start again.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={seeResults} disabled={busy} className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-almi-coral px-6 py-3 text-sm font-semibold text-almi-ink hover:bg-almi-coral-deep disabled:opacity-60">
                {busy ? "Submitting…" : "See your results"}
              </button>
              {restart && (
                <button type="button" onClick={() => { setBusy(true); void restart(); }} disabled={busy} className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-almi-ink/15 bg-almi-paper px-6 py-3 text-sm font-semibold text-almi-ink hover:border-almi-coral disabled:opacity-60">
                  Start again
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
