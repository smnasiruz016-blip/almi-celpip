// RR-475 · the 2026-12 CELPIP content pack as stored rows. Pure: the packs (sha-pinned copies in src/content/factory/rr475/) and the audio
// manifest go in; CelpipItem rows, model answers, audio jobs and diagram pictures come out. Nothing here touches a database or the network.
//   · 8 full Listening tests → L6–L13 and 8 full Reading tests → R6–R13 (L1–L5 and R1–R5 are RR-418's, already live): one item per part,
//     topicTag "full-test", the same payload shape RR-418 stores, plus payload.scene (Listening Part 5) and a diagram picture (Reading Part 2);
//   · 50 Writing and 80 Speaking items for the practice bank, with their models at CELPIP 11–12 / 9 / 7 / 5 (model-answers.json).
// A Listening part is stored INACTIVE until every clip of it was rendered from THIS script and passed its listen check, so a test with a
// missing or wrong clip is never offered (session.ts listFullTests).
import { createHash } from "node:crypto";
import { FULL_TEST_TAG, L_TASK, PARAGRAPH_OPTIONS, R_TASK, OFFICIAL } from "../rr418/full-tests";

export const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

// ───────────────────────── pack types (only what is read) ─────────────────────────
export type PackOption = { id: string; text: string };
export type PackQ = { id: string; type: "mcq" | "blank" | "paragraph"; section: string; stem: string; options: PackOption[]; answer: string; reason: string; evidence?: string };
export type PackTurn = { speaker: string; voice: string; text: string };
export type PackLSection = { label: string; turns: PackTurn[]; words: number; est_seconds: number };
export type PackRSection = { label: string; text?: string; title?: string; columns?: string[]; rows?: string[][]; notes?: string[]; words: number };
export type PackLPart = { id: string; part: number; official_name: string; title: string; difficulty: string; discipline: string; question_count: number; intro: string; speakers: Record<string, { gender: string; accent: string; voice: string }>; video_part?: boolean; video_context?: string; sections: PackLSection[]; questions: PackQ[] };
export type PackRPart = { id: string; part: number; official_name: string; title: string; difficulty: string; discipline: string; question_count: number; intro: string; sections: PackRSection[]; questions: PackQ[] };
export type PackLR = { listening: { id: string; parts: PackLPart[] }[]; reading: { id: string; parts: PackRPart[] }[] };

type Notes = Record<string, string>;
type WsModel = { text?: string; transcript?: string; notes: Notes; word_count: number; chosen_option?: string; rater_flags_deliberate_errors?: string[] };
export type WsLevel = "11-12" | "9" | "7" | "5";
export const WS_LEVELS: WsLevel[] = ["11-12", "9", "7", "5"];
type WsBase = { id: string; title: string; discipline: string; difficulty: string; models: Record<WsLevel, WsModel> };
export type WEmail = WsBase & { time_minutes: number; word_limit: { min: number; max: number }; prompt: { situation: string; instruction: string; bullets: string[] } };
export type WSurvey = WsBase & { time_minutes: number; word_limit: { min: number; max: number }; prompt: { survey_intro: string; option_a: string; option_b: string; instruction: string } };
export type Scene = { setting: string; time_and_weather?: string; composition?: Record<string, string>; people?: string[]; key_objects?: string[] };
export type Picture = { subject: string; setting: string; details_to_draw: string[] };
type Choice = { name: string; details: Record<string, string> };
export type SItem = WsBase & {
  prompt?: string; prep_seconds: number; speak_seconds: number; selection_seconds?: number;
  model_word_range_by_level: Record<WsLevel, { min: number; max: number }>;
  scene?: Scene; prediction_cues?: string[]; picture?: Picture;
  screen1?: string; screen2?: string; option_a?: Choice; option_b?: Choice; option_c?: Choice;
  situation?: string; option_1?: string; option_2?: string; instruction?: string;
};
export type PackWS = { writing: { task1_email: WEmail[]; task2_survey: WSurvey[] }; speaking: Record<string, SItem[]> };

// ───────────────────────── stored rows ─────────────────────────
export type Row = {
  key: string; // the pack id (CL-T01-P1, CW1-N01, …): never stored, used for reports and the gate
  subTest: "LISTENING" | "READING" | "WRITING" | "SPEAKING"; taskType: string; title: string; prompt: string; payload: Record<string, unknown>;
  difficulty: "FOUNDATION" | "CORE" | "STRETCH"; topicTag: string; active: boolean; audioUrl: string | null; audioDurationSec: number | null;
  guidanceNote: string | null; timeLimitSeconds: number;
};
/** the row as stored (no key, no audit fields) */
export const storedRow = ({ key: _key, ...r }: Row) => r;

