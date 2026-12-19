// RR-475 (helper B) · sabotage proof for scripts/gates/rr475-learner.mjs. Pure node, offline.
// For each rule: inject one fault into one file, run the gate, and require (a) the gate exits RED and (b) the ONLY rule
// that fails is the one sabotaged. Every file is restored byte for byte in a finally block, and git status must be the
// same afterwards as before. Run: node scripts/rr475/sabotage-learner.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync, execFileSync } from "node:child_process";

const ROOT = process.cwd();
const GATE = join(ROOT, "scripts", "gates", "rr475-learner.mjs");

const runGate = () => {
  const r = spawnSync(process.execPath, [GATE], { cwd: ROOT, encoding: "utf8", windowsHide: true });
  const failed = new Set([...(r.stdout ?? "").matchAll(/\[FAIL\] (S\d)/g)].map((m) => m[1]));
  return { code: r.status, failed };
};
const gitStatus = () => execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8", windowsHide: true });

/** [rule, file, find (string or RegExp), replace, what] */
const FAULTS = [
  ["S1", "src/lib/celpip/types.ts", "on a 0–12 scale (levels 3–12 = CLB 3–12", "on the CLB 1-12 scale (levels 3–12 = CLB 3–12", "the old \"CLB 1-12\" comes back in a comment"],
  ["S2", "src/app/(auth)/signup/page.tsx", "estimate on the CELPIP 0–12 scale, with its CLB", "estimate on the CELPIP scale, with its CLB", "signup stops stating 0–12"],
  ["S3", "src/lib/celpip/scale.ts", '{ level: 2, clb: "1–2" }', '{ level: 2, clb: "2" }', "level 2 mapped to CLB 2"],
  ["S4", "src/components/useSignedIn.ts", "}, [path]);", "}, []);", "a hook asks once per page load again"],
  ["S4", "src/components/auth-probe.ts", "if (probedPath !== path) {", "if (probedPath === null) {", "the probe is no longer reset on a new path"],
  ["S5", "src/app/page.tsx", "Original practice for all four skills", "Over 300 original questions for all four skills", "a hand-typed bank total on the home page"],
  ["S5", "src/lib/celpip/bank-counts-server.ts", /catch \{(\s*)return null;/, "catch {$1return { items: { LISTENING: 1 } } as never;", "a failed read returns a made-up count"],
  ["S6", "src/components/Sidebar.tsx", 'href: "/study-plan"', 'href: "/practice"', "the study plan drops out of the signed-in navigation"],
  ["S7", "src/lib/celpip/lessons.ts", "  SPEAKING_UNUSUAL_SITUATION: {", "  SPEAKING_UNUSUAL_SITUATION_OLD: {", "Speaking Task 8 loses its lesson"],
  ["S8", "src/lib/celpip/scale.ts", "`Estimated CELPIP level ${level} (= ", "`~CLB ${level} (= ", "the estimate is no longer worded as a CELPIP level"],
  ["S9", "src/app/clb-goals/page.tsx", "{CLB_GOALS_DATE_READ}", "recently", "the CLB goals lose their date read"],
];

const before = gitStatus();
const base = runGate();
if (base.code !== 0) {
  console.log(`SABOTAGE ABORTED: the gate is not GREEN before sabotage (failed: ${[...base.failed].join(", ")})`);
  process.exit(2);
}
console.log("baseline: gate GREEN");

let bad = 0;
for (const [rule, file, find, replace, what] of FAULTS) {
  const abs = join(ROOT, file);
  const original = readFileSync(abs);
  try {
    const text = original.toString("utf8");
    const hit = typeof find === "string" ? text.includes(find) : find.test(text);
    if (!hit) { bad++; console.log(`  [BROKEN] ${rule} ${what}: the fault's anchor is not in ${file}`); continue; }
    writeFileSync(abs, typeof find === "string" ? text.replace(find, replace) : text.replace(find, replace));
    const r = runGate();
    const only = r.failed.size === 1 && r.failed.has(rule);
    if (r.code === 1 && only) console.log(`  [RED as it must] ${rule} ${what} (${file})`);
    else { bad++; console.log(`  [NOT CAUGHT] ${rule} ${what}: exit ${r.code}, failed rules ${[...r.failed].join(", ") || "none"}`); }
  } finally {
    writeFileSync(abs, original);
  }
}

const after = runGate();
const statusSame = gitStatus() === before;
console.log(`after restore: gate ${after.code === 0 ? "GREEN" : "RED"}; git status ${statusSame ? (before === "" ? "clean" : "unchanged from before") : "CHANGED"}`);
if (after.code !== 0 || !statusSame) bad++;
console.log(bad ? `\nRR-475 LEARNER SABOTAGE FAIL (${bad})` : `\nRR-475 LEARNER SABOTAGE PASS: ${FAULTS.length} faults, each RED for its own rule only; every file restored`);
process.exit(bad ? 1 : 0);
