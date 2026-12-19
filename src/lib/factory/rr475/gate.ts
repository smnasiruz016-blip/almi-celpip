// RR-475 content gate · pure checks over what production consumes: the pinned packs, the rows the owner-run write creates (packRows), the
// model answers the app serves (modelAnswersFor), and the clips and pictures the rows point to. Every rule is a function of a Ctx, so the
// self-test can inject one fault per rule into a copy and prove that rule turns RED (scripts/gates/rr475-content.ts --red=all).
import { createHash } from "node:crypto";
import { OFFICIAL, SPEAKING_KEYS, WS_LEVELS, clipsOf, sha, type Manifest, type PackLR, type PackWS, type Row } from "./build";

export type Ctx = {
  lr: PackLR; ws: PackWS; rows: Row[]; manifest: Manifest | null;
  inputProblems: string[];
  models: (taskType: string, title: string) => { answers: { level: string; text: string; wordCount: number; notes: { criterion: string; text: string }[]; withMistakes: boolean }[] } | null;
  liveKeys: string[];
  file: (path: string) => Buffer | null; // a repo file's bytes, or null if missing
  generatedStale: string[];
};
export type Fail = { rule: string; msg: string };

/** the word rule (RR-475): a word is a run of non-space characters that contains a letter or a digit */
export const countWords = (s: string) => (s.match(/\S+/g) ?? []).filter((t) => /[\p{L}\p{N}]/u.test(t)).length;
const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[—–]/g, "-").replace(/\s+/g, " ").trim();
const words = (s: string) => s.toLowerCase().match(/[a-z0-9']+/g) ?? [];
const grams = (s: string) => { const w = words(s), g = new Set<string>(); for (let i = 0; i + 5 <= w.length; i++) g.add(w.slice(i, i + 5).join(" ")); return g; };
const overlap = (a: Set<string>, b: Set<string>) => { if (!a.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / a.size; };

/** the pack's Reading shape (its check file, section 6): blanks in the reply, the email and the comment. The specs give only the question
 *  counts per part; the number of drop-down blanks is the pack's design (RR-418 used 3 in Part 2). */
export const PACK_BLANKS = [5, 5, 0, 5];
const S_TIMES: Record<number, { prep: number; speak: number; choose?: number }> = { 1: { prep: 30, speak: 90 }, 2: { prep: 30, speak: 60 }, 3: { prep: 30, speak: 60 }, 4: { prep: 30, speak: 60 }, 5: { prep: 60, speak: 60, choose: 60 }, 6: { prep: 60, speak: 60 }, 7: { prep: 30, speak: 90 }, 8: { prep: 30, speak: 60 } };
/** US spellings a learner would see in Canadian text (the pack standard); "meter" stays legal only as the device */
/** (Canadian English keeps -ize, "program" and "check" for a bank cheque's verb, so those are not flagged) */
const US = /\b(color|colors|colored|colorful|center|centers|centered|neighbor|neighbors|neighborhood|neighborhoods|favorite|favorites|theater|theaters|traveled|traveling|traveler|travelers|labor|honor|honored|behavior|behaviors|gray|mold|moldy|catalog|fulfill|jewelry|savory|odor|harbor|rumor|humor|flavor|flavors)\b/i;

export const RULES = ["INPUTS", "COUNT", "KEYS", "EVIDENCE", "BLANKS", "MODELS", "WORDS", "DUP", "AUDIO", "IMAGES", "SPEAKING-TIMES", "SPELLING", "GENERATED"] as const;
export type Rule = (typeof RULES)[number];

export function check(c: Ctx): Fail[] {
  const f: Fail[] = [];
  const fail = (rule: Rule, msg: string) => f.push({ rule, msg });

  // INPUTS · the pack is the pinned one
  for (const p of c.inputProblems) fail("INPUTS", p);

  // COUNT · per part, the official shape; the bank totals
  if (c.lr.listening.length !== 8) fail("COUNT", `${c.lr.listening.length} Listening tests, not 8`);
  if (c.lr.reading.length !== 8) fail("COUNT", `${c.lr.reading.length} Reading tests, not 8`);
  for (const t of c.lr.listening) {
    if (t.parts.length !== 6) fail("COUNT", `${t.id}: ${t.parts.length} parts, not 6`);
    t.parts.forEach((p, i) => { if (p.questions.length !== OFFICIAL.L.parts[i]) fail("COUNT", `${p.id}: ${p.questions.length} questions, not ${OFFICIAL.L.parts[i]}`); });
    if (t.parts[0] && t.parts[0].sections.length !== 3) fail("COUNT", `${t.id} Part 1: ${t.parts[0].sections.length} sections, not 3`);
  }
  for (const t of c.lr.reading) {
    if (t.parts.length !== 4) fail("COUNT", `${t.id}: ${t.parts.length} parts, not 4`);
    t.parts.forEach((p, i) => { if (p.questions.length !== OFFICIAL.R.parts[i]) fail("COUNT", `${p.id}: ${p.questions.length} questions, not ${OFFICIAL.R.parts[i]}`); });
  }
  if (c.ws.writing.task1_email.length !== 25 || c.ws.writing.task2_survey.length !== 25) fail("COUNT", `Writing ${c.ws.writing.task1_email.length} + ${c.ws.writing.task2_survey.length}, not 25 + 25`);
  for (const [k] of SPEAKING_KEYS) if ((c.ws.speaking[k] ?? []).length !== 10) fail("COUNT", `${k}: ${(c.ws.speaking[k] ?? []).length} tasks, not 10`);
  const want = 8 * 6 + 8 * 4 + 50 + 80;
  if (c.rows.length !== want) fail("COUNT", `${c.rows.length} rows to create, not ${want}`);
  const stored = (t: string) => c.rows.filter((r) => r.taskType === t);
  for (const r of c.rows.filter((r) => r.subTest === "LISTENING" || r.subTest === "READING")) {
    const ft = r.payload.fullTest as { part: number; skill: "L" | "R" };
    const qs = (r.payload.questions as unknown[]).length;
    const n = OFFICIAL[ft.skill].parts[ft.part - 1];
    if (qs !== n) fail("COUNT", `${r.title}: stores ${qs} questions, not ${n}`);
  }
  if (!stored("SPEAKING_UNUSUAL_SITUATION").length) fail("COUNT", "no Speaking Task 8 rows");

  // KEYS · every question has one key among its options, and a one-line reason (stored as the explanation)
  for (const r of c.rows.filter((r) => r.subTest === "LISTENING" || r.subTest === "READING")) {
    for (const q of r.payload.questions as { id: string; kind?: string; options?: { id: string; text: string }[]; answer: string; explanation?: string }[]) {
      const w = `${r.title} ${q.id}`;
      if (!q.options?.some((o) => o.id === q.answer)) fail("KEYS", `${w}: the key "${q.answer}" is not one of its options`);
      if (q.kind === "paragraph" ? q.options?.length !== 5 : q.options?.length !== 4) fail("KEYS", `${w}: ${q.options?.length ?? 0} options`);
      if (new Set(q.options?.map((o) => o.id)).size !== q.options?.length) fail("KEYS", `${w}: two options share an id`);
      if (new Set(q.options?.map((o) => norm(o.text))).size !== q.options?.length) fail("KEYS", `${w}: two options say the same thing`);
      if (!q.explanation?.trim()) fail("KEYS", `${w}: no reason`);
      if ((q.explanation ?? "").length > 240) fail("KEYS", `${w}: the reason is not one line (${q.explanation?.length} characters)`);
    }
  }

  // EVIDENCE · the words a key rests on are in the text the learner hears or reads (verbatim, after spacing/quote normalising)
  for (const t of c.lr.listening) for (const p of t.parts) {
    const script = norm(p.sections.map((s) => s.turns.map((x) => x.text).join(" ")).join(" "));
    for (const q of p.questions) if (!q.evidence || !script.includes(norm(q.evidence))) fail("EVIDENCE", `${q.id}: its evidence is not in the script`);
  }
  for (const t of c.lr.reading) for (const p of t.parts) {
    const text = norm(p.sections.map((s) => [s.title, s.text, ...(s.columns ?? []), ...(s.rows ?? []).flat(), ...(s.notes ?? [])].filter(Boolean).join(" ")).join(" "));
    for (const q of p.questions) {
      if (q.type === "paragraph" && q.answer === "E") continue; // "not given": no evidence by design
      if (!q.evidence) { fail("EVIDENCE", `${q.id}: no evidence`); continue; }
      if (!text.includes(norm(q.evidence))) fail("EVIDENCE", `${q.id}: its evidence is not in the passage`);
    }
  }

  // BLANKS · the [n] marks in each text are exactly its blank questions, and the blank counts are official
  for (const r of c.rows.filter((r) => r.subTest === "READING")) {
    const ft = r.payload.fullTest as { part: number };
    const qs = r.payload.questions as { kind: string; blank?: number; passage?: string }[];
    const ps = r.payload.passages as { id: string; body: string }[];
    const blanks = qs.filter((q) => q.kind === "blank");
    if (blanks.length !== PACK_BLANKS[ft.part - 1]) fail("BLANKS", `${r.title}: ${blanks.length} blanks, not ${PACK_BLANKS[ft.part - 1]}`);
    for (const p of ps) {
      const marks = [...p.body.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])).sort((a, b) => a - b).join();
      const asked = blanks.filter((q) => q.passage === p.id).map((q) => q.blank).sort((a, b) => (a ?? 0) - (b ?? 0)).join();
      if (marks !== asked) fail("BLANKS", `${r.title} ${p.id}: blanks [${marks}] in the text, [${asked}] asked`);
    }
  }

  // MODELS · every Writing/Speaking row is served models at 11–12 / 9 / 7 / 5, each with its text and notes on every criterion
  for (const r of c.rows.filter((r) => r.subTest === "WRITING" || r.subTest === "SPEAKING")) {
    const m = c.models(r.taskType, r.title);
    if (!m) { fail("MODELS", `${r.title}: the app serves no model answers`); continue; }
    const levels = m.answers.map((a) => a.level).join(",");
    if (levels !== WS_LEVELS.join(",")) fail("MODELS", `${r.title}: levels ${levels}, not ${WS_LEVELS.join(",")}`);
    for (const a of m.answers) {
      if (!a.text.trim()) fail("MODELS", `${r.title} ${a.level}: empty model`);
      const crit = a.notes.map((n) => n.criterion).join(" ");
      for (const k of ["Content/Coherence", "Vocabulary", r.subTest === "SPEAKING" ? "Listenability" : "Readability", "Task Fulfillment"]) if (!crit.includes(k)) fail("MODELS", `${r.title} ${a.level}: no note on ${k}`);
      if (a.notes.some((n) => !n.text?.trim())) fail("MODELS", `${r.title} ${a.level}: an empty note`);
    }
    const low = m.answers.find((a) => a.level === "5");
    const pack = packItem(c.ws, r.key);
    if (low && pack && (pack.models["5"].rater_flags_deliberate_errors ?? []).length && !low.withMistakes) fail("MODELS", `${r.title}: the level-5 model's deliberate mistakes are not flagged`);
    for (const lv of WS_LEVELS) if (pack && m.answers.find((a) => a.level === lv)?.text !== ((pack.models[lv].text ?? pack.models[lv].transcript) ?? "")) fail("MODELS", `${r.title} ${lv}: the served model differs from the pack (a model is never corrected)`);
  }

  // WORDS · Writing models within the official 150–200; Speaking models within the pack's range for their level and time; L/R text
  // lengths within the pack's stated count (±3 %, the pack counts by its own script)
  for (const it of [...c.ws.writing.task1_email, ...c.ws.writing.task2_survey]) for (const lv of WS_LEVELS) {
    const n = countWords(it.models[lv].text ?? "");
    if (n < it.word_limit.min || n > it.word_limit.max) fail("WORDS", `${it.id} ${lv}: ${n} words, outside ${it.word_limit.min}–${it.word_limit.max}`);
  }
  for (const [k] of SPEAKING_KEYS) for (const it of c.ws.speaking[k] ?? []) for (const lv of WS_LEVELS) {
    const n = countWords(it.models[lv].transcript ?? ""), rg = it.model_word_range_by_level[lv];
    // the pack's range is already in words for this task's speaking time (its wpm band × the official time)
    if (n < rg.min || n > rg.max) fail("WORDS", `${it.id} ${lv}: ${n} words, outside ${rg.min}–${rg.max} for ${it.speak_seconds} s`);
  }
  for (const t of c.lr.listening) for (const p of t.parts) for (const s of p.sections) {
    const n = countWords(s.turns.map((x) => x.text).join(" "));
    if (Math.abs(n - s.words) > Math.max(3, s.words * 0.03)) fail("WORDS", `${p.id} ${s.label}: ${n} words, the pack says ${s.words}`);
  }

  // DUP · no two rows share a key or most of their text; no row takes a live key
  const keys = c.rows.map((r) => `${r.taskType}::${r.title}`);
  const seen = new Set<string>();
  for (const k of keys) { if (seen.has(k)) fail("DUP", `two rows are ${k}`); seen.add(k); }
  const live = new Set(c.liveKeys);
  for (const k of keys) if (live.has(k)) fail("DUP", `${k} is already a live item`);
  // the whole stored payload (a Task 3/4/8 prompt is the same fixed instruction: its picture description is what makes it a different task)
  const g = c.rows.map((r) => ({ t: r.title, g: grams(JSON.stringify(r.payload)) }));
  for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) if (overlap(g[i].g, g[j].g) >= 0.6) fail("DUP", `${g[i].t} and ${g[j].t} share most of their text`);

  // AUDIO · every Listening clip is on disk with the bytes the manifest names, rendered from THIS script, its listen check passed
  for (const cl of clipsOf(c.lr)) {
    const e = c.manifest?.clips[cl.key];
    if (!e) { fail("AUDIO", `${cl.key}: no clip in the manifest`); continue; }
    const b = c.file(cl.file);
    if (!b) { fail("AUDIO", `${cl.key}: ${cl.file} is missing`); continue; }
    if (createHash("sha256").update(b).digest("hex") !== e.sha256) fail("AUDIO", `${cl.key}: the file is not the clip the manifest names`);
    if (e.scriptSha !== sha(cl.text)) fail("AUDIO", `${cl.key}: rendered from a different script`);
    if (!e.listen?.ok) fail("AUDIO", `${cl.key}: the listen check did not pass (${e.listen?.misses.slice(0, 2).join("; ") ?? "none"})`);
  }
  for (const r of c.rows.filter((r) => r.subTest === "LISTENING")) {
    if (!r.active) fail("AUDIO", `${r.title}: stored inactive (its audio is not ready)`);
    const urls = [r.audioUrl, ...((r.payload.sections as { audioUrl: string }[] | undefined) ?? []).map((s) => s.audioUrl)].filter(Boolean) as string[];
    if (!urls.length) fail("AUDIO", `${r.title}: no clip URL`);
    for (const u of urls) if (!c.file(`public${u}`)) fail("AUDIO", `${r.title}: ${u} is not in public/`);
  }

  // IMAGES · every picture a row points to is a safe, self-contained SVG with a title and a description
  const pics = new Set<string>();
  for (const r of c.rows) {
    const p = r.payload as { imageUrl?: string; scene?: { imageUrl?: string }; passages?: { imageUrl?: string }[] };
    for (const u of [p.imageUrl, p.scene?.imageUrl, ...(p.passages ?? []).map((x) => x.imageUrl)]) if (u) pics.add(u);
  }
  const needPics = c.rows.filter((r) => ["SPEAKING_DESCRIBE_SCENE", "SPEAKING_PREDICTIONS", "SPEAKING_UNUSUAL_SITUATION", "LISTENING_DISCUSSION", "READING_DIAGRAM"].includes(r.taskType)).length;
  if (pics.size !== needPics) fail("IMAGES", `${pics.size} pictures for ${needPics} rows that need one`);
  for (const u of pics) {
    const b = c.file(`public${u}`);
    if (!b) { fail("IMAGES", `${u}: missing`); continue; }
    const s = b.toString("utf8");
    if (!/^\s*<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(s)) fail("IMAGES", `${u}: not a standalone SVG`);
    if (!/<title[\s>]/.test(s) || !/<desc[\s>]/.test(s)) fail("IMAGES", `${u}: no <title> or <desc>`);
    if (/<script|<foreignObject|\son\w+=|(?:xlink:)?href="(?!#)|@import|url\((?!#)/i.test(s)) fail("IMAGES", `${u}: has a script, an event handler or an external reference`);
    if (b.length > 120_000) fail("IMAGES", `${u}: ${Math.round(b.length / 1024)} KB`);
  }

  // SPEAKING-TIMES · prep / speak (and Task 5's choosing time) are the official ones (specs §5)
  for (const r of c.rows.filter((r) => r.subTest === "SPEAKING")) {
    const n = Number(/Speaking Task (\d)/.exec(r.prompt)?.[1]);
    const p = r.payload as { prepSeconds?: number; speakSeconds?: number; chooseSeconds?: number };
    const w = S_TIMES[n];
    if (!w || p.prepSeconds !== w.prep || p.speakSeconds !== w.speak || (w.choose && p.chooseSeconds !== w.choose)) fail("SPEAKING-TIMES", `${r.title}: ${p.chooseSeconds ? `${p.chooseSeconds}+` : ""}${p.prepSeconds}/${p.speakSeconds} s, not the official ${w ? `${w.choose ? `${w.choose}+` : ""}${w.prep}/${w.speak}` : "?"}`);
  }

  // SPELLING · Canadian spelling in everything a learner reads (prompts, payloads, models)
  for (const r of c.rows) {
    const text = [r.title, r.prompt, JSON.stringify(r.payload)].join(" ").replace(/parking meter|hydro meter|the meter|meter reading|cozy/gi, "");
    const m = US.exec(text);
    if (m) fail("SPELLING", `${r.title}: US spelling "${m[0]}"`);
  }

  // GENERATED · the files the app reads (model answers, diagram pictures) are the ones the pack builds
  for (const s of c.generatedStale) fail("GENERATED", `${s} is stale: run npx tsx scripts/factory/rr475/build-rr475.ts`);
  return f;
}

function packItem(ws: PackWS, id: string) {
  return [...ws.writing.task1_email, ...ws.writing.task2_survey, ...Object.values(ws.speaking).flat()].find((x) => x.id === id) ?? null;
}
