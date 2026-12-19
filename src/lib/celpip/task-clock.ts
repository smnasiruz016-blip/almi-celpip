// RR-475 · the clock of a single timed task (official times, specs §4: Writing Task 1 = 27 min, Task 2 = 26 min). Pure, so the proofs
// run offline. The deadline is the attempt's server startedAt + the task's minutes, so it survives a reload: the page computes the
// seconds left on the server and the client turns them into a deadline (RR-457: never a per-tick tally).
import type { CelpipTaskType } from "@prisma/client";

export const WRITING_TASK_MINUTES: Readonly<Partial<Record<CelpipTaskType, number>>> = Object.freeze({ WRITING_EMAIL: 27, WRITING_SURVEY: 26 });

/** whole seconds left on a timed task's clock (never below 0); null when the task type has no task clock */
export function taskSecondsLeft(taskType: CelpipTaskType, startedAt: Date, nowMs: number): number | null {
  const min = WRITING_TASK_MINUTES[taskType];
  if (!min) return null;
  return Math.max(0, Math.ceil((startedAt.getTime() + min * 60_000 - nowMs) / 1000));
}
