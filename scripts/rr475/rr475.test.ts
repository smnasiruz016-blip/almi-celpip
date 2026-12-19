// RR-475 (helper B) proofs, offline: no database, no network, no key. npm run verify:rr475-learner
import assert from "node:assert/strict";
import { createPathProbe } from "../../src/components/auth-probe";
import {
  OFFICIAL_LEVEL_TO_CLB,
  clbForCelpipLevel,
  estimateLevelLabel,
  fractionToEstimate,
  CELPIP_LEVEL_MIN,
  CELPIP_LEVEL_MAX,
} from "../../src/lib/celpip/scale";
import { countBank, publishable, type BankRow } from "../../src/lib/celpip/bank-counts";
import {
  buildStudyPlan, skillWeights, phaseOf, currentEstimates, skillTrend, SETS_PER_WEEK, type Plan, type Estimates,
} from "../../src/lib/celpip/study-plan";
import { LESSONS } from "../../src/lib/celpip/lessons";
import { CelpipTaskType as CELPIP_TASK_TYPES } from "@prisma/client";
import { existsSync } from "node:fs";

let n = 0;
const failures: string[] = [];
const pending: Promise<void>[] = [];
const proof = (name: string, f: () => void | Promise<void>) => {
  const done = (err?: unknown) => {
    if (err) { failures.push(name); console.log(`✗ ${name}\n    ${err instanceof Error ? err.message : String(err)}`); }
    else { n++; console.log(`✓ ${name}`); }
  };
  try {
    const r = f();
    if (r instanceof Promise) pending.push(r.then(() => done(), done));
    else done();
  } catch (e) { done(e); }
};

// ── 1. the scale ────────────────────────────────────────────────────────────
proof("the scale runs 0–12", () => { assert.equal(CELPIP_LEVEL_MIN, 0); assert.equal(CELPIP_LEVEL_MAX, 12); });
proof("levels 3–12 map to the same CLB", () => { for (let l = 3; l <= 12; l++) assert.equal(clbForCelpipLevel(l), `CLB ${l}`); });
proof("level 2 is CLB 1–2; levels 1 and 0 have no CLB", () => {
  assert.equal(clbForCelpipLevel(2), "CLB 1–2");
  assert.equal(clbForCelpipLevel(1), null);
  assert.equal(clbForCelpipLevel(0), null);
  assert.equal(clbForCelpipLevel(13), null);
});
proof("the official table has exactly the 13 levels 12..0", () => assert.deepEqual(OFFICIAL_LEVEL_TO_CLB.map((r) => r.level), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]));
proof("the numbers learners get are unchanged (bucket midpoints)", () => {
  // fraction → [lo, hi, shown], exactly as before RR-475
  const cases: [number, number, number, number][] = [
    [0, 1, 3, 2], [0.3, 3, 5, 4], [0.5, 4, 6, 5], [0.6, 5, 7, 6], [0.72, 6, 8, 7],
    [0.82, 7, 9, 8], [0.9, 8, 10, 9], [0.95, 9, 11, 10], [1, 10, 12, 11],
  ];
  for (const [f, lo, hi, clb] of cases) assert.deepEqual(fractionToEstimate(f), { lo, hi, clb }, `fraction ${f}`);
});
proof("the shown number is worded as an estimated CELPIP level with its CLB", () => {
  assert.equal(estimateLevelLabel(8), "Estimated CELPIP level 8 (= CLB 8)");
  assert.equal(estimateLevelLabel(2), "Estimated CELPIP level 2 (= CLB 1–2)");
  assert.equal(estimateLevelLabel(1), "Estimated CELPIP level 1 (= not enough to assess)");
});

// ── 2. the per-path sign-in probe ───────────────────────────────────────────
proof("one path asks /api/me once, however many components ask", async () => {
  let calls = 0;
  const ask = createPathProbe(async () => { calls++; return false; });
  await Promise.all([ask("/"), ask("/"), ask("/")]);
  assert.equal(calls, 1);
});
proof("after a form sign-in (a client navigation to a new path) the probe asks again and says signed in", async () => {
  let signedIn = false, calls = 0;
  const ask = createPathProbe(async () => { calls++; return signedIn; });
  assert.equal(await ask("/login"), false); // the login page: signed out
  signedIn = true; // the server action sets the cookie and redirects (client-side) to /account
  assert.equal(await ask("/account"), true, "the old per-page-load cache kept saying signed out here");
  assert.equal(calls, 2);
});
proof("coming back to a path asks again (after sign-out too)", async () => {
  let signedIn = true, calls = 0;
  const ask = createPathProbe(async () => { calls++; return signedIn; });
  assert.equal(await ask("/practice"), true);
  signedIn = false;
  assert.equal(await ask("/"), false);
  assert.equal(calls, 2);
});

