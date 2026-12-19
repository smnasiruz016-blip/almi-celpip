// RR-475 gap 4 · the study plan: rules only, no AI, pure (scripts/rr475 tests every rule).
//
// Inputs: a target CLB (4–12), a test date, the CELPIP version, and the learner's current estimate per skill (from
// their scored attempts, if any). Output: days and weeks left, a weight per skill (weakest skill = most practice;
// even when there are no attempts), a week-by-week plan, and a daily 10-minute set. Also the per-skill trend.
//
// The rules, in one place:
//   R1 weeks left = days to the test / 7, rounded up; the date must be after today; at most 52 weeks are planned.
//   R2 weight per skill = (target − estimate, never below 0) + 1. A skill with no attempts gets the mean gap of the
//      skills that have them. No attempts at all → every skill weighs the same.
//   R3 12 focused practice sets a week, split by weight (largest remainder), at least 1 per skill.
//   R4 the last week is the final week (one timed mock early, light practice, rest the day before); the two weeks
//      before it are test practice (one full timed test a week); every earlier week builds skills.
//   R5 the daily 10-minute set: 6 days a week, the skill for each day chosen by smooth weighted round robin (a
//      heavier skill gets more days, every skill gets at least one), day 7 is rest.
//   R6 trend per skill: at least 4 scored attempts; the mean of the last 3 against the mean of the 3 before; a change
//      of half a level or more is up or down, anything less is steady.

import type { CelpipSubTest, CelpipVersion } from "@prisma/client";
import { fractionToEstimate } from "@/lib/celpip/scale";

export const TARGET_MIN = 4;
export const TARGET_MAX = 12;
export const SETS_PER_WEEK = 12;
export const MAX_WEEKS = 52;
export const ALL_SKILLS: readonly CelpipSubTest[] = ["LISTENING", "READING", "WRITING", "SPEAKING"];

export const skillsFor = (version: CelpipVersion): CelpipSubTest[] =>
  version === "LS" ? ["LISTENING", "SPEAKING"] : [...ALL_SKILLS];

export type Estimates = Partial<Record<CelpipSubTest, number | null>>;

export type PlanInput = {
  targetClb: number;
  testDate: string; // YYYY-MM-DD
  today: string; // YYYY-MM-DD
  version: CelpipVersion;
  estimates: Estimates;
};

export type WeekPlan = {
  week: number;
  starts: string; // YYYY-MM-DD
  phase: "Build" | "Test practice" | "Final week";
  sets: Partial<Record<CelpipSubTest, number>>;
  extra: string[];
};

export type DailyItem = { day: number; skill: CelpipSubTest | null; activity: string };

export type Plan =
  | {
      ok: true;
      daysLeft: number;
      weeksLeft: number;
      planned: number;
      basis: "attempts" | "even";
      skills: CelpipSubTest[];
      weights: Partial<Record<CelpipSubTest, number>>;
      status: Partial<Record<CelpipSubTest, { estimate: number | null; gap: number | null }>>;
      weeks: WeekPlan[];
      daily: DailyItem[];
    }
  | { ok: false; error: string };

const DAY_MS = 86_400_000;
const parseDay = (s: string): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isNaN(t) ? null : t;
};
const fmtDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** R2 */
export function skillWeights(skills: CelpipSubTest[], targetClb: number, estimates: Estimates) {
  const gaps = new Map<CelpipSubTest, number>();
  for (const s of skills) {
    const e = estimates[s];
    if (typeof e === "number") gaps.set(s, Math.max(0, targetClb - e));
  }
  const basis: "attempts" | "even" = gaps.size > 0 ? "attempts" : "even";
  const meanGap = gaps.size ? [...gaps.values()].reduce((a, b) => a + b, 0) / gaps.size : 0;
  const raw = skills.map((s) => (gaps.has(s) ? gaps.get(s)! : meanGap) + 1);
  const total = raw.reduce((a, b) => a + b, 0);
  const weights: Partial<Record<CelpipSubTest, number>> = {};
  skills.forEach((s, i) => (weights[s] = raw[i] / total));
  return { basis, weights };
}

