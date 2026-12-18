// RR-457 sabotage: inject each fault, the gate must go RED; restore the exact bytes, the gate must go GREEN.
//   node scripts/rr457/sabotage.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = join(import.meta.dirname, "..", "..");
const GATE = join(ROOT, "scripts", "gates", "rr457-celpip-clock.mjs");
const run = () => spawnSync(process.execPath, [GATE], { encoding: "utf8", windowsHide: true });
const FAULTS = [
  ["tally-timer", "src/components/celpip/FullTestTimer.tsx", "const sync = () => setLeft(secondsUntil(deadline, nowMs()));", "const sync = () => setLeft((s) => Math.max(0, s - 1));"],
  ["no-resync", "src/components/celpip/FullTestTimer.tsx", 'document.addEventListener("visibilitychange", sync);', ""],
  ["deadline-off-by-60", "src/lib/celpip/countdown.ts", "return fromMs + Math.max(0, secondsLeft) * 1000;", "return fromMs + Math.max(0, secondsLeft) * 1000 + 60_000;"],
  ["floor-not-ceil", "src/lib/celpip/countdown.ts", "Math.ceil((deadlineMs - atMs) / 1000)", "Math.floor((deadlineMs - atMs) / 1000)"],
  ["tally-composer", "src/components/celpip/CelpipComposer.tsx", "const v = secondsUntil(deadline, nowMs());", "const v = Math.max(0, leftRef.current - 1);"],
  ["stale-deadline", "src/components/celpip/FullTestTimer.tsx", "}, [secondsLeft]);", "}, []);"],
];
let bad = 0;
if (run().status !== 0) { console.error("✗ the gate is not GREEN before sabotage"); process.exit(1); }
for (const [name, file, from, to] of FAULTS) {
  const p = join(ROOT, file);
  const orig = readFileSync(p);
  const text = orig.toString("utf8");
  if (text.split(from).length !== 2) { console.error(`✗ ${name}: anchor not found exactly once in ${file}`); bad++; continue; }
  try {
    writeFileSync(p, text.replace(from, to));
    const r = run();
    if (r.status === 0) { console.error(`✗ ${name}: the gate stayed GREEN`); bad++; }
    else console.log(`RED   ${name.padEnd(20)} → ${(r.stderr.split("\n")[0] || "").slice(0, 100)}`);
  } finally {
    writeFileSync(p, orig);
  }
  if (!readFileSync(p).equals(orig)) { console.error(`✗ ${name}: ${file} not restored byte for byte`); process.exit(1); }
}
const after = run();
if (after.status !== 0) { console.error("✗ the gate is not GREEN after restore"); process.exit(1); }
if (bad) { console.error(`✗ ${bad} fault(s) not caught`); process.exit(1); }
console.log(`✓ all ${FAULTS.length} faults turned the gate RED; every file restored byte for byte; gate GREEN again`);
