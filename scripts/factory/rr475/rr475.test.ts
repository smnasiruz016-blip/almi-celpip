// RR-475 · offline tests (no database, no network): the note split, the stored row shapes, and the create-only write against a fake
// database and a fake web server (refusals, creates only, per-row readback).   npx tsx scripts/factory/rr475/rr475.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitNote3, packRows, clipsOf, diagramBody, storedRow, spokenText, type Row } from "../../../src/lib/factory/rr475/build";
import { heardLines, oneLetterOff } from "../../../src/lib/factory/rr418/listen-check";
import { readLR, readWS, readManifest } from "../../../src/lib/factory/rr475/inputs";
import { countWords } from "../../../src/lib/factory/rr475/gate";
import { run, assetsOf, servedProblems } from "./apply-rr475";

const lr = readLR(), ws = readWS();
const rows = packRows(lr, ws, readManifest());

test("listen check: a homophone does not let a later word pull the line away; a one-letter name variant is heard; a missing line still fails", () => {
  const tr = "I'm not against it but let's be realistic. It sounds wonderful but we'd need to justify for plane tickets in August plus a rental car plus hotels every night. " +
    "The road trip comes to about eleven thousand dollars and the cottage is around four thousand five hundred for two weeks, four days less driving.";
  const line = { speaker: "Dad", text: "I'm not against it, but let's be realistic. It sounds wonderful, but we'd need to justify. Four plane tickets in August, plus a rental car, plus hotels every night." };
  assert.deepEqual(heardLines([line], tr).heard, [true]);
  assert.equal(oneLetterOff("sinita", "sunita"), true);
  assert.equal(oneLetterOff("cat", "cut"), false, "short words are never forgiven");
  assert.equal(oneLetterOff("sinata", "sunita"), false, "two letters off is not heard");
  assert.deepEqual(heardLines([{ speaker: "Host", text: "Sunita, do you agree?" }], "Sinita, do you agree?").heard, [true]);
  assert.deepEqual(heardLines([{ speaker: "Dad", text: "The ferry leaves at noon from the harbour terminal." }], tr).heard, [false], "a line that is not in the clip still fails");
});

test("a dashed digit code is spoken digit by digit; a range or a hyphenated word is said as written", () => {
  assert.equal(spokenText("Sure, it's 4-4-8-1-7."), "Sure, it's 4, 4, 8, 1, 7.");
  assert.equal(spokenText("open 2-3 May, a 3-day trip"), "open 2-3 May, a 3-day trip");
});

test("note 3 is split only where every clause belongs to one criterion", () => {
  assert.deepEqual(splitNote3("Natural, accurate delivery; within time."), { readability: "Natural, accurate delivery.", task: "Within time." });
  assert.deepEqual(splitNote3("Several tense and form errors, but the polite tone fits a supervisor and the length is within range."), { readability: "Several tense and form errors.", task: "The polite tone fits a supervisor and the length is within range." });
  assert.equal(splitNote3("Organized and polite. Within the limit."), null, "a clause that is both stays whole");
  assert.equal(splitNote3("Reassuring and humorous in equal measure."), null, "a clause that is neither stays whole");
});

test("the word rule: a word contains a letter or a digit", () => {
  assert.equal(countWords("Hello — world , 2026 !"), 3);
  assert.equal(countWords("  "), 0);
  assert.equal(countWords("e-mail don't 9:15"), 3);
});

