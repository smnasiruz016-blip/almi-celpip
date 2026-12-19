// RR-475 gate (19 Dec 2026): the CELPIP real-test interface and the review after submit. Pure node, offline (no install, no database,
// no network).   node scripts/gates/rr475-interface.mjs   →   GREEN or RED
//   node scripts/rr475/sabotage-interface.mjs            →   each injected fault must turn THIS gate RED for its own rule
// RED when:
//   R1 Speaking prep/speak are not deadline countdowns (or recording does not start at prep zero / stop at the speak limit), or a
//      count-up tally comes back;
//   R2 Listening can be replayed once sound has played (the retry is only for a load error before any sound);
//   R3 the Writing survey can be submitted without the Option A / B choice, or the choice does not reach the AI prompt;
//   R4 the word count is not the ONE shared rule (words.ts) in the client counter, writing.ts and speaking.ts;
//   R5 a submitted part of a test can be submitted again (the server does not lock parts the test has moved past);
//   R6 the transcript, the answer key or the "Why" can reach the browser before submit, or the review hides the correct option on
//      questions answered right;
//   R7 the "revised" answer is missing from either AI schema/prompt, or max_tokens has no room for it;
//   R8 an AI Writing/Speaking score is not labelled as an estimate;
//   R9 a clock that ran out while the learner was away submits silently instead of asking first.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (p) => (existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p), "utf8") : "");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
const fails = [];
const ok = (cond, id, msg) => { if (!cond) fails.push(`${id} ${msg}`); console.log(`  [${cond ? "PASS" : "FAIL"}] ${id} ${msg}`); };
/** the source of a function (from its name to the next top-level declaration) */
const fn = (src, name) => {
  const i = src.indexOf(name);
  if (i < 0) return "";
  const rest = src.slice(i + name.length);
  const j = rest.search(/\n(?:export )?(?:async )?(?:function|const|type) /);
  return name + (j < 0 ? rest : rest.slice(0, j));
};

const comp = strip(read("src/components/celpip/CelpipComposer.tsx"));
const route = strip(read("src/app/api/celpip/submit/route.ts"));
const writing = strip(read("src/lib/celpip/tasks/writing.ts"));
const speaking = strip(read("src/lib/celpip/tasks/speaking.ts"));
const words = strip(read("src/lib/celpip/words.ts"));
const once = strip(read("src/lib/celpip/audio-once.ts"));
const payload = strip(read("src/lib/celpip/client-payload.ts"));
const result = read("src/components/celpip/CelpipResult.tsx");
const timer = strip(read("src/components/celpip/FullTestTimer.tsx"));
const page = strip(read("src/app/(app)/practice/session/[sessionId]/page.tsx"));

