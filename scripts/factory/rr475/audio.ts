// RR-475 audio · the 64 clips of the 8 new full Listening tests, rendered ONCE with the free Edge voices the pack names on every line
// (mostly en-CA-ClaraNeural / en-CA-LiamNeural), checked by ear with offline faster-whisper. $0, no key, no upload: static files.
//   npx tsx scripts/factory/rr475/audio.ts jobs        → scripts/factory/rr475/_work/jobs.json (every clip: its lines, voices, script sha)
//   python -I scripts/factory/rr418/render_audio.py scripts/factory/rr475/_work/jobs.json        → public/audio/rr475/*.mp3
//   python -I scripts/factory/rr418/transcribe.py scripts/factory/rr475/_work/jobs.json --out scripts/factory/rr475/transcripts.json
//   npx tsx scripts/factory/rr475/audio.ts manifest    → src/content/factory/rr475/audio-manifest.json (listen check per clip)
// The audio never rewrites a script: each line is rendered from the pack's text as it stands, and the clip keeps the sha256 of the text it
// was rendered from (build.ts clipOk), so a clip from any other text is known as such.
// Listen check (RR-418's rules, src/lib/factory/rr418/listen-check.ts): every line heard in order, and the EVIDENCE phrase of each
// question (the words the key rests on, quoted verbatim in the pack) heard in the clip it belongs to.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkInputs, MANIFEST_FILE, readLR } from "../../../src/lib/factory/rr475/inputs";
import { clipsOf, sha, spokenText, type ListenResult, type Manifest, type PackLR } from "../../../src/lib/factory/rr475/build";
import { factHeard, heardLines } from "../../../src/lib/factory/rr418/listen-check";

const WORK = join("scripts", "factory", "rr475", "_work");
export const TRANSCRIPTS_FILE = join("scripts", "factory", "rr475", "transcripts.json");

export const jobs = (lr: PackLR) => clipsOf(lr).map((c) => ({ key: c.key, file: c.file, scriptSha: sha(c.text), lines: c.lines.map((l) => ({ speaker: l.speaker, voice: l.voice, pitch: null, text: spokenText(l.text) })) }));

export function listenResults(lr: PackLR, transcripts: Record<string, string>, model: string): Record<string, ListenResult> {
  const out: Record<string, ListenResult> = {};
  for (const c of clipsOf(lr)) {
    const tr = transcripts[c.key];
    if (typeof tr !== "string") { out[c.key] = { ok: false, model, lines: [0, 0], facts: [0, 0], misses: ["no transcript"] }; continue; }
    const part = lr.listening.flatMap((t) => t.parts).find((p) => p.id === c.partId)!;
    const L = heardLines(c.lines.map((l) => ({ speaker: l.speaker, text: l.text })), tr);
    const label = part.sections[(c.section ?? 1) - 1].label;
    const qs = part.questions.filter((q) => c.section === null || q.section === label);
    const F = qs.map((q) => ({ id: q.id, ...factHeard(q.evidence ?? q.reason, tr) }));
    const speakers = [...new Set(c.lines.map((l) => l.speaker))];
    const heardAll = speakers.every((s) => c.lines.some((l, j) => l.speaker === s && L.heard[j]));
    const misses = [...L.misses, ...F.filter((f) => !f.ok).map((f) => `evidence of ${f.id}: ${f.got}/${f.of} words`), ...(heardAll ? [] : ["a speaker is not heard at all"])];
    out[c.key] = { ok: L.heard.every(Boolean) && F.every((f) => f.ok) && heardAll, model, lines: [L.heard.filter(Boolean).length, c.lines.length], facts: [F.filter((f) => f.ok).length, F.length], misses };
  }
  return out;
}

if (process.argv[1] && /audio\.ts$/.test(process.argv[1])) {
  checkInputs();
  const lr = readLR();
  const step = process.argv[2];
  if (step === "jobs") {
    mkdirSync(WORK, { recursive: true });
    const j = jobs(lr);
    writeFileSync(join(WORK, "jobs.json"), JSON.stringify(j, null, 1));
    console.log(`jobs: ${j.length} clips, ${j.reduce((a, x) => a + x.lines.length, 0)} lines, voices ${[...new Set(j.flatMap((x) => x.lines.map((l) => l.voice)))].join(", ")}`);
  } else if (step === "manifest") {
    const rendered = JSON.parse(readFileSync(join(WORK, "rendered.json"), "utf8")) as Record<string, { bytes: number; durationSec: number }>;
    const tr = JSON.parse(readFileSync(TRANSCRIPTS_FILE, "utf8")) as { model: string; clips: Record<string, string> };
    const listen = listenResults(lr, tr.clips, tr.model);
    const m: Manifest = { schema: 1, note: "RR-475 audio: rendered once with the free Edge voices named in CELPIP_pack_LISTENING_READING.json; listen check with offline faster-whisper (scripts/factory/rr475/audio.ts).", clips: {} };
    for (const x of jobs(lr)) {
      if (!existsSync(x.file)) continue;
      const buf = readFileSync(x.file);
      m.clips[x.key] = { key: x.key, url: `/${x.file.replace(/^public[\\/]/, "")}`, bytes: buf.length, sha256: createHash("sha256").update(buf).digest("hex"), durationSec: rendered[x.key]?.durationSec ?? 0, scriptSha: x.scriptSha, voices: Object.fromEntries(x.lines.map((l) => [l.speaker, l.voice])), listen: listen[x.key] ?? null };
    }
    writeFileSync(MANIFEST_FILE, `${JSON.stringify(m, null, 1)}\n`);
    const bad = Object.values(m.clips).filter((c) => !c.listen?.ok);
    console.log(`manifest: ${Object.keys(m.clips).length} clips; listen check passed ${Object.keys(m.clips).length - bad.length}, failed ${bad.length}`);
    for (const b of bad) console.log(`  FAIL ${b.key}: ${b.listen?.misses.slice(0, 4).join(" | ")}`);
  } else console.log("usage: audio.ts jobs | manifest");
}