test("rows: 8 + 8 full tests numbered after RR-418, the pack's W/S items, the new payload fields", () => {
  assert.equal(rows.length, 210);
  const L = rows.filter((r) => r.subTest === "LISTENING"), R = rows.filter((r) => r.subTest === "READING");
  assert.deepEqual([...new Set(L.map((r) => (r.payload.fullTest as { test: string }).test))], ["L6", "L7", "L8", "L9", "L10", "L11", "L12", "L13"]);
  assert.deepEqual([...new Set(R.map((r) => (r.payload.fullTest as { test: string }).test))], ["R6", "R7", "R8", "R9", "R10", "R11", "R12", "R13"]);
  for (const r of [...L, ...R]) assert.equal(r.topicTag, "full-test", "full tests stay out of practice and the mock");
  const p1 = L.find((r) => r.taskType === "LISTENING_PROBLEM_SOLVING")!;
  assert.equal((p1.payload.sections as unknown[]).length, 3);
  assert.equal(p1.audioUrl, null);
  const p5 = L.find((r) => r.taskType === "LISTENING_DISCUSSION")!;
  const scene = p5.payload.scene as { text: string; imageUrl: string };
  assert.match(scene.imageUrl, /^\/images\/rr475\/listening\/CL-T01-P5\.svg$/);
  assert.doesNotMatch(scene.text, /VIDEO PART/);
  const d = R.find((r) => r.taskType === "READING_DIAGRAM")!;
  const dp = (d.payload.passages as { kind: string; imageUrl?: string; body: string }[]).find((p) => p.kind === "DIAGRAM")!;
  assert.match(dp.imageUrl!, /CR-T01-P2\.svg$/);
  assert.match(dp.body, /^\| Vehicle \| Best for/m, "the table text stays as the picture's text alternative");
  for (const q of d.payload.questions as { kind: string; passage?: string }[]) if (q.kind === "mcq") assert.equal(q.passage, "t1", "Part 2's questions point at the diagram");
  const t5 = rows.find((r) => r.taskType === "SPEAKING_COMPARE_PERSUADE")!;
  for (const k of ["part1", "part2", "thirdOption", "chooseSeconds", "prepSeconds", "speakSeconds"]) assert.ok(k in t5.payload, k);
  const t3 = rows.find((r) => r.taskType === "SPEAKING_DESCRIBE_SCENE")!;
  assert.match(String(t3.payload.imageUrl), /\/images\/rr475\/speaking\/CS3-N01\.svg$/);
  assert.ok(String(t3.payload.imageAlt).length > 40);
  assert.ok(!("key" in storedRow(t3)), "the pack id is never stored");
});

test("the Listening transcript keeps every line with its speaker, and every clip is a section or a part", () => {
  const p1 = rows.find((r) => r.taskType === "LISTENING_PROBLEM_SOLVING")!;
  const said = lr.listening[0].parts[0].sections.flatMap((s) => s.turns.map((t) => `${t.speaker}: ${t.text}`));
  for (const l of said) assert.ok(String(p1.payload.audioScript).includes(l));
  assert.equal(clipsOf(lr).length, 8 * (3 + 5));
});

test("diagram body is a table the composer draws", () => {
  const b = diagramBody({ label: "DIAGRAM", title: "T", columns: ["A", "B"], rows: [["1", "2"]], notes: ["n"], words: 0 });
  assert.equal(b, "T\n| A | B |\n| 1 | 2 |\nNotes: n");
});