/** the first new test numbers: RR-418 stored L1–L5 and R1–R5 */
export const FIRST_TEST = 6;
export const testIdOf = (skill: "L" | "R", i: number) => `${skill}${FIRST_TEST + i}`;
const testTitle = (skill: "L" | "R", i: number) => `Full ${skill === "L" ? "Listening" : "Reading"} Test ${FIRST_TEST + i}`;
const difficultyOf = (d: string): Row["difficulty"] => (d === "C1" || d === "C2" ? "STRETCH" : "CORE");

// ───────────────────────── audio clips ─────────────────────────
export const CLIP_DIR = "public/audio/rr475";
export type Clip = { key: string; test: string; part: number; section: number | null; partId: string; lines: PackTurn[]; text: string; url: string; file: string };
/** the text a clip says, speaker by speaker: what its scriptSha is taken of */
export const clipText = (lines: PackTurn[]) => lines.map((l) => `${l.speaker} (${l.voice}): ${spokenText(l.text)}`).join("\n");
/** RR-475: what the voice is given to say. The free voice reads a dashed digit code ("4-4-8-1-7") as "four dash four dash …"
 *  (heard by the listen check), so a code is spoken digit by digit with short pauses ("4, 4, 8, 1, 7"). The transcript a learner
 *  sees keeps the pack's text. Every other line is said exactly as written. */
export const spokenText = (t: string) => t.replace(/\b\d(?:-\d){2,}\b/g, (m) => m.split("-").join(", "));

export function clipsOf(lr: PackLR): Clip[] {
  const out: Clip[] = [];
  lr.listening.forEach((t, ti) => {
    const tid = testIdOf("L", ti);
    for (const p of t.parts) {
      const many = p.sections.length > 1;
      p.sections.forEach((s, si) => {
        const key = many ? `${tid}-P${p.part}-S${si + 1}` : `${tid}-P${p.part}`;
        out.push({ key, test: tid, part: p.part, section: many ? si + 1 : null, partId: p.id, lines: s.turns, text: clipText(s.turns), url: `/audio/rr475/${key}.mp3`, file: `${CLIP_DIR}/${key}.mp3` });
      });
    }
  });
  return out;
}

export type ListenResult = { ok: boolean; model: string; lines: [number, number]; facts: [number, number]; misses: string[] };
export type ManifestClip = { key: string; url: string; bytes: number; sha256: string; durationSec: number; scriptSha: string; voices: Record<string, string>; listen: ListenResult | null };
export type Manifest = { schema: 1; note: string; clips: Record<string, ManifestClip> };

/** a clip is good only when it was rendered from THIS script and its listen check passed */
export function clipOk(c: Clip, m: Manifest | null): { ok: boolean; why: string } {
  const e = m?.clips[c.key];
  if (!e) return { ok: false, why: "no clip rendered" };
  if (e.scriptSha !== sha(c.text)) return { ok: false, why: "the clip was rendered from a different script" };
  if (!e.listen) return { ok: false, why: "no listen check" };
  if (!e.listen.ok) return { ok: false, why: `the listen check failed (${e.listen.misses.slice(0, 2).join("; ")})` };
  return { ok: true, why: "" };
}
const secs = (s: number | undefined) => (typeof s === "number" && s > 0 ? Math.ceil(s) : null);

// ───────────────────────── Listening ─────────────────────────
const L_RULE = [
  "After each section, answer its questions. Each section plays once.",
  "The audio plays once.", "The audio plays once.", "The audio plays once.",
  "The audio plays once. On the real test this part is a video: here you see a still picture and hear the audio.",
  "The audio plays once.",
];
export const sceneImage = (partId: string) => `/images/rr475/listening/${partId}.svg`;
/** "VIDEO PART (shown as video on the real test). A small office…" → "A small office…" */
export const sceneText = (ctx: string) => ctx.replace(/^\s*VIDEO PART\s*\([^)]*\)\.?\s*/i, "").trim();

