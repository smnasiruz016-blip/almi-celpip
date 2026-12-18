// RR-457 · a countdown is a deadline, not a tally of ticks.
// Browsers slow timers in a hidden tab (Chrome: about once a minute after five minutes in the background), so a clock
// that subtracts one per tick falls behind the real time: seen live on 18 Dec 2026, 16 minutes into a mock the Listening
// clock still showed 24:05. The time left is therefore always read from the deadline, never counted down.

/** The wall clock, kept out of render (react-hooks/purity). */
export function nowMs(): number {
  return Date.now();
}

/** The deadline for a clock that has `secondsLeft` seconds to run, measured from `fromMs`. */
export function deadlineFrom(secondsLeft: number, fromMs: number): number {
  return fromMs + Math.max(0, secondsLeft) * 1000;
}

/** Whole seconds left until `deadlineMs` at `atMs` (never below zero; a part second counts as a second). */
export function secondsUntil(deadlineMs: number, atMs: number): number {
  return Math.max(0, Math.ceil((deadlineMs - atMs) / 1000));
}
