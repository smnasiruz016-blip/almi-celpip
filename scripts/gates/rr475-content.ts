// RR-475 content gate (19 Dec 2026) · runs in the build, offline. GREEN only when the 2026-12 pack, as production will store and serve it,
// has the official counts per part, keys among their options with a reason, evidence found in the text, blanks that match their marks,
// 4 level models with notes on every criterion, model lengths within the limits, no duplicate, passing audio for every Listening clip,
// safe pictures, the official Speaking times, Canadian spelling and current generated files.
//   npx tsx scripts/gates/rr475-content.ts            → GREEN or RED (exit 1)
//   npx tsx scripts/gates/rr475-content.ts --red=all  → injects one fault per rule into a copy; each must turn ITS rule RED
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { inputProblems, readLR, readManifest, readWS } from "../../src/lib/factory/rr475/inputs";
import { packRows, diagrams } from "../../src/lib/factory/rr475/build";
import { check, RULES, type Ctx, type Rule } from "../../src/lib/factory/rr475/gate";
import { modelAnswersFor } from "../../src/lib/celpip/model-answers";
import live from "../../src/content/factory/rr475/live-keys.json";

const lr = readLR(), ws = readWS(), manifest = readManifest();
const file = (p: string) => (existsSync(p) ? readFileSync(p) : null);
const stale = (() => {
  // the generated files must equal a fresh build (byte for byte)
  const out: string[] = [];
  for (const d of diagrams(lr)) if (file(d.file)?.toString("utf8") !== d.svg) out.push(d.file);
  try { execFileSync(process.execPath, [...process.execArgv, "scripts/factory/rr475/build-rr475.ts", "--check"], { stdio: "pipe", windowsHide: true }); }
  catch { out.push("src/content/factory/rr475/model-answers.json (or a diagram)"); }
  return [...new Set(out)];
})();

const base = (): Ctx => ({
  lr: structuredClone(lr), ws: structuredClone(ws), rows: packRows(lr, ws, manifest), manifest: structuredClone(manifest),
  inputProblems: inputProblems(), models: (t, title) => modelAnswersFor(t, title) as ReturnType<Ctx["models"]>, liveKeys: live.keys, file, generatedStale: stale,
});

/** one fault per rule, on a copy */
const FAULTS: Record<Rule, (c: Ctx) => void> = {
  INPUTS: (c) => { c.inputProblems = ["CELPIP_pack_LISTENING_READING.json: sha256 changed"]; },
  COUNT: (c) => { c.lr.listening[0].parts[1].questions.pop(); c.rows = packRows(c.lr, c.ws, c.manifest); },
  KEYS: (c) => { const q = (c.rows.find((r) => r.subTest === "READING")!.payload.questions as { answer: string }[])[0]; q.answer = "z"; },
  EVIDENCE: (c) => { c.lr.listening[2].parts[3].questions[0].evidence = "words nobody ever says in this clip"; },
  BLANKS: (c) => { const p = c.rows.find((r) => r.taskType === "READING_CORRESPONDENCE")!.payload.passages as { body: string }[]; p[1].body = p[1].body.replace("[3]", "___"); },
  MODELS: (c) => { const real = c.models; c.models = (t, title) => { const m = real(t, title); return m && title === c.rows.find((r) => r.taskType === "SPEAKING_OPINIONS")!.title ? { ...m, answers: m.answers.slice(0, 3) } : m; }; },
  WORDS: (c) => { c.ws.writing.task1_email[4].models["9"].text += " " + "extra ".repeat(40); },
  DUP: (c) => { c.liveKeys = [...c.liveKeys, `${c.rows[60].taskType}::${c.rows[60].title}`]; },
  AUDIO: (c) => { const k = Object.keys(c.manifest!.clips)[7]; c.manifest!.clips[k].scriptSha = "0".repeat(64); },
  IMAGES: (c) => { const real = c.file; c.file = (p) => (p.endsWith("CS8-N03.svg") ? Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><title>x</title><desc>x</desc><script>alert(1)</script></svg>') : real(p)); },
  "SPEAKING-TIMES": (c) => { (c.rows.find((r) => r.taskType === "SPEAKING_ADVICE")!.payload as { speakSeconds: number }).speakSeconds = 60; },
  SPELLING: (c) => { const r = c.rows.find((r) => r.taskType === "WRITING_EMAIL")!; (r.payload as { situation: string }).situation += " Meet me at the community center."; },
  GENERATED: (c) => { c.generatedStale = ["src/content/factory/rr475/model-answers.json"]; },
};

const red = process.argv.find((a) => a.startsWith("--red="))?.slice(6);
if (red) {
  const which = red === "all" ? [...RULES] : (red.split(",") as Rule[]);
  let ok = 0;
  for (const rule of which) {
    const c = base();
    FAULTS[rule](c);
    const f = check(c);
    const mine = f.filter((x) => x.rule === rule);
    const pass = mine.length > 0;
    if (pass) ok++;
    console.log(`${pass ? "✓" : "✗"} fault ${rule.padEnd(15)} → RED by its own rule (${mine.length})${pass ? "" : " — NOT CAUGHT"} · first: ${mine[0]?.msg ?? f[0]?.msg ?? "—"}`);
  }
  const clean = check(base());
  console.log(`self-test: ${ok}/${which.length} faults RED by their own rule; the clean tree is ${clean.length ? `RED (${clean.length})` : "GREEN"}`);
  process.exit(ok === which.length && !clean.length ? 0 : 1);
}

const fails = check(base());
if (fails.length) {
  const by: Record<string, number> = {};
  for (const f of fails) by[f.rule] = (by[f.rule] ?? 0) + 1;
  for (const f of fails.slice(0, 40)) console.error(`✗ ${f.rule}: ${f.msg}`);
  console.error(`RR-475 content gate RED — ${fails.length} (${Object.entries(by).map(([k, v]) => `${k} ${v}`).join(", ")})`);
  process.exit(1);
}
const rows = packRows(lr, ws, manifest);
console.log(`✓ RR-475 content gate GREEN — ${rows.length} rows (L ${rows.filter((r) => r.subTest === "LISTENING").length} parts, R ${rows.filter((r) => r.subTest === "READING").length} parts, W ${rows.filter((r) => r.subTest === "WRITING").length}, S ${rows.filter((r) => r.subTest === "SPEAKING").length}); ${RULES.length} rules`);