// ── 3. the published bank counts are computed from rows ────────────────────
type Row = BankRow;
const q = (k: number) => ({ questions: Array.from({ length: k }, (_, i) => ({ id: `q${i}` })) });
const full = (test: string, skill: "L" | "R", part: number, parts: number, k: number) => ({ ...q(k), fullTest: { test, skill, part, parts, title: test } });
const bank: Row[] = [
  { subTest: "LISTENING", topicTag: "general", active: true, payload: q(5) },
  { subTest: "LISTENING", topicTag: "general", active: true, payload: q(6) },
  { subTest: "LISTENING", topicTag: "general", active: false, payload: q(8) }, // inactive: not counted
  { subTest: "READING", topicTag: "general", active: true, payload: q(11) },
  { subTest: "WRITING", topicTag: "general", active: true, payload: { situation: "x" } },
  { subTest: "WRITING", topicTag: "general", active: true, payload: { topic: "y" } },
  { subTest: "SPEAKING", topicTag: "general", active: true, payload: { taskPrompt: "z" } },
  // a whole two-part Listening test, a Reading test missing part 2, a Listening test whose part 2 is inactive
  { subTest: "LISTENING", topicTag: "full-test", active: true, payload: full("L1", "L", 1, 2, 8) },
  { subTest: "LISTENING", topicTag: "full-test", active: true, payload: full("L1", "L", 2, 2, 5) },
  { subTest: "READING", topicTag: "full-test", active: true, payload: full("R1", "R", 1, 2, 11) },
  { subTest: "LISTENING", topicTag: "full-test", active: true, payload: full("L2", "L", 1, 2, 8) },
  { subTest: "LISTENING", topicTag: "full-test", active: false, payload: full("L2", "L", 2, 2, 5) },
];
proof("active items are counted per skill; inactive ones are not", () => {
  const c = countBank(bank);
  assert.deepEqual(c.items, { LISTENING: 5, READING: 2, WRITING: 2, SPEAKING: 1 });
  assert.equal(c.writingTasks, 2);
  assert.equal(c.speakingTasks, 1);
});
proof("Listening and Reading questions are the questions inside the active items", () => {
  const c = countBank(bank);
  assert.equal(c.listeningQuestions, 5 + 6 + 8 + 5 + 8);
  assert.equal(c.readingQuestions, 11 + 11);
});
proof("a full test counts only when whole and active", () => {
  const c = countBank(bank);
  assert.equal(c.fullListeningTests, 1, "L1 whole; L2 has an inactive part");
  assert.equal(c.fullReadingTests, 0, "R1 is missing part 2");
});
proof("adding an item changes the count (nothing is typed by hand)", () => {
  const more = [...bank, { subTest: "SPEAKING" as const, topicTag: "general", active: true, payload: {} }];
  assert.equal(countBank(more).speakingTasks, countBank(bank).speakingTasks + 1);
});
proof("an empty read is not published (no zero shown when the database answers nothing)", () => {
  assert.equal(publishable(countBank([])), false);
  assert.equal(publishable(null), false);
  assert.equal(publishable(countBank(bank)), true);
});

