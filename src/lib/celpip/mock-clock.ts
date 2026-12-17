// RR-452 · the real countdown in the full mock (GENERAL and LS). Pure (no database), so the proofs run it offline.
//
// Each skill of the mock is a section with its own clock. The clock starts when the section's first attempt is created and runs for
// MOCK_SECTION_MINUTES of that skill. At zero the open part submits what the learner has (the "celpip:time-up" event, as in the full
// Listening/Reading tests), and the section ends: its Listening/Reading parts not done are marked with no answers, its Writing/Speaking
// tasks not done are left unscored (no AI is called for them), and the mock moves to the next skill.
//
// The minutes are AlmiCELPIP's, for THIS mock (one practice item per part, not the 38-question sections of the real test), and they are
// stated on the mock page: Listening 30, Reading 20, Writing 53 (27 + 26, the real test's two tasks), Speaking 25 (the 8 tasks with
// their own prep/speak caps, plus the time the AI feedback between tasks takes).
import type { CelpipSubTest } from "@prisma/client";

export const MOCK_SECTION_MINUTES: Readonly<Record<CelpipSubTest, number>> = Object.freeze({ LISTENING: 30, READING: 20, WRITING: 53, SPEAKING: 25 });

type Att = { subTest: CelpipSubTest; startedAt: Date };

/** epoch ms the section of `subTest` started: its first attempt in the session (null = not started) */
export function sectionStart(attempts: Att[], subTest: CelpipSubTest): number | null {
  let min: number | null = null;
  for (const a of attempts) if (a.subTest === subTest && (min === null || a.startedAt.getTime() < min)) min = a.startedAt.getTime();
  return min;
}

/** whole seconds left on the clock of `subTest` (never below 0); null when the section has not started */
export function sectionSecondsLeft(attempts: Att[], subTest: CelpipSubTest, nowMs: number): number | null {
  const start = sectionStart(attempts, subTest);
  if (start === null) return null;
  return Math.max(0, Math.ceil((start + MOCK_SECTION_MINUTES[subTest] * 60_000 - nowMs) / 1000));
}

/** the first step after `current` that belongs to another skill (planSkills[i] = the skill of plan step i); planSkills.length = none */
export function nextSectionStep(planSkills: CelpipSubTest[], current: number): number {
  const sec = planSkills[current];
  for (let k = current + 1; k < planSkills.length; k++) if (planSkills[k] !== sec) return k;
  return planSkills.length;
}

/** total stated minutes of a mock plan (shown on the mock page) */
export function mockMinutes(planSkills: CelpipSubTest[]): number {
  return [...new Set(planSkills)].reduce((s, k) => s + MOCK_SECTION_MINUTES[k], 0);
}
