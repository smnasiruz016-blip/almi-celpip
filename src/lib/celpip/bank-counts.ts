// RR-475 gap 1 · the bank counts we publish, computed from the stored items, never typed by hand. Pure: rows in,
// counts out, so scripts/rr475 can prove it without a database. The cached database read is bank-counts-server.ts.
//
// A full test counts only when it is WHOLE, the same rule listFullTests() (session.ts) uses to offer it: every
// part stored, parts 1..n in order, every part active. Rows here are active items only, so a test with an
// inactive part is short of parts and does not count.

import type { CelpipSubTest } from "@prisma/client";
import { FULL_TEST_TAG } from "@/lib/factory/rr418/full-tests";

export type BankRow = { subTest: CelpipSubTest; topicTag: string; active: boolean; payload: unknown };

export type BankCounts = {
  items: Record<CelpipSubTest, number>;
  listeningQuestions: number;
  readingQuestions: number;
  fullListeningTests: number;
  fullReadingTests: number;
  writingTasks: number;
  speakingTasks: number;
};

type FullMeta = { test: string; skill: "L" | "R"; part: number; parts: number };

const questionsOf = (payload: unknown): number => {
  const q = (payload as { questions?: unknown } | null)?.questions;
  return Array.isArray(q) ? q.length : 0;
};

const fullMetaOf = (payload: unknown): FullMeta | null => {
  const f = (payload as { fullTest?: Partial<FullMeta> } | null)?.fullTest;
  return f && typeof f.test === "string" && (f.skill === "L" || f.skill === "R") && typeof f.part === "number" && typeof f.parts === "number"
    ? (f as FullMeta)
    : null;
};

export function countBank(rows: readonly BankRow[]): BankCounts {
  const live = rows.filter((r) => r.active);
  const items: Record<CelpipSubTest, number> = { LISTENING: 0, READING: 0, WRITING: 0, SPEAKING: 0 };
  let listeningQuestions = 0;
  let readingQuestions = 0;
  const byTest = new Map<string, { meta: FullMeta }[]>();
  for (const r of live) {
    items[r.subTest]++;
    if (r.subTest === "LISTENING") listeningQuestions += questionsOf(r.payload);
    if (r.subTest === "READING") readingQuestions += questionsOf(r.payload);
    if (r.topicTag === FULL_TEST_TAG) {
      const m = fullMetaOf(r.payload);
      if (m) (byTest.get(m.test) ?? byTest.set(m.test, []).get(m.test)!).push({ meta: m });
    }
  }
  let fullListeningTests = 0;
  let fullReadingTests = 0;
  for (const parts of byTest.values()) {
    parts.sort((a, b) => a.meta.part - b.meta.part);
    const whole = parts.length === parts[0].meta.parts && parts.every((p, i) => p.meta.part === i + 1);
    if (!whole) continue;
    if (parts[0].meta.skill === "L") fullListeningTests++;
    else fullReadingTests++;
  }
  return {
    items,
    listeningQuestions,
    readingQuestions,
    fullListeningTests,
    fullReadingTests,
    writingTasks: items.WRITING,
    speakingTasks: items.SPEAKING,
  };
}

/** A read that found no items at all is treated as a failed read: we show nothing rather than a zero. */
export function publishable(c: BankCounts | null): c is BankCounts {
  return !!c && c.items.LISTENING + c.items.READING + c.items.WRITING + c.items.SPEAKING > 0;
}
