// RR-457 gate (18 Dec 2026): every CELPIP countdown reads the time left from a deadline, never from a per-tick tally.
// Live, 16 minutes into a mock with the tab in the background, the Listening clock still showed 24:05: Chrome slows a hidden
// tab's timers, and the clock subtracted one per tick. A section must end at zero by the real clock.
//   node scripts/gates/rr457-celpip-clock.mjs       → GREEN or RED
//   node scripts/rr457/sabotage.mjs                  → each injected fault must turn this gate RED
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };

const lib = read("src/lib/celpip/countdown.ts");
ok(/export function secondsUntil\(deadlineMs: number, atMs: number\): number \{\s*return Math\.max\(0, Math\.ceil\(\(deadlineMs - atMs\) \/ 1000\)\);/.test(lib), "A1 countdown.ts: secondsUntil must be max(0, ceil((deadline - now) / 1000))");
ok(/export function deadlineFrom\(secondsLeft: number, fromMs: number\): number \{\s*return fromMs \+ Math\.max\(0, secondsLeft\) \* 1000;/.test(lib), "A2 countdown.ts: deadlineFrom must be from + secondsLeft * 1000");

const timer = read("src/components/celpip/FullTestTimer.tsx");
ok(/const deadline = deadlineFrom\(secondsLeft, nowMs\(\)\);/.test(timer), "B1 FullTestTimer: the deadline is fixed from the server's secondsLeft");
ok(/setLeft\(secondsUntil\(deadline, nowMs\(\)\)\)/.test(timer), "B2 FullTestTimer: each sync reads the time left from the deadline");
ok(/document\.addEventListener\("visibilitychange", sync\)/.test(timer), "B3 FullTestTimer: the clock re-syncs when the tab is shown again");
ok(/\}, \[secondsLeft\]\);/.test(timer), "B4 FullTestTimer: a new server secondsLeft resets the deadline");

const comp = read("src/components/celpip/CelpipComposer.tsx");
const cd = comp.slice(comp.indexOf("function useCountdown("), comp.indexOf("function useCountdown(") + 1200);
ok(/const deadline = deadlineFrom\(leftRef\.current, nowMs\(\)\);/.test(cd) && /secondsUntil\(deadline, nowMs\(\)\)/.test(cd), "C1 useCountdown: reads the time left from a deadline");

// D · no countdown anywhere in the components subtracts one per tick
for (const f of ["src/components/celpip/FullTestTimer.tsx", "src/components/celpip/CelpipComposer.tsx"]) {
  const src = read(f);
  ok(!/set\w+\(\(\w+\) => Math\.max\(0, \w+ - 1\)\)/.test(src), `D1 ${f}: a countdown subtracts one per tick (falls behind in a hidden tab)`);
}

if (fails.length) { for (const f of fails) console.error(`✗ ${f}`); console.error(`RR-457 CELPIP clock gate RED — ${fails.length}`); process.exit(1); }
console.log("✓ RR-457 CELPIP clock gate GREEN — every countdown reads from a deadline and re-syncs when the tab is shown");