console.log("R1 · Speaking: deadline-based PREP then SPEAK, recording starts and stops by the clock");
const clock = fn(comp, "function useDeadlineClock(");
ok(/const deadline = deadlineFrom\(seconds, nowMs\(\)\);/.test(clock) && /secondsUntil\(deadline, now\)/.test(clock), "R1", "useDeadlineClock reads the time left from a deadline fixed at mount");
ok(/document\.addEventListener\("visibilitychange", tick\)/.test(clock), "R1", "useDeadlineClock re-syncs when the tab is shown again");
ok(/useDeadlineClock\(seconds, onZero\)/.test(fn(comp, "function PrepStage(")) && /useDeadlineClock\(seconds, onZero\)/.test(fn(comp, "function SpeakStage(")), "R1", "PrepStage and SpeakStage are both deadline clocks");
ok(/<PrepStage key="prep" seconds=\{prepSeconds\} onZero=\{onPrepZero\} \/>/.test(comp) && /<SpeakStage key="speak" seconds=\{speakSeconds\} onZero=\{\(away\) => stopRecording\(away\)\}/.test(comp), "R1", "the stages run from the task's prepSeconds / speakSeconds; the speak limit stops the recording");
ok(/function onPrepZero\(away: boolean\) \{[\s\S]{0,200}startRecording\(\);/.test(comp), "R1", "recording starts by itself when preparation reaches zero");
ok(/const prepSeconds = p\.prepSeconds/.test(comp) && /const speakSeconds = p\.speakSeconds/.test(comp), "R1", "prep and speak seconds come from the item");
ok(!/set\w+\(\(\w+\) => \w+ \+ 1\)/.test(comp) && !/set\w+\(\(\w+\) => Math\.max\(0, \w+ - 1\)\)/.test(comp), "R1", "no countdown or recorder timer counts per tick");
ok(/<ChooseScreen text=\{p\.part1!\} seconds=\{p\.chooseSeconds!\}/.test(comp) && !/startRecording|MediaRecorder/.test(fn(comp, "function ChooseScreen(")), "R1", "Task 5 keeps the choose screen, with no recording on it");

console.log("R2 · Listening plays once: no replay after any sound");
ok(/case "playing":\s*if \(event === "ended"\) return "done";\s*if \(event === "error"\) return "stopped";/.test(once), "R2", "an error after sound started ends in \"stopped\" (no replay)");
ok(/export const canPress = \(s: OnceState\): boolean => s === "idle" \|\| s === "failed";/.test(once), "R2", "Play can be pressed only before any sound (idle, or a load failure)");
ok(/default:\s*return state;/.test(once), "R2", "done and stopped are final");
ok(/if \(!canPress\(stateRef\.current\)\) return;/.test(comp) && /disabled=\{!canPress\(state\)\}/.test(comp), "R2", "the player and its button obey canPress");
ok(/store\.set\(storageKey, "1"\)/.test(comp) && /if \(store\.get\(storageKey\) && stateRef\.current === "idle"\)/.test(comp), "R2", "a started clip is remembered, so a reload cannot replay it");
ok(!/"Retry"/.test(comp) && !/state === "error"/.test(comp), "R2", "the old Retry-after-any-error button is gone");

console.log("R3 · Writing survey: the Option A / B choice is required and sent to the AI");
ok(/return r\.choice !== "A" && r\.choice !== "B" && r\.timedOut !== true;/.test(writing), "R3", "surveyChoiceMissing: no A/B choice and not a time-up submit");
const gateAt = route.indexOf("aiGate(");
const choiceAt = route.indexOf("surveyChoiceMissing(attempt.taskType, responseValue)");
ok(choiceAt > 0 && gateAt > 0 && choiceAt < gateAt, "R3", "the route refuses a survey without a choice BEFORE any AI call or free use");
ok(/if \(isSurvey && !choice\) \{ setNeedChoice\(true\); return; \}/.test(comp) && /data-survey-choice/.test(comp), "R3", "the composer has the choice control and will not submit without it");
ok(/THE CANDIDATE CHOSE: Option \$\{response\.choice\}/.test(writing), "R3", "the choice is in the AI prompt");

console.log("R4 · one word rule (letter or digit) for the counter and the server");
ok(/new RegExp\("\[\\\\p\{L\}\\\\p\{N\}\]", "u"\)/.test(words) && /export function countWords\(/.test(words), "R4", "words.ts: a word must contain a letter or a digit");
for (const [name, src] of [["writing.ts", writing], ["speaking.ts", speaking]]) {
  ok(/import \{ countWords \} from "@\/lib\/celpip\/words";/.test(src) && /countWords\(response\.(text|transcript)\)/.test(src) && !/split\(\/\\s\+\/\)\.length/.test(src), "R4", `${name} counts with countWords`);
}
ok(/const words = countWords\(text\);/.test(comp) && !/split\(\/\\s\+\/\)\.length/.test(comp), "R4", "the live counter uses countWords");

console.log("R5 · a submitted part is locked (server)");
ok(/attempt\.session && \(attempt\.session\.status === "COMPLETED" \|\| attempt\.sessionStep !== attempt\.session\.currentStep\)/.test(route) && /locked: true[\s\S]{0,140}status: 409/.test(route), "R5", "the route refuses a part the test has moved past, or any part of a finished test");
ok(/if \(attempt\.status === "SCORED"\) \{\s*return NextResponse\.json\(\{ ok: true, alreadyScored: true \}\);/.test(route), "R5", "a scored part is never scored again");
ok(route.indexOf("locked: true") > 0 && route.indexOf("locked: true") < route.indexOf("handler.run("), "R5", "the lock is checked before scoring");

console.log("R6 · nothing of the answer reaches the browser before submit; the review shows every correct option");
const lr = payload.slice(payload.indexOf("export function sanitizePayload"), payload.indexOf("// Writing (Email/Survey)"));
ok(lr.length > 0 && !/audioScript|\.answer\b|explanation|\.\.\.p\b|\.\.\.payload\b|\.\.\.q\b|\.\.\.s\b/.test(lr), "R6", "Listening/Reading payloads are an allowlist: no audioScript, answer, explanation or spread");
ok(/scene: \{ text: str\(s\.text\), imageUrl: str\(s\.imageUrl\), imageAlt: str\(s\.imageAlt\) \}/.test(payload), "R6", "Part 5's scene crosses field by field");
ok(!/transcriptOf|@\/lib\/celpip\/transcript"|audioScript/.test(comp) && !/^"use client"/.test(result.trimStart()), "R6", "the transcript is built only in the server-rendered result, never in the composer");
ok(/<ListeningTranscript item=\{item\} \/>/.test(result) && /function ListeningTranscript\(/.test(result), "R6", "the result shows the transcript after submit");
ok(/Correct answer: <span/.test(result) && !/\{!r\.ok && \(\s*<p[^>]*>\s*Correct/.test(result), "R6", "the correct option is shown on every question");

console.log("R7 · the revised answer: both schemas, both prompts, room in max_tokens");
for (const [name, src] of [["writing.ts", writing], ["speaking.ts", speaking]]) {
  ok(/revised: z\.string\(\)/.test(src) && /"revised": string/.test(src), "R7", `${name}: "revised" is in the schema and the JSON the model must return`);
  const mt = Number((/max_tokens: (\d+)/.exec(src) ?? [])[1] ?? 0);
  ok(mt >= 1000 && (src.match(/messages\.create\(/g) ?? []).length === 1, "R7", `${name}: one AI call, max_tokens ${mt} (≥ 1000 leaves room for the rewrite)`);
}
ok(/Your answer, revised to about one level higher \(AI estimate\)/.test(result) && /<RevisedAnswer feedback=\{feedback\} \/>/.test(result), "R7", "the result shows the revised answer");

console.log("R8 · every AI score is labelled an estimate");
ok(/export const AI_ESTIMATE_LABEL = "Estimated by AI · not an official CELPIP score";/.test(result) && /\{isAi && \(\s*<p[^>]*data-ai-estimate/.test(result) && /const isAi = def\.scoringMode === "AI";/.test(result), "R8", "the result labels AI Writing/Speaking scores");

console.log("R9 · a clock that ran out while the learner was away asks first");
ok(/if \(wasAway\) \{\s*setAway\(true\);[^\n]*\n\s*return;\s*\}\s*window\.dispatchEvent\(new Event\(TIME_UP_EVENT\)\);/.test(timer), "R9", "FullTestTimer: away at zero → ask first, before any submit");
ok(/if \(fullExpired \|\| mockExpired\) \{/.test(page) && /Time ran out while you were away\./.test(page) && !/if \(full && session\.status !== "COMPLETED" && fullTestSecondsLeft\(session\) === 0\) \{\s*await finishFullTest/.test(page), "R9", "the session page asks first instead of ending an expired test or section on load");
ok(/if \(away\) \{ setStage\("away"\); return; \}/.test(comp) && /useState<"writing" \| "over" \| "away">\(secondsLeft === 0 \? "away" : "writing"\)/.test(comp), "R9", "Writing: away at zero (or a reload after it) → ask first");
ok(/if \(away\) \{ release\(\); setAwayWhy\("ran-out"\); setStage\("away"\); return; \}/.test(comp), "R9", "Speaking: away at prep zero → ask first, nothing recorded");

console.log(fails.length ? `\nRR-475 INTERFACE GATE RED (${fails.length})` : "\nRR-475 INTERFACE GATE GREEN");
process.exit(fails.length ? 1 : 0);