function listeningRows(lr: PackLR, m: Manifest | null): Row[] {
  const clips = clipsOf(lr);
  const out: Row[] = [];
  lr.listening.forEach((t, ti) => {
    const tid = testIdOf("L", ti), title = testTitle("L", ti);
    for (const p of t.parts) {
      const mine = clips.filter((c) => c.test === tid && c.part === p.part);
      const audio = mine.map((c) => clipOk(c, m));
      const sections = mine.length > 1 ? mine.map((c, s) => ({ id: `s${s + 1}`, label: p.sections[s].label, audioUrl: c.url, audioDurationSec: secs(m?.clips[c.key]?.durationSec) })) : undefined;
      const questions = p.questions.map((q, qi) => ({
        id: `q${qi + 1}`, stem: q.stem, options: q.options, answer: q.answer, explanation: q.reason,
        ...(sections ? { section: `s${Number(q.section.replace(/\D/g, ""))}` } : {}),
      }));
      const speakers = Object.entries(p.speakers).map(([role, s]) => ({ role, voice: s.voice, gender: s.gender, accent: s.accent }));
      const audioScript = p.sections.map((s) => (mine.length > 1 ? `${s.label}\n` : "") + s.turns.map((x) => `${x.speaker}: ${x.text}`).join("\n")).join("\n\n");
      const scene = p.video_part && p.video_context ? { text: sceneText(p.video_context), imageUrl: sceneImage(p.id), imageAlt: sceneText(p.video_context) } : undefined;
      out.push({
        key: p.id, subTest: "LISTENING", taskType: L_TASK[p.part - 1], title: `${title} · Part ${p.part} — ${p.title}`,
        prompt: `${p.intro} ${L_RULE[p.part - 1]}`,
        payload: { fullTest: { test: tid, skill: "L", part: p.part, parts: t.parts.length, title }, audioScript, speakers, questions, ...(sections ? { sections } : {}), ...(scene ? { scene } : {}) },
        difficulty: difficultyOf(p.difficulty), topicTag: FULL_TEST_TAG, active: audio.length > 0 && audio.every((a) => a.ok),
        audioUrl: sections ? null : mine[0]?.url ?? null, audioDurationSec: sections ? null : secs(m?.clips[mine[0]?.key]?.durationSec),
        guidanceNote: null, timeLimitSeconds: 0,
      });
    }
  });
  return out;
}

// ───────────────────────── Reading ─────────────────────────
const R_RULE = [
  "Answer the questions about the message, then choose the best option for each blank in the reply.",
  "Use the diagram to answer the questions, and choose the best option for each blank in the email.",
  "For each statement, choose the paragraph that contains the information, or E if it is not given in any paragraph.",
  "Answer the questions about the article, then choose the best option for each blank in the comment.",
];
export const diagramImage = (partId: string) => `/images/rr475/reading/${partId}.svg`;
const kindOf = (label: string) => (/^Paragraph ([A-D])$/.exec(label) ? `PARA ${label.slice(-1)}` : label.toUpperCase());
/** the diagram as the `|` table the composer already draws (and the text alternative to the picture) */
export function diagramBody(s: PackRSection): string {
  const row = (r: string[]) => `| ${r.join(" | ")} |`;
  return [s.title ?? "", row(s.columns ?? []), ...(s.rows ?? []).map(row), ...(s.notes?.length ? [`Notes: ${s.notes.join(" ")}`] : [])].filter(Boolean).join("\n");
}

