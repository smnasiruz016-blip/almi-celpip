// RR-452 · one-off copy fix for the 2 false claims (inventory §CELPIP 8). Each replacement must match exactly once; the gate
// scripts/gates/rr452-celpip.mjs keeps them from coming back. Run once: node scripts/rr452/copy-fix.mjs
//
// Claim 1 ("Listening & Reading free"): the code makes L&R free for 3 days from the learner's first Listening or Reading set
// (FREE_ACCESS_DAYS = 3, plans.ts; started by openPractice), and also inside the free 48 hours. RR-452 changes the LINE, not the code.
// Claim 2 ("Full mock" / "Full-length practice across all four skills"): the mock is now timed (mock-clock.ts) but is one practice item
// per part, so it is called a timed mock; "full-length" is kept only for the full Listening and Reading tests, which are.
import { readFileSync, writeFileSync } from "node:fs";

const LR = "Listening & Reading practice free for 3 days from your first set";
const EDITS = {
  "src/app/page.tsx": [
    ['"Free, auto-marked Listening and Reading practice",', '"Auto-marked Listening and Reading practice, free for 3 days from your first set",'],
    ['"Full mock for CELPIP-General and CELPIP-General LS",', '"A timed mock in test order for CELPIP-General and CELPIP-General LS (subscription)",'],
    ["cancel anytime · Listening &amp; Reading free · Original material", `cancel anytime · ${LR.replace("&", "&amp;")} · Original material`],
    ["Listening and Reading are auto-marked and free to practise. Writing and Speaking are graded", "Listening and Reading are auto-marked, and free to practise for 3 days from your first set. Writing and Speaking are graded"],
    ["Choose which CELPIP you&apos;re taking and your full mock runs the matching skills.", "Choose which CELPIP you&apos;re taking and your timed mock runs the matching skills."],
  ],
  "src/app/(app)/practice/page.tsx": [
    ["Listening and Reading are auto-marked and free to practise. Writing and Speaking are graded", "Listening and Reading are auto-marked, and free to practise for 3 days from your first set. Writing and Speaking are graded"],
    ['<h2 className="text-lg font-semibold text-almi-ink">Full mock</h2>', '<h2 className="text-lg font-semibold text-almi-ink">Timed mock</h2>'],
    ["Start full mock →", "Start timed mock →"],
  ],
  "src/app/pricing/page.tsx": [
    ["Honest AI feedback on CELPIP Writing and Speaking, full-length practice, and per-skill estimates", "Honest AI feedback on CELPIP Writing and Speaking, full-length timed Listening and Reading tests, a timed mock, and per-skill estimates"],
    ['"Full-length practice across all four skills",', '"Full-length timed Listening and Reading tests, and a timed mock across all four skills",'],
    ["One subscription. Honest AI feedback and full-length practice. Cancel anytime.", "One subscription. Honest AI feedback, full-length Listening and Reading tests and a timed mock. Cancel anytime."],
  ],
  "src/app/(app)/practice/mock/page.tsx": [
    ['<h1 className="text-3xl font-semibold text-almi-ink">Full mock</h1>', '<h1 className="text-3xl font-semibold text-almi-ink">Timed mock</h1>'],
    ["A full-length practice run in CELPIP order, in one sitting. CELPIP-General covers all four\n        skills", "A timed practice run in CELPIP order, in one sitting: one practice item for every part. CELPIP-General covers all four\n        skills"],
    ["The full mock includes AI feedback and is part of a subscription.", "The timed mock includes AI feedback and is part of a subscription."],
    ['{inProgress ? "Start a new mock →" : "Begin full mock →"}', '{inProgress ? "Start a new mock →" : "Begin timed mock →"}'],
  ],
};

let bad = 0;
for (const [file, pairs] of Object.entries(EDITS)) {
  let s = readFileSync(file, "utf8");
  const crlf = s.includes("\r\n");
  s = s.replace(/\r\n/g, "\n");
  for (const [a, b] of pairs) {
    const n = s.split(a).length - 1;
    if (n !== 1) { console.log(`MISS (${n}x) ${file}: ${a.slice(0, 70)}`); bad++; continue; }
    s = s.replace(a, b);
  }
  writeFileSync(file, crlf ? s.replace(/\n/g, "\r\n") : s);
}
console.log(bad ? `${bad} missed` : "all applied");
process.exit(bad ? 1 : 0);