// ── 4. the study plan rules ─────────────────────────────────────────────────
const base = { targetClb: 9, testDate: "2027-02-13", today: "2026-12-19", version: "GENERAL" as const, estimates: {} };
const okPlan = (p: Plan) => { if (!p.ok) throw new Error(p.error); return p; };
proof("R1 weeks left = days / 7 rounded up (56 days = 8 weeks, 57 = 9)", () => {
  const a = okPlan(buildStudyPlan(base));
  assert.equal(a.daysLeft, 56); assert.equal(a.weeksLeft, 8); assert.equal(a.weeks.length, 8);
  assert.equal(okPlan(buildStudyPlan({ ...base, testDate: "2027-02-14" })).weeksLeft, 9);
  assert.equal(okPlan(buildStudyPlan({ ...base, testDate: "2026-12-20" })).weeksLeft, 1);
});
proof("R1 a test date today or earlier, a bad date or a target outside 4–12 is refused", () => {
  assert.equal(buildStudyPlan({ ...base, testDate: "2026-12-19" }).ok, false);
  assert.equal(buildStudyPlan({ ...base, testDate: "2026-12-01" }).ok, false);
  assert.equal(buildStudyPlan({ ...base, testDate: "soon" }).ok, false);
  assert.equal(buildStudyPlan({ ...base, targetClb: 3 }).ok, false);
  assert.equal(buildStudyPlan({ ...base, targetClb: 13 }).ok, false);
  assert.equal(buildStudyPlan({ ...base, targetClb: 4 }).ok, true);
  assert.equal(buildStudyPlan({ ...base, targetClb: 12 }).ok, true);
});
proof("R1 at most 52 weeks are planned, and they are the weeks right before the test", () => {
  const p = okPlan(buildStudyPlan({ ...base, testDate: "2028-12-19" }));
  assert.equal(p.planned, 52); assert.equal(p.weeks.length, 52);
  assert.equal(p.weeks[p.weeks.length - 1].week, p.weeksLeft);
  assert.equal(p.weeks[p.weeks.length - 1].phase, "Final week");
});
proof("R2 no attempts: every skill weighs the same", () => {
  const p = okPlan(buildStudyPlan(base));
  assert.equal(p.basis, "even");
  for (const s of p.skills) assert.equal(p.weights[s], 0.25);
  assert.deepEqual(p.weeks[0].sets, { LISTENING: 3, READING: 3, WRITING: 3, SPEAKING: 3 });
});
proof("R2 the weakest skill gets the most practice; a skill at target still gets some", () => {
  const p = okPlan(buildStudyPlan({ ...base, estimates: { LISTENING: 9, READING: 8, WRITING: 5, SPEAKING: 7 } }));
  assert.equal(p.basis, "attempts");
  // gaps 0,1,4,2 → raw 1,2,5,3 → 1/11, 2/11, 5/11, 3/11
  assert.ok(Math.abs((p.weights.WRITING ?? 0) - 5 / 11) < 1e-9);
  const sets = p.weeks[0].sets;
  assert.equal(Object.values(sets).reduce((a, b) => a + (b ?? 0), 0), SETS_PER_WEEK);
  assert.ok((sets.WRITING ?? 0) > (sets.SPEAKING ?? 0) && (sets.SPEAKING ?? 0) > (sets.READING ?? 0) && (sets.READING ?? 0) >= (sets.LISTENING ?? 0));
  assert.ok((sets.LISTENING ?? 0) >= 1, "at target still practises");
  assert.deepEqual(p.status.WRITING, { estimate: 5, gap: 4 });
  assert.deepEqual(p.status.LISTENING, { estimate: 9, gap: 0 });
});
proof("R2 a skill with no attempts gets the mean gap of the others", () => {
  const { weights } = skillWeights(["LISTENING", "READING", "WRITING", "SPEAKING"], 9, { LISTENING: 9, READING: 5 });
  // gaps 0 and 4, mean 2 → raw 1, 5, 3, 3 of 12
  assert.ok(Math.abs((weights.WRITING ?? 0) - 3 / 12) < 1e-9);
  assert.ok(Math.abs((weights.READING ?? 0) - 5 / 12) < 1e-9);
});
proof("R3 sets always add up to 12 with at least 1 per skill", () => {
  for (const est of [{}, { WRITING: 1 }, { LISTENING: 12, READING: 12, WRITING: 3, SPEAKING: 12 }] as Estimates[]) {
    const p = okPlan(buildStudyPlan({ ...base, targetClb: 12, estimates: est }));
    const s = p.weeks[0].sets;
    assert.equal(Object.values(s).reduce((a, b) => a + (b ?? 0), 0), SETS_PER_WEEK, JSON.stringify(est));
    for (const k of p.skills) assert.ok((s[k] ?? 0) >= 1);
  }
});
proof("R4 phases: build, then two weeks of test practice, then the final week", () => {
  const p = okPlan(buildStudyPlan(base));
  assert.deepEqual(p.weeks.map((w) => w.phase), ["Build", "Build", "Build", "Build", "Build", "Test practice", "Test practice", "Final week"]);
  assert.ok(p.weeks[7].extra.some((x) => /mock/.test(x)) && p.weeks[7].extra.some((x) => /Rest the day before/.test(x)));
  assert.ok(p.weeks[5].extra.some((x) => /full timed/.test(x)));
  assert.equal(phaseOf(1, 1), "Final week");
  assert.equal(phaseOf(1, 2), "Test practice");
});
proof("R4 LS plans Listening and Speaking only, with full Listening tests", () => {
  const p = okPlan(buildStudyPlan({ ...base, version: "LS", estimates: { READING: 3 } }));
  assert.deepEqual(p.skills, ["LISTENING", "SPEAKING"]);
  assert.equal(p.basis, "even", "a Reading estimate does not count for LS");
  assert.ok(p.weeks.filter((w) => w.phase === "Test practice").every((w) => w.extra.some((x) => /Listening test/.test(x))));
  assert.ok(p.daily.every((d) => d.skill === null || d.skill === "LISTENING" || d.skill === "SPEAKING"));
});
proof("R5 daily 10 minutes: 6 practice days and 1 rest day; heavier skills get more days; every skill at least one", () => {
  const p = okPlan(buildStudyPlan({ ...base, estimates: { LISTENING: 9, READING: 9, WRITING: 4, SPEAKING: 9 } }));
  assert.equal(p.daily.length, 7);
  assert.equal(p.daily[6].skill, null);
  const days = (s: string) => p.daily.filter((d) => d.skill === s).length;
  assert.ok(days("WRITING") >= 2 && days("WRITING") > days("LISTENING"));
  for (const s of p.skills) assert.ok(days(s) >= 1, s);
  for (let i = 1; i < 6; i++) assert.notEqual(p.daily[i].skill, p.daily[i - 1].skill, "no skill on two days in a row when avoidable");
});
proof("current estimate per skill: mean of the last 5 scored attempts, through the site's buckets", () => {
  const at = (d: number) => new Date(Date.UTC(2026, 11, d));
  const est = currentEstimates([
    { subTest: "READING", pointsEarned: 0, pointsMax: 10, submittedAt: at(1) }, // the oldest, dropped (6th)
    ...[2, 3, 4, 5, 6].map((d) => ({ subTest: "READING" as const, pointsEarned: 9, pointsMax: 10, submittedAt: at(d) })),
  ]);
  assert.equal(est.READING, fractionToEstimate(0.9).clb);
  assert.equal(est.LISTENING, null);
});
proof("R6 trend: up, down, steady, and too few", () => {
  const at = (d: number) => new Date(Date.UTC(2026, 11, d));
  const seq = (fr: number[]) => fr.map((f, i) => ({ subTest: "SPEAKING" as const, pointsEarned: Math.round(f * 100), pointsMax: 100, submittedAt: at(i + 1) }));
  assert.equal(skillTrend(seq([0.3, 0.3, 0.3, 0.9, 0.9, 0.9]), "SPEAKING").direction, "up");
  assert.equal(skillTrend(seq([0.9, 0.9, 0.9, 0.3, 0.3, 0.3]), "SPEAKING").direction, "down");
  assert.equal(skillTrend(seq([0.6, 0.6, 0.6, 0.6]), "SPEAKING").direction, "steady");
  assert.equal(skillTrend(seq([0.6, 0.6, 0.9]), "SPEAKING").direction, "too few");
  assert.deepEqual(skillTrend(seq([0.3, 0.9]), "SPEAKING").points, [4, 9]);
});