function readingRows(lr: PackLR): Row[] {
  const out: Row[] = [];
  lr.reading.forEach((t, ti) => {
    const tid = testIdOf("R", ti), title = testTitle("R", ti);
    for (const p of t.parts) {
      const passages = p.sections.map((s, k) => {
        const kind = kindOf(s.label);
        if (kind === "DIAGRAM") return { id: `t${k + 1}`, kind, heading: "Diagram", body: diagramBody(s), imageUrl: diagramImage(p.id), imageAlt: `${s.title ?? "Diagram"}: a table with the columns ${(s.columns ?? []).join(", ")}.` };
        return { id: `t${k + 1}`, kind, heading: s.label, body: s.text ?? "" };
      });
      const pid = (label: string) => passages.find((x) => x.kind === kindOf(label))?.id;
      const questions = p.questions.map((q, qi) => {
        const base = { id: `q${qi + 1}`, explanation: q.reason };
        if (q.type === "paragraph") return { ...base, kind: "paragraph", stem: q.stem, options: [...PARAGRAPH_OPTIONS], answer: q.answer };
        if (q.type === "blank") { const n = Number(q.stem.replace(/\D/g, "")); return { ...base, kind: "blank", stem: `Blank ${n}`, blank: n, passage: pid(q.section), options: q.options, answer: q.answer }; }
        // Part 2's questions are answered from the diagram: they point at it, not at the email
        const passage = p.part === 2 ? passages.find((x) => x.kind === "DIAGRAM")?.id : pid(q.section);
        return { ...base, kind: "mcq", stem: q.stem, options: q.options, answer: q.answer, ...(passage ? { passage } : {}) };
      });
      out.push({
        key: p.id, subTest: "READING", taskType: R_TASK[p.part - 1], title: `${title} · Part ${p.part} — ${p.title}`,
        prompt: `${p.intro} ${R_RULE[p.part - 1]}`,
        payload: { fullTest: { test: tid, skill: "R", part: p.part, parts: t.parts.length, title }, passages, questions },
        difficulty: difficultyOf(p.difficulty), topicTag: FULL_TEST_TAG, active: true, audioUrl: null, audioDurationSec: null, guidanceNote: null, timeLimitSeconds: 0,
      });
    }
  });
  return out;
}

// ───────────────────────── Writing and Speaking ─────────────────────────
export const SPEAKING_KEYS = [
  ["task1_giving_advice", "SPEAKING_ADVICE", "Giving Advice", 1],
  ["task2_talking_about_a_personal_experience", "SPEAKING_PERSONAL_EXPERIENCE", "Personal Experience", 2],
  ["task3_describing_a_scene", "SPEAKING_DESCRIBE_SCENE", "Describe a Scene", 3],
  ["task4_making_predictions", "SPEAKING_PREDICTIONS", "Making Predictions", 4],
  ["task5_comparing_and_persuading", "SPEAKING_COMPARE_PERSUADE", "Compare and Persuade", 5],
  ["task6_dealing_with_a_difficult_situation", "SPEAKING_DIFFICULT_SITUATION", "Difficult Situation", 6],
  ["task7_expressing_opinions", "SPEAKING_OPINIONS", "Expressing Opinions", 7],
  ["task8_describing_an_unusual_situation", "SPEAKING_UNUSUAL_SITUATION", "Unusual Situation", 8],
] as const;
const S_OFFICIAL = ["Giving Advice", "Talking about a Personal Experience", "Describing a Scene", "Making Predictions", "Comparing and Persuading", "Dealing with a Difficult Situation", "Expressing Opinions", "Describing an Unusual Situation"];
export const speakingImage = (id: string) => `/images/rr475/speaking/${id}.svg`;

/** a description of a picture, for the "can't see the picture" disclosure and screen readers */
export function sceneAlt(s: Scene): string {
  const c = s.composition ?? {};
  return [s.setting, s.time_and_weather, c.foreground, c.middle_ground, c.background].filter(Boolean).join(" ");
}
export const pictureAlt = (p: Picture) => [p.subject, p.setting, ...p.details_to_draw.map((d) => d.charAt(0).toUpperCase() + d.slice(1) + ".")].join(" ");
const choiceLine = (letter: string, c: Choice) => `${letter} — ${c.name}: ${Object.values(c.details).join("; ")}`;

function writingRows(ws: PackWS): Row[] {
  const email = ws.writing.task1_email.map((it): Row => ({
    key: it.id, subTest: "WRITING", taskType: "WRITING_EMAIL", title: `Email — ${it.title}`,
    prompt: `Write an email responding to the situation below. Write ${it.word_limit.min}–${it.word_limit.max} words.`,
    payload: { situation: it.prompt.situation, instruction: [it.prompt.instruction, ...it.prompt.bullets.map((b) => `- ${b}`)].join("\n"), wordMin: it.word_limit.min, wordMax: it.word_limit.max },
    difficulty: difficultyOf(it.difficulty), topicTag: it.discipline, active: true, audioUrl: null, audioDurationSec: null, guidanceNote: null, timeLimitSeconds: it.time_minutes * 60,
  }));
  const survey = ws.writing.task2_survey.map((it): Row => ({
    key: it.id, subTest: "WRITING", taskType: "WRITING_SURVEY", title: `Survey — ${it.title}`,
    prompt: `Read the survey question, choose ONE option, and explain your choice. Write ${it.word_limit.min}–${it.word_limit.max} words.`,
    payload: { topic: it.prompt.survey_intro, optionA: it.prompt.option_a, optionB: it.prompt.option_b, instruction: it.prompt.instruction, wordMin: it.word_limit.min, wordMax: it.word_limit.max },
    difficulty: difficultyOf(it.difficulty), topicTag: it.discipline, active: true, audioUrl: null, audioDurationSec: null, guidanceNote: null, timeLimitSeconds: it.time_minutes * 60,
  }));
  return [...email, ...survey];
}

