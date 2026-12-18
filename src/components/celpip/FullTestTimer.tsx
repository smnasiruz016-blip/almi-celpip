"use client";
// RR-418 · the full test's countdown (the official window). At zero it tells the open part to submit what has been answered
// (event "celpip:time-up"), then ends the test on the server: every part not reached is marked with no answers.
// RR-457 · the time left is read from a fixed deadline on every tick and whenever the tab is shown again, so a tab that sat
// in the background shows the true time and ends the section at zero (a per-tick tally fell 10 minutes behind live).
import { useEffect, useRef, useState } from "react";
import { deadlineFrom, nowMs, secondsUntil } from "@/lib/celpip/countdown";

export const TIME_UP_EVENT = "celpip:time-up";

export function FullTestTimer({ secondsLeft, finish }: { secondsLeft: number; finish: () => Promise<void> }) {
  const [left, setLeft] = useState(secondsLeft);
  const fired = useRef(false);
  useEffect(() => {
    const deadline = deadlineFrom(secondsLeft, nowMs());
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
  useEffect(() => {
    if (left > 0 || fired.current) return;
    fired.current = true;
    window.dispatchEvent(new Event(TIME_UP_EVENT));
    const t = setTimeout(() => { void finish(); }, 2500);
    return () => clearTimeout(t);
  }, [left, finish]);
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${left <= 300 ? "bg-almi-coral/20 text-almi-coral-text" : "bg-almi-bg-peach text-almi-text-muted"}`} data-full-test-timer={left}>
      {left > 0 ? `Time left ${mm}:${ss}` : "Time is up"}
    </span>
  );
}