// ───────────────────────── the write, against fakes ─────────────────────────
type Rec = Record<string, unknown> & { id: string; taskType: string; title: string };
function fakeDb(seed: Rec[]) {
  const data: Rec[] = seed.map((r) => ({ ...r }));
  let n = 0;
  const pick = (r: Rec, sel?: Record<string, boolean>) => (sel ? Object.fromEntries(Object.keys(sel).map((k) => [k, structuredClone(r[k])])) : structuredClone(r));
  const match = (r: Rec, where?: { OR?: { taskType: string; title: string }[] }) => !where?.OR || where.OR.some((w) => w.taskType === r.taskType && w.title === r.title);
  const celpipItem = {
    findMany: async (a: { select?: Record<string, boolean>; where?: { OR?: { taskType: string; title: string }[] } } = {}) => data.filter((r) => match(r, a.where)).map((r) => pick(r, a.select)),
    createMany: async ({ data: rows }: { data: Rec[] }) => { for (const r of rows) data.push({ ...structuredClone(r), id: `fake${++n}` }); return { count: rows.length }; },
    update: async () => { throw new Error("the write must never UPDATE"); },
    delete: async () => { throw new Error("the write must never DELETE"); },
    deleteMany: async () => { throw new Error("the write must never DELETE"); },
  };
  const db = { celpipItem, $transaction: async (fn: (tx: unknown) => Promise<void>) => fn({ celpipItem }), $disconnect: async () => {} };
  return { db: db as never, data };
}
const served = (body: (url: string) => Uint8Array | null): typeof fetch => (async (u: string | URL) => {
  const url = String(u).replace(/^https?:\/\/[^/]+/, "");
  const b = body(url);
  return b ? new Response(b as unknown as BodyInit) : new Response("nf", { status: 404 });
}) as typeof fetch;
const fromRepo = served((url) => { try { return readFileSync(`public${url}`); } catch { return null; } });
const quiet = async <T>(fn: () => Promise<T>) => { const log = console.log; const out: string[] = []; console.log = (...a: unknown[]) => { out.push(a.join(" ")); }; try { return { v: await fn(), out }; } finally { console.log = log; } };
const allActive = () => rows.every((r) => r.active);

test("the write refuses without both flags, and a dry run writes nothing", async () => {
  const { db, data } = fakeDb([]);
  const a = await quiet(() => run(db, { write: false, yes: false, fetcher: fromRepo }));
  assert.equal(a.v, 0); assert.equal(data.length, 0);
  const b = await quiet(() => run(db, { write: true, yes: false, fetcher: fromRepo }));
  assert.equal(b.v, 1); assert.equal(data.length, 0);
  assert.ok(b.out.some((l) => /needs both --write and --yes-insert/.test(l)));
});

test("the write refuses when the site does not serve the committed clips and pictures", async () => {
  const { db, data } = fakeDb([]);
  const r = await quiet(() => run(db, { write: true, yes: true, fetcher: served(() => null) }));
  assert.equal(r.v, 1); assert.equal(data.length, 0);
  assert.ok(r.out.some((l) => /NOT WRITTEN/.test(l)));
  const wrong = await servedProblems(rows.slice(0, 1).concat(rows.filter((x) => x.taskType === "READING_DIAGRAM").slice(0, 1)), "https://x", served(() => new Uint8Array([1, 2, 3])));
  assert.ok(wrong.some((w) => /served bytes differ/.test(w)));
});

test("creates only, leaves a live row with the same key as it is, and reads every row back", { skip: !allActive() && "the audio is not all rendered and checked yet" }, async () => {
  const live = { ...(storedRow(rows[100]) as unknown as Rec), id: "live1", prompt: "the live one" } as Rec;
  const { db, data } = fakeDb([live]);
  const r = await quiet(() => run(db, { write: true, yes: true, fetcher: fromRepo }));
  assert.equal(r.v, 1, "a taken key refuses the whole write");
  assert.equal(data.length, 1);
  const clean = fakeDb([]);
  const w = await quiet(() => run(clean.db, { write: true, yes: true, fetcher: fromRepo }));
  assert.equal(w.v, 0, w.out.join("\n"));
  assert.equal(clean.data.length, 210);
  assert.ok(w.out.some((l) => /Readback: 210 of 210 identical/.test(l)));
  const again = await quiet(() => run(clean.db, { write: true, yes: true, fetcher: fromRepo }));
  assert.equal(clean.data.length, 210, "a second run creates nothing");
  assert.ok(again.out.some((l) => /already there 210/.test(l)));
});

test("every asset a row points to is listed for the served check", () => {
  const urls = assetsOf(rows as Row[]).map((a) => a.url);
  assert.equal(urls.filter((u) => u.startsWith("/audio/rr475/")).length, 64);
  assert.equal(urls.filter((u) => u.startsWith("/images/rr475/")).length, 30 + 8 + 8);
});