// ── 5. lessons cover every task ─────────────────────────────────────────────
proof("a lesson for every task: Listening 1–6, Reading 1–4, Writing 1–2, Speaking 1–8", () => {
  assert.equal(LESSONS.length, Object.keys(CELPIP_TASK_TYPES).length);
  const parts = LESSONS.map((l) => l.part);
  for (let i = 1; i <= 6; i++) assert.ok(parts.includes(`Listening Part ${i}`));
  for (let i = 1; i <= 4; i++) assert.ok(parts.includes(`Reading Part ${i}`));
  for (let i = 1; i <= 2; i++) assert.ok(parts.includes(`Writing Task ${i}`));
  for (let i = 1; i <= 8; i++) assert.ok(parts.includes(`Speaking Task ${i}`));
  for (const l of LESSONS) {
    assert.ok(l.structure.length >= 3 && l.timing.length >= 1 && l.mistakes.length >= 2, l.part);
    assert.ok(existsSync(`content/learn/${l.article}.md`), `${l.part}: /learn/${l.article} exists`);
  }
});
proof("Speaking and Writing lesson timings match the official times", () => {
  const f = (t: string) => LESSONS.find((l) => l.taskType === t)!.format;
  assert.match(f("SPEAKING_ADVICE"), /30 seconds to prepare, 90 seconds to speak/);
  assert.match(f("SPEAKING_OPINIONS"), /30 seconds to prepare, 90 seconds to speak/);
  for (const t of ["SPEAKING_PERSONAL_EXPERIENCE", "SPEAKING_DESCRIBE_SCENE", "SPEAKING_PREDICTIONS", "SPEAKING_UNUSUAL_SITUATION"]) assert.match(f(t), /30 seconds to prepare, 60 seconds to speak/);
  assert.match(f("SPEAKING_DIFFICULT_SITUATION"), /60 seconds to prepare, 60 seconds to speak/);
  assert.match(f("SPEAKING_COMPARE_PERSUADE"), /60 seconds to choose.*60 seconds to prepare, then 60 seconds to speak/);
  assert.match(f("WRITING_EMAIL"), /27 minutes, 150–200 words/);
  assert.match(f("WRITING_SURVEY"), /26 minutes, 150–200 words/);
});

// ── end ─────────────────────────────────────────────────────────────────────
void (async () => {
  await Promise.all(pending);
  console.log(failures.length ? `RR-475 learner: ${failures.length} FAILED, ${n} passed` : `RR-475 learner: ${n} proofs pass`);
  process.exit(failures.length ? 1 : 0);
})();