function speakingRows(ws: PackWS): Row[] {
  const out: Row[] = [];
  for (const [k, taskType, prefix, n] of SPEAKING_KEYS) {
    for (const it of ws.speaking[k]) {
      let payload: Record<string, unknown>;
      if (n === 5) {
        const a = it.option_a!, b = it.option_b!, c = it.option_c!;
        const part1 = `${it.screen1}\n\n${choiceLine("A", a)}\n\n${choiceLine("B", b)}`;
        const part2 = `${it.screen2}\n\n${choiceLine("C", c)}`;
        payload = { part1, part2, taskPrompt: `Part 1 — ${part1}\n\nPart 2 — ${part2}`, thirdOption: c.name, chooseSeconds: it.selection_seconds ?? 60, prepSeconds: it.prep_seconds, speakSeconds: it.speak_seconds, choices: { A: a, B: b, C: c } };
      } else if (n === 6) {
        payload = { taskPrompt: `${it.situation}\n\n${it.instruction}\nOption 1: ${it.option_1}\nOption 2: ${it.option_2}`, prepSeconds: it.prep_seconds, speakSeconds: it.speak_seconds, options: [it.option_1, it.option_2] };
      } else {
        payload = { taskPrompt: it.prompt, prepSeconds: it.prep_seconds, speakSeconds: it.speak_seconds };
        if (it.scene) Object.assign(payload, { imageUrl: speakingImage(it.id), imageAlt: sceneAlt(it.scene) });
        if (it.picture) Object.assign(payload, { imageUrl: speakingImage(it.id), imageAlt: pictureAlt(it.picture) });
      }
      out.push({
        key: it.id, subTest: "SPEAKING", taskType, title: `${prefix} — ${it.title}`, prompt: `Speaking Task ${n}: ${S_OFFICIAL[n - 1]}.`,
        payload, difficulty: difficultyOf(it.difficulty), topicTag: it.discipline, active: true, audioUrl: null, audioDurationSec: null, guidanceNote: null, timeLimitSeconds: 0,
      });
    }
  }
  return out;
}

export function packRows(lr: PackLR, ws: PackWS, m: Manifest | null): Row[] {
  return [...listeningRows(lr, m), ...readingRows(lr), ...writingRows(ws), ...speakingRows(ws)];
}

// ───────────────────────── model answers ─────────────────────────
/** the pack keeps the 4th criterion inside note 3 ("readability_and_task_fulfilment" / "listenability_and_task_fulfilment"). It is split
 *  only where every clause clearly belongs to one of the two criteria; otherwise the note stays whole, under both names. */
const TF = /\b(tone|register|polite|formal|informal|friendly|length|words?|word count|within (time|range)|in time|time|bullets?|points?|range|request|purpose|task|question|option|choice|chose|choos\w*|persuad\w*|relevan\w*|complete\w*|cover\w*|address\w*|all three|ideal|under|over|short|long|limit|recommend\w*|advice|advis\w*|predict\w*|describ\w*|answer\w*|audience|reader|listener|supervisor|manager|friend|neighbour|landlord|coworker|situation|situations|apolog\w*|explain\w*|reason\w*|convinc\w*|asks?|sign-off|greeting|closing|fits?|suits?|appropriate|fully met|met)\b/i;
const RL = /\b(paragraph\w*|sentences?|grammar\w*|grammatical\w*|errors?|mistakes?|spelling|punctuation|connectors?|transitions?|linking|link\w*|cohesive|format\w*|structures?|structured|tenses?|agreement|articles?|prepositions?|delivery|pronunciation|intonation|rhythm|pauses?|paus\w*|fillers?|hesitat\w*|fluen\w*|self-correct\w*|accurate|accuracy|control|forms?|run-on|flow\w*|pace|pacing|stress|sound\w*|spoken|speech|clear|clearly|readable|easy to (read|follow)|varied|variety|complex|organi[sz]ed|organi[sz]ation|cohesion|polished|natural|flawless)\b/i;

