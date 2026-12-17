// RR-452 · offline proofs for the AlmiCELPIP mock clock and the item picker (no database, no network).
//   npx tsx scripts/rr452/rr452.test.ts
import assert from "node:assert/strict";
import type { CelpipSubTest } from "@prisma/client";
import { MOCK_SECTION_MINUTES, sectionStart, sectionSecondsLeft, nextSectionStep, mockMinutes } from "../../src/lib/celpip/mock-clock";
import { chooseItem } from "../../src/lib/celpip/pick";

let passed = 0, failed = 0;
const t = (name: string, fn: () => void) => {
  try { fn(); passed++; console.log(`  PASS  ${name}`); }
  catch (e) { failed++; process.exitCode = 1; console.log(`  FAIL  ${name}\n        ${String((e as Error).message).split("\n")[0]}`); }
};
const T0 = 1_800_000_000_000;
const at = (subTest: CelpipSubTest, ms: number) => ({ subTest, startedAt: new Date(ms) });
const GENERAL: CelpipSubTest[] = [...Array(6).fill("LISTENING"), ...Array(4).fill("READING"), ...Array(2).fill("WRITING"), ...Array(8).fill("SPEAKING")];
const LS: CelpipSubTest[] = [...Array(6).fill("LISTENING"), ...Array(8).fill("SPEAKING")];

t("stated minutes: Listening 30, Reading 20, Writing 53, Speaking 25", () => {
  assert.deepEqual({ ...MOCK_SECTION_MINUTES }, { LISTENING: 30, READING: 20, WRITING: 53, SPEAKING: 25 });
  assert.equal(mockMinutes(GENERAL), 128);
  assert.equal(mockMinutes(LS), 55);
});
t("a section starts at its FIRST attempt, not its latest", () => {
  assert.equal(sectionStart([at("READING", T0 + 5000), at("READING", T0), at("LISTENING", T0 - 9e6)], "READING"), T0);
  assert.equal(sectionStart([at("LISTENING", T0)], "READING"), null);
});
t("the clock counts down from the minutes and stops at zero", () => {
  const a = [at("READING", T0)];
  assert.equal(sectionSecondsLeft(a, "READING", T0), 20 * 60);
  assert.equal(sectionSecondsLeft(a, "READING", T0 + 20 * 60_000 - 500), 1);
  assert.equal(sectionSecondsLeft(a, "READING", T0 + 20 * 60_000), 0);
  assert.equal(sectionSecondsLeft(a, "READING", T0 + 99 * 60_000), 0);
  assert.equal(sectionSecondsLeft(a, "WRITING", T0), null);
});
t("time-up in Listening jumps to the first Reading step (GENERAL) / the first Speaking step (LS)", () => {
  assert.equal(nextSectionStep(GENERAL, 2), 6);
  assert.equal(nextSectionStep(LS, 0), 6);
});
t("time-up in the last skill ends the mock", () => {
  assert.equal(nextSectionStep(GENERAL, 15), GENERAL.length);
});
const items = [
  { id: "c1", difficulty: "CORE" }, { id: "c2", difficulty: "CORE" }, { id: "f1", difficulty: "FOUNDATION" }, { id: "s1", difficulty: "STRETCH" },
];
t("a never-done item at the wanted difficulty comes first", () => {
  for (let i = 0; i < 50; i++) assert.equal(chooseItem(items, { difficulty: "CORE", exclude: new Set(), seen: new Set(["c1"]) }, () => i / 50), "c2");
});
t("a never-done item at another difficulty beats a done item at the wanted one", () => {
  for (let i = 0; i < 50; i++) assert.notEqual(chooseItem(items, { difficulty: "CORE", exclude: new Set(), seen: new Set(["c1", "c2"]) }, () => i / 50)?.startsWith("c"), true);
});
t("only when every item is done does it repeat (and never one already in this session while others exist)", () => {
  const seen = new Set(items.map((i) => i.id));
  for (let i = 0; i < 50; i++) assert.ok(["c2"].includes(chooseItem(items, { difficulty: "CORE", exclude: new Set(["c1"]), seen }, () => i / 50)!));
});
t("everything excluded and done → still serves an item; empty bank → null", () => {
  const all = new Set(items.map((i) => i.id));
  assert.ok(chooseItem(items, { difficulty: "CORE", exclude: all, seen: all }, () => 0.5));
  assert.equal(chooseItem([], { difficulty: "CORE", exclude: new Set(), seen: new Set() }), null);
});

console.log(`\n${passed} passed, ${failed} failed`);
