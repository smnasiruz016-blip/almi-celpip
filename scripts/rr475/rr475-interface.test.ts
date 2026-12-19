// RR-475 proofs (offline: no database, no network, no key): the shared word rule, the Speaking delivery maths, the play-once audio,
// the Listening transcript split and the Writing task clock.   npx tsx scripts/rr475/rr475-interface.test.ts
import assert from "node:assert/strict";
import { countWords, wordsOf } from "../../src/lib/celpip/words";
import { countFillers, createPauseTracker, deliveryMetrics, rmsOf } from "../../src/lib/celpip/delivery";
import { canPress, onceNext, wasHeard, type OnceEvent, type OnceState } from "../../src/lib/celpip/audio-once";
import { transcriptLines, transcriptOf } from "../../src/lib/celpip/transcript";
import { taskSecondsLeft } from "../../src/lib/celpip/task-clock";

let pass = 0, fail = 0;
const proof = (name: string, f: () => void) => {
  try { f(); pass++; console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name} — ${(e as Error).message.split("\n")[0]}`); }
};

console.log("1 · the word rule (one util for the counter, writing.ts and speaking.ts)");
proof("plain words are counted", () => assert.equal(countWords("I would choose Option A."), 5));
proof("empty and blank text is 0 words", () => { assert.equal(countWords(""), 0); assert.equal(countWords("   \n\t "), 0); });
proof("a lone dash, bullet or emoji is not a word", () => assert.equal(countWords("First — second • third 🙂 - ..."), 3));
proof("a digit is enough: 3, 9:30 and $50 are words", () => assert.equal(countWords("3 buses at 9:30 cost $50"), 6));
proof("hyphenated and apostrophe words count once", () => assert.equal(countWords("well-being isn't easy"), 3));
proof("letters in other scripts count", () => assert.equal(countWords("café naïve 東京"), 3));
proof("newlines and many spaces separate words", () => assert.deepEqual(wordsOf("Dear Sam,\n\nThanks   a lot"), ["Dear", "Sam,", "Thanks", "a", "lot"]));

console.log("2 · delivery maths (wpm, longest pause, fillers, % time used)");
proof("wpm = words per minute of the speaking span", () => {
  const t = Array.from({ length: 120 }, () => "word").join(" ");
  assert.equal(deliveryMetrics({ transcript: t, speakSeconds: 90, durationSec: 60, spokeUntilSec: 60 }).wpm, 120);
});
proof("wpm uses the time up to the last speech, not trailing silence", () => {
  const t = Array.from({ length: 60 }, () => "word").join(" ");
  const m = deliveryMetrics({ transcript: t, speakSeconds: 60, durationSec: 60, spokeUntilSec: 30 });
  assert.equal(m.wpm, 120);
  assert.equal(m.timeUsedPct, 50);
});
proof("% time used is capped at 100 and the duration at the task limit", () => {
  const m = deliveryMetrics({ transcript: "a b c", speakSeconds: 60, durationSec: 75 });
  assert.equal(m.timeUsedPct, 100);
  assert.equal(m.durationSec, 60);
});
proof("no recording (typed answer): wpm, pause and % are null, words and fillers still counted", () => {
  const m = deliveryMetrics({ transcript: "um I think so", speakSeconds: 60 });
  assert.equal(m.wpm, null); assert.equal(m.longestPauseSec, null); assert.equal(m.timeUsedPct, null);
  assert.equal(m.words, 4); assert.equal(m.fillers, 1);
});
proof("a recording under 5 s gives no wpm", () => assert.equal(deliveryMetrics({ transcript: "hello there", speakSeconds: 60, durationSec: 3 }).wpm, null));
proof("garbage from the browser (negative, NaN) is ignored", () => {
  const m = deliveryMetrics({ transcript: "a", speakSeconds: 60, durationSec: -4, longestPauseSec: Number.NaN });
  assert.equal(m.durationSec, null); assert.equal(m.longestPauseSec, null);
});
proof("the longest pause is capped at the recording length and rounded to 0.1 s", () => {
  assert.equal(deliveryMetrics({ transcript: "a", speakSeconds: 60, durationSec: 20, longestPauseSec: 3.04 }).longestPauseSec, 3);
  assert.equal(deliveryMetrics({ transcript: "a", speakSeconds: 60, durationSec: 20, longestPauseSec: 45 }).longestPauseSec, 20);
});
proof("fillers: um, uh, er, ah, you know, I mean are counted", () => {
  const f = countFillers("Um, I think, uh, we should go. You know, er, it's ah fine. I mean it.");
  assert.equal(f.total, 6);
  assert.equal(f.byFiller["you know"], 1); assert.equal(f.byFiller["i mean"], 1);
});
proof('fillers: "like" only when set off by commas or doubled', () => {
  assert.equal(countFillers("I like apples and it looks like rain").total, 0);
  assert.equal(countFillers("It was, like, really far").total, 1);
  assert.equal(countFillers("and like like everyone came").total, 1);
});
proof('fillers: "kind of" / "sort of" not counted after what/a/this', () => {
  assert.equal(countFillers("What kind of job is it? A sort of tool.").total, 0);
  assert.equal(countFillers("It was kind of hard and sort of long").total, 2);
});
proof("pause tracker: the longest quiet stretch BETWEEN speech; leading and trailing quiet are not pauses", () => {
  const p = createPauseTracker(0.1);
  const seq: [number, number][] = [[0, 0], [1000, 0], [2000, 0.5], [3000, 0.5], [3500, 0], [5000, 0], [5600, 0.4], [6000, 0.4], [7000, 0], [9000, 0.3], [9500, 0], [20000, 0]];
  for (const [t, r] of seq) p.push(r, t);
  const r = p.result();
  assert.equal(r.longestPauseSec, 2.1); // 3500 → 5600
  assert.equal(r.spokeUntilSec, 9); // last speech at 9000 ms from the first reading
});
proof("pause tracker: silence only gives 0 and 0", () => { const p = createPauseTracker(); p.push(0, 0); p.push(0, 5000); assert.deepEqual(p.result(), { longestPauseSec: 0, spokeUntilSec: 0 }); });
proof("rms of a buffer", () => { assert.equal(rmsOf([]), 0); assert.equal(rmsOf([0.5, -0.5, 0.5, -0.5]), 0.5); });

console.log("3 · Listening plays once (no replay)");
const run = (events: OnceEvent[], from: OnceState = "idle") => events.reduce(onceNext, from);
proof("idle → press → sound → ended = done, and done cannot be pressed", () => { const s = run(["press", "sound", "ended"]); assert.equal(s, "done"); assert.equal(canPress(s), false); });
proof("a load error BEFORE any sound allows a retry", () => { const s = run(["press", "error"]); assert.equal(s, "failed"); assert.equal(canPress(s), true); assert.equal(run(["press"], s), "loading"); });
proof("an error AFTER sound started gives no replay, ever", () => {
  const s = run(["press", "sound", "error"]);
  assert.equal(s, "stopped"); assert.equal(canPress(s), false);
  assert.equal(run(["press", "press", "sound", "ended"], s), "stopped");
});
proof("a second press while loading or playing does nothing", () => { assert.equal(run(["press", "press"]), "loading"); assert.equal(run(["press", "sound", "press"]), "playing"); });
proof("once heard, questions may show (playing, done, stopped); not before", () => {
  assert.deepEqual((["idle", "loading", "failed", "playing", "done", "stopped"] as OnceState[]).map(wasHeard), [false, false, false, true, true, true]);
});

console.log("4 · the transcript (after submit only)");
proof("one run of text is split by speaker name", () => {
  assert.deepEqual(transcriptLines("Customer: Hi there. Rep: Hello, how can I help? Customer: My sofa.", ["Customer", "Rep"]), [
    { speaker: "Customer", text: "Hi there." }, { speaker: "Rep", text: "Hello, how can I help?" }, { speaker: "Customer", text: "My sofa." },
  ]);
});
proof("one line per turn keeps each speaker on their line; text without a name has no speaker", () => {
  assert.deepEqual(transcriptLines("Narrator intro.\nGreg: Good morning.\nNadia: Hi Greg.", ["Greg", "Nadia"]), [
    { speaker: null, text: "Narrator intro." }, { speaker: "Greg", text: "Good morning." }, { speaker: "Nadia", text: "Hi Greg." },
  ]);
});
proof("Part 1: the three sections get their own headings", () => {
  const t = transcriptOf({ audioScript: "A: one\nB: two\n\nA: three\n\nB: four", speakers: [{ role: "A" }, { role: "B" }], sections: [{ label: "Section 1" }, { label: "Section 2" }, { label: "Section 3" }] });
  assert.deepEqual(t.map((s) => s.label), ["Section 1", "Section 2", "Section 3"]);
  assert.equal(t[0].lines.length, 2);
});
proof("no script → no transcript", () => assert.deepEqual(transcriptOf({ questions: [] }), []));

console.log("5 · Writing task clock (27 / 26 min, from the server's startedAt)");
const T0 = new Date(1_766_000_000_000);
proof("Task 1 has 27:00 at the start, Task 2 26:00", () => { assert.equal(taskSecondsLeft("WRITING_EMAIL", T0, T0.getTime()), 27 * 60); assert.equal(taskSecondsLeft("WRITING_SURVEY", T0, T0.getTime()), 26 * 60); });
proof("after a reload 10 minutes later it shows 17:00 (deadline survives)", () => assert.equal(taskSecondsLeft("WRITING_EMAIL", T0, T0.getTime() + 600_000), 17 * 60));
proof("past the deadline it reads 0, never negative", () => assert.equal(taskSecondsLeft("WRITING_SURVEY", T0, T0.getTime() + 3_600_000), 0));
proof("non-Writing tasks have no task clock", () => assert.equal(taskSecondsLeft("READING_DIAGRAM", T0, T0.getTime()), null));

console.log(`\nRR-475 interface: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