export function splitNote3(text: string): { readability: string; task: string } | null {
  const clauses = text.split(/;\s+|\.\s+|,\s+but\s+|,\s+while\s+|\s+—\s+/).map((c) => c.trim().replace(/\.$/, "")).filter(Boolean);
  const R: string[] = [], T: string[] = [];
  for (const c of clauses) {
    const r = RL.test(c), t = TF.test(c);
    if (r && !t) R.push(c);
    else if (t && !r) T.push(c);
    else return null; // both or neither: not placed honestly, so the note stays whole
  }
  if (!R.length || !T.length) return null;
  const join = (xs: string[]) => xs.map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(". ") + ".";
  return { readability: join(R), task: join(T) };
}

export type ModelAnswerOut = { level: WsLevel; label: string; tier: "top" | "middle" | "low"; text: string; paragraphs: string[]; wordCount: number; notes: { criterion: string; text: string }[]; aside: string | null; withMistakes: boolean };
export type ModelItemOut = { id: string; itemId: string; packItem: string; status: "ready"; subTest: "WRITING" | "SPEAKING"; taskType: string; title: string; modelContext: string | null; answers: ModelAnswerOut[] };

const LABEL: Record<WsLevel, string> = { "11-12": "CELPIP 11–12", "9": "CELPIP 9", "7": "CELPIP 7", "5": "CELPIP 5" };
const TIER: Record<WsLevel, ModelAnswerOut["tier"]> = { "11-12": "top", "9": "middle", "7": "middle", "5": "low" };

export function modelItems(ws: PackWS): { items: ModelItemOut[]; split: number; whole: number } {
  const rows = [...writingRows(ws), ...speakingRows(ws)];
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const all: (WEmail | WSurvey | SItem)[] = [...ws.writing.task1_email, ...ws.writing.task2_survey, ...SPEAKING_KEYS.flatMap(([k]) => ws.speaking[k])];
  let split = 0, whole = 0;
  const items = all.map((it): ModelItemOut => {
    const row = byKey.get(it.id)!;
    const speaking = row.subTest === "SPEAKING";
    const answers = WS_LEVELS.map((lv): ModelAnswerOut => {
      const m = it.models[lv];
      const text = (speaking ? m.transcript : m.text) ?? "";
      const third = m.notes.readability_and_task_fulfilment ?? m.notes.listenability_and_task_fulfilment ?? "";
      const rName = speaking ? "Listenability" : "Readability";
      const s = splitNote3(third);
      if (s) split++; else whole++;
      const notes = [
        { criterion: "Content/Coherence", text: m.notes.content_coherence },
        { criterion: "Vocabulary", text: m.notes.vocabulary },
        ...(s ? [{ criterion: rName, text: s.readability }, { criterion: "Task Fulfillment", text: s.task }] : [{ criterion: `${rName} and Task Fulfillment`, text: third }]),
      ];
      const chosen = m.chosen_option ? `Chooses option ${m.chosen_option}${chosenName(it, m.chosen_option)}` : null;
      const flags = m.rater_flags_deliberate_errors ?? [];
      return {
        level: lv, label: LABEL[lv], tier: TIER[lv], text, paragraphs: text.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean), wordCount: m.word_count, notes,
        aside: [chosen, flags.length ? `Mistakes on purpose: ${flags.join("; ")}` : null].filter(Boolean).join(" · ") || null,
        withMistakes: flags.length > 0,
      };
    });
    return { id: `rr475-${it.id}`, itemId: "", packItem: it.id, status: "ready", subTest: row.subTest as "WRITING" | "SPEAKING", taskType: row.taskType, title: row.title, modelContext: null, answers };
  });
  return { items, split, whole };
}
function chosenName(it: WEmail | WSurvey | SItem, opt: string): string {
  const s = it as SItem;
  const c = opt === "A" ? s.option_a : opt === "B" ? s.option_b : opt === "C" ? s.option_c : undefined;
  if (c) return ` (${c.name})`;
  if (/^[12]$/.test(opt)) return ` (${opt === "1" ? s.option_1 : s.option_2})`;
  return "";
}