/** R3: split `total` sets by weight, largest remainder, at least 1 each. */
export function splitSets(skills: CelpipSubTest[], weights: Partial<Record<CelpipSubTest, number>>, total = SETS_PER_WEEK) {
  const spare = total - skills.length;
  const exact = skills.map((s) => (weights[s] ?? 0) * spare);
  const base = exact.map((x) => Math.floor(x));
  let left = spare - base.reduce((a, b) => a + b, 0);
  const order = skills.map((_, i) => i).sort((a, b) => exact[b] - base[b] - (exact[a] - base[a]) || a - b);
  for (const i of order) {
    if (left <= 0) break;
    base[i]++;
    left--;
  }
  const out: Partial<Record<CelpipSubTest, number>> = {};
  skills.forEach((s, i) => (out[s] = base[i] + 1));
  return out;
}

const DAILY_ACTIVITY: Record<CelpipSubTest, string> = {
  LISTENING: "One Listening part (about 5–7 minutes), then read the reason for every answer you missed.",
  READING: "One Reading part against the clock, about a minute per question, then check the ones you missed.",
  WRITING: "Plan one Writing task in 3 minutes, write its first paragraph, then check the tone and the points covered.",
  SPEAKING: "Two Speaking tasks back to back with the real preparation and speaking times.",
};
export const REST_DAY = "Rest, or reread one strategy lesson for your weakest task.";

/** R5 */
export function dailySet(skills: CelpipSubTest[], weights: Partial<Record<CelpipSubTest, number>>): DailyItem[] {
  // every skill gets one day first (heaviest first), then the remaining days go by smooth weighted round robin
  const byWeight = [...skills].sort((a, b) => (weights[b] ?? 0) - (weights[a] ?? 0));
  const picks: CelpipSubTest[] = byWeight.slice(0, 6);
  const current = new Map<CelpipSubTest, number>(skills.map((s) => [s, 0]));
  while (picks.length < 6) {
    for (const s of skills) current.set(s, current.get(s)! + (weights[s] ?? 0));
    const best = [...skills].sort((a, b) => current.get(b)! - current.get(a)!)[0];
    current.set(best, current.get(best)! - 1);
    picks.push(best);
  }
  // spread the days so one skill does not sit on three days in a row
  const spread = interleave(picks);
  const days: DailyItem[] = spread.map((s, i) => ({ day: i + 1, skill: s, activity: DAILY_ACTIVITY[s] }));
  days.push({ day: 7, skill: null, activity: REST_DAY });
  return days;
}

function interleave(picks: CelpipSubTest[]): CelpipSubTest[] {
  const counts = new Map<CelpipSubTest, number>();
  for (const p of picks) counts.set(p, (counts.get(p) ?? 0) + 1);
  const out: CelpipSubTest[] = [];
  while (out.length < picks.length) {
    const prev = out[out.length - 1];
    const next = [...counts.entries()]
      .filter(([s, c]) => c > 0 && s !== prev)
      .sort((a, b) => b[1] - a[1] || picks.indexOf(a[0]) - picks.indexOf(b[0]))[0]
      ?? [...counts.entries()].find(([, c]) => c > 0)!;
    out.push(next[0]);
    counts.set(next[0], next[1] - 1);
  }
  return out;
}

/** R4 */
export function phaseOf(week: number, weeksLeft: number): WeekPlan["phase"] {
  if (week === weeksLeft) return "Final week";
  if (week > weeksLeft - 3) return "Test practice";
  return "Build";
}

function extrasFor(phase: WeekPlan["phase"], week: number, version: CelpipVersion, weakest: CelpipSubTest): string[] {
  if (phase === "Final week")
    return ["Take one timed mock early in the week.", "Light practice only after it; review your notes.", "Rest the day before the test."];
  if (phase === "Test practice") {
    const full = version === "LS" || week % 2 === 1 ? "a full timed Listening test" : "a full timed Reading test";
    return [`Take ${full} under real timing.`, "Practise Writing and Speaking with the real timers."];
  }
  return [`Read the strategy lessons for your ${weakest.toLowerCase()} tasks.`, "Review the reasons for every answer you missed."];
}

