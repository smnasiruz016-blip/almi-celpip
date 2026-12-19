// RR-475 sabotage: one fault per rule of scripts/gates/rr475-interface.mjs. Each fault is injected into one file, the gate must go RED
// FOR THAT RULE (and only that rule), then the file's exact bytes are written back. At the end the gate must be GREEN again and git must
// show the touched files unchanged.   node scripts/rr475/sabotage-interface.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = join(import.meta.dirname, "..", "..");
const GATE = join(ROOT, "scripts", "gates", "rr475-interface.mjs");
const gate = () => spawnSync(process.execPath, [GATE], { cwd: ROOT, encoding: "utf8", windowsHide: true });
const git = (...args) => spawnSync("git", args, { cwd: ROOT, encoding: "utf8", windowsHide: true });

const FAULTS = [
  ["R1", "the speaking clock's deadline is off by a minute", "src/components/celpip/CelpipComposer.tsx", "const s = secondsUntil(deadline, now);", "const s = secondsUntil(deadline + 60_000, now);"],
  ["R2", "an error after sound started allows a replay", "src/lib/celpip/audio-once.ts", 'if (event === "error") return "stopped";', 'if (event === "error") return "failed";'],
  ["R3", "a survey without a choice is accepted", "src/lib/celpip/tasks/writing.ts", 'return r.choice !== "A" && r.choice !== "B" && r.timedOut !== true;', "return false;"],
  ["R4", "writing.ts counts whitespace tokens again", "src/lib/celpip/tasks/writing.ts", "const words = countWords(response.text);", "const words = response.text.trim().split(/\\s+/).length;"],
  ["R5", "the server no longer locks parts the test moved past", "src/app/api/celpip/submit/route.ts", "attempt.sessionStep !== attempt.session.currentStep", "attempt.sessionStep === null"],
  ["R6", "the transcript crosses to the browser", "src/lib/celpip/client-payload.ts", "      ...sceneOf(p),", "      ...sceneOf(p), audioScript: p.audioScript,"],
  ["R7", "speaking.ts drops the revised field from its schema", "src/lib/celpip/tasks/speaking.ts", "  revised: z.string().optional(),", ""],
  ["R8", "the AI estimate label is no longer shown", "src/components/celpip/CelpipResult.tsx", 'const isAi = def.scoringMode === "AI";', "const isAi = false;"],
  ["R9", "a zero reached while away submits silently", "src/components/celpip/FullTestTimer.tsx", "if (wasAway) {", "if (false && wasAway) {"],
];

const files = [...new Set(FAULTS.map((f) => f[2]))];
const dirty = git("status", "--porcelain", "--", ...files).stdout.trim();
if (dirty) { console.error(`✗ the files to sabotage have uncommitted changes; commit first:\n${dirty}`); process.exit(1); }
if (gate().status !== 0) { console.error("✗ the gate is not GREEN before sabotage"); process.exit(1); }

let bad = 0;
for (const [rule, name, file, from, to] of FAULTS) {
  const p = join(ROOT, file);
  const orig = readFileSync(p);
  const text = orig.toString("utf8");
  if (text.split(from).length !== 2) { console.error(`✗ ${rule} ${name}: anchor not found exactly once in ${file}`); bad++; continue; }
  let r;
  try {
    writeFileSync(p, text.replace(from, to));
    r = gate();
  } finally {
    writeFileSync(p, orig);
  }
  if (!readFileSync(p).equals(orig)) { console.error(`✗ ${rule}: ${file} not restored byte for byte`); process.exit(1); }
  const failed = r.stdout.split("\n").filter((l) => l.includes("[FAIL]")).map((l) => l.trim());
  const own = failed.filter((l) => l.startsWith(`[FAIL] ${rule} `));
  const other = failed.filter((l) => !l.startsWith(`[FAIL] ${rule} `));
  if (r.status === 0) { console.error(`✗ ${rule} ${name}: the gate stayed GREEN`); bad++; }
  else if (own.length === 0) { console.error(`✗ ${rule} ${name}: RED, but not for ${rule}: ${failed.join(" | ")}`); bad++; }
  else if (other.length) { console.error(`✗ ${rule} ${name}: RED for other rules too: ${other.join(" | ")}`); bad++; }
  else console.log(`RED  ${rule}  ${name.padEnd(52)} → ${own[0].replace("[FAIL] ", "").slice(0, 110)}`);
}

const after = gate();
if (after.status !== 0) { console.error("✗ the gate is not GREEN after restore"); process.exit(1); }
const left = git("status", "--porcelain", "--", ...files).stdout.trim();
const diff = git("diff", "--stat", "--", ...files).stdout.trim();
if (left || diff) { console.error(`✗ git shows changes after restore:\n${left}\n${diff}`); process.exit(1); }
if (bad) { console.error(`✗ ${bad} fault(s) not caught for their own rule`); process.exit(1); }
console.log(`✓ all ${FAULTS.length} faults (R1–R9) turned the gate RED for their own rule; every file restored byte for byte; git clean; gate GREEN again`);