// ───────────────────────── the Reading Part 2 diagram as a picture ─────────────────────────
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** wraps text to lines of at most `max` characters */
function wrap(s: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const w of s.split(/\s+/)) {
    if ((line + " " + w).trim().length > max && line) { out.push(line); line = w; } else line = (line + " " + w).trim();
  }
  if (line) out.push(line);
  return out;
}
/** an original, drawn picture of the diagram data: a titled table card with a header band and notes. Width 960, height fits the rows. */
export function diagramSvg(s: PackRSection, title: string): string {
  const cols = s.columns ?? [], rows = s.rows ?? [];
  const W = 960, pad = 24, fs = 15, lh = 19;
  const weights = cols.map((c, i) => Math.max(c.length, ...rows.map((r) => (r[i] ?? "").length)));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const widths = weights.map((w) => Math.max(70, ((W - 2 * pad) * w) / total));
  const scale = (W - 2 * pad) / widths.reduce((a, b) => a + b, 0);
  const cw = widths.map((w) => w * scale);
  const cellLines = (txt: string, w: number) => wrap(txt, Math.max(6, Math.floor(w / (fs * 0.55))));
  let y = pad;
  const parts: string[] = [];
  const titleLines = wrap(s.title ?? title, 70);
  parts.push(`<rect x="0" y="0" width="${W}" height="HEIGHT" rx="14" fill="#fbf8f2" stroke="#d9cdb8" stroke-width="2"/>`);
  for (const t of titleLines) { y += 24; parts.push(`<text x="${pad}" y="${y}" font-size="20" font-weight="700" fill="#1f3a4d">${esc(t)}</text>`); }
  y += 14;
  const tableTop = y;
  const headLines = cols.map((c, i) => cellLines(c, cw[i] - 12));
  const headH = Math.max(...headLines.map((l) => l.length)) * lh + 14;
  parts.push(`<rect x="${pad}" y="${y}" width="${W - 2 * pad}" height="${headH}" fill="#1f6f78"/>`);
  let x = pad;
  headLines.forEach((ls, i) => { ls.forEach((l, k) => parts.push(`<text x="${x + 8}" y="${y + 20 + k * lh}" font-size="${fs}" font-weight="700" fill="#ffffff">${esc(l)}</text>`)); x += cw[i]; });
  y += headH;
  rows.forEach((r, ri) => {
    const ls = r.map((c, i) => cellLines(c ?? "", cw[i] - 12));
    const h = Math.max(...ls.map((l) => l.length)) * lh + 12;
    parts.push(`<rect x="${pad}" y="${y}" width="${W - 2 * pad}" height="${h}" fill="${ri % 2 ? "#ffffff" : "#eef5f4"}" stroke="#d9cdb8" stroke-width="1"/>`);
    let cx = pad;
    ls.forEach((cl, i) => { cl.forEach((l, k) => parts.push(`<text x="${cx + 8}" y="${y + 19 + k * lh}" font-size="${fs}" fill="#1d2a33"${i === 0 ? ' font-weight="700"' : ""}>${esc(l)}</text>`)); cx += cw[i]; });
    y += h;
  });
  let cx = pad;
  for (const w of cw.slice(0, -1)) { cx += w; parts.push(`<line x1="${cx}" y1="${tableTop}" x2="${cx}" y2="${y}" stroke="#d9cdb8" stroke-width="1"/>`); }
  if (s.notes?.length) {
    y += 16;
    for (const n of s.notes) for (const [k, l] of wrap(n, 105).entries()) { y += lh; parts.push(`<text x="${pad + (k ? 14 : 0)}" y="${y}" font-size="14" fill="#4a5560">${k ? "" : "• "}${esc(l)}</text>`); }
  }
  const H = Math.ceil(y + pad);
  const desc = `${s.title ?? title}. A table with the columns ${cols.join(", ")}, ${rows.length} rows${s.notes?.length ? `, and ${s.notes.length} notes` : ""}.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d" font-family="Arial, Helvetica, sans-serif"><title id="t">${esc(s.title ?? title)}</title><desc id="d">${esc(desc)}</desc>${parts.join("").replace("HEIGHT", String(H))}</svg>\n`;
}

export function diagrams(lr: PackLR): { partId: string; file: string; svg: string }[] {
  return lr.reading.flatMap((t) => t.parts.filter((p) => p.part === 2).map((p) => {
    const d = p.sections.find((s) => s.label === "DIAGRAM")!;
    return { partId: p.id, file: `public${diagramImage(p.id)}`, svg: diagramSvg(d, p.title) };
  }));
}

export { OFFICIAL };