export function buildStudyPlan(input: PlanInput): Plan {
  const { targetClb, version } = input;
  if (!Number.isInteger(targetClb) || targetClb < TARGET_MIN || targetClb > TARGET_MAX)
    return { ok: false, error: `Choose a target CLB from ${TARGET_MIN} to ${TARGET_MAX}.` };
  const t0 = parseDay(input.today);
  const t1 = parseDay(input.testDate);
  if (t0 === null || t1 === null) return { ok: false, error: "Enter your test date." };
  const daysLeft = Math.round((t1 - t0) / DAY_MS);
  if (daysLeft < 1) return { ok: false, error: "Choose a test date after today." };
  const weeksLeft = Math.ceil(daysLeft / 7);
  const planned = Math.min(weeksLeft, MAX_WEEKS);

  const skills = skillsFor(version);
  const { basis, weights } = skillWeights(skills, targetClb, input.estimates);
  const weakest = [...skills].sort((a, b) => (weights[b] ?? 0) - (weights[a] ?? 0))[0];
  const sets = splitSets(skills, weights);
  const status: Partial<Record<CelpipSubTest, { estimate: number | null; gap: number | null }>> = {};
  for (const s of skills) {
    const e = input.estimates[s];
    status[s] = typeof e === "number" ? { estimate: e, gap: Math.max(0, targetClb - e) } : { estimate: null, gap: null };
  }

  // planned weeks count back from the test, so the final weeks are always the ones shown
  const first = weeksLeft - planned + 1;
  const weeks: WeekPlan[] = [];
  for (let w = first; w <= weeksLeft; w++) {
    const phase = phaseOf(w, weeksLeft);
    weeks.push({
      week: w,
      starts: fmtDay(t0 + (w - 1) * 7 * DAY_MS),
      phase,
      sets: phase === "Final week" ? splitSets(skills, weights, skills.length * 2) : sets,
      extra: extrasFor(phase, w, version, weakest),
    });
  }
  return { ok: true, daysLeft, weeksLeft, planned, basis, skills, weights, status, weeks, daily: dailySet(skills, weights) };
}

// ── from attempts ───────────────────────────────────────────────────────────

export type ScoredAttempt = { subTest: CelpipSubTest; pointsEarned: number; pointsMax: number; submittedAt: Date | string | null };

const fractionOf = (a: ScoredAttempt) => (a.pointsMax ? a.pointsEarned / a.pointsMax : 0);
const timeOf = (a: ScoredAttempt) => (a.submittedAt ? new Date(a.submittedAt).getTime() : 0);

/** The current estimate per skill: the mean share of the last 5 scored attempts, through the same buckets as every
 *  other estimate on the site (scale.ts). null for a skill with no attempts. */
export function currentEstimates(attempts: readonly ScoredAttempt[]): Record<CelpipSubTest, number | null> {
  const out: Record<CelpipSubTest, number | null> = { LISTENING: null, READING: null, WRITING: null, SPEAKING: null };
  for (const s of ALL_SKILLS) {
    const last = attempts.filter((a) => a.subTest === s).sort((a, b) => timeOf(b) - timeOf(a)).slice(0, 5);
    if (last.length) out[s] = fractionToEstimate(last.reduce((sum, a) => sum + fractionOf(a), 0) / last.length).clb;
  }
  return out;
}

export type Trend = { direction: "up" | "down" | "steady" | "too few"; points: number[]; recent: number | null; earlier: number | null };

/** R6 */
export function skillTrend(attempts: readonly ScoredAttempt[], skill: CelpipSubTest): Trend {
  const points = attempts
    .filter((a) => a.subTest === skill)
    .sort((a, b) => timeOf(a) - timeOf(b))
    .map((a) => fractionToEstimate(fractionOf(a)).clb);
  if (points.length < 4) return { direction: "too few", points, recent: null, earlier: null };
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const recent = mean(points.slice(-3));
  const earlier = mean(points.slice(-6, -3));
  const d = recent - earlier;
  return { direction: d >= 0.5 ? "up" : d <= -0.5 ? "down" : "steady", points, recent, earlier };
}
