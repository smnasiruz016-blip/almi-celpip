// RR-452 · RED/GREEN proof for scripts/gates/rr452-celpip.mjs and scripts/rr452/rr452.test.ts. Each fault is injected into one file, the
// check must go RED, then the file's exact bytes are written back and the check must go GREEN again. Run: node scripts/rr452/sabotage.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const GATE = ["node", ["scripts/gates/rr452-celpip.mjs"]];
const TEST = [process.platform === "win32" ? "npx.cmd" : "npx", ["tsx", "scripts/rr452/rr452.test.ts"]];
const run = ([cmd, args]) => spawnSync(cmd, args, { encoding: "utf8", windowsHide: true, shell: process.platform === "win32" && cmd.endsWith(".cmd") });
const red = (r) => r.status !== 0 || /FAIL/.test(r.stdout);

const FAULTS = [
  ["the session page drops the mock countdown", "src/app/(app)/practice/session/[sessionId]/page.tsx", (s) => s.replace("<FullTestTimer key={current.subTest} secondsLeft={mockLeft} finish={endSection} restart={startAgain} />", "<span />"), GATE],
  ["the page no longer ends an expired section on load", "src/app/(app)/practice/session/[sessionId]/page.tsx", (s) => s.replace("if (mockSectionSecondsLeft(session) === 0) {", "if (false) {"), GATE],
  ["the server ends a section early", "src/lib/celpip/session.ts", (s) => s.replace("if (mockSectionSecondsLeft(session, now) !== 0) return;", "if (mockSectionSecondsLeft(session, now) === null) return;"), GATE],
  ["Writing ignores time-up", "src/components/celpip/CelpipComposer.tsx", (s) => s.replace("useTimeUp(() => { if (!submitting && text.trim()) void submit({ text }); });", ""), GATE],
  ['"Listening & Reading free" without a time comes back', "src/app/page.tsx", (s) => s.replace("Listening &amp; Reading practice free for 3 days from your first set", "Listening &amp; Reading free"), GATE],
  ['"Full mock for CELPIP" comes back', "src/app/page.tsx", (s) => s.replace('"A timed mock in test order for CELPIP-General and CELPIP-General LS (subscription)",', '"Full mock for CELPIP-General and CELPIP-General LS",'), GATE],
  ["the header hard-codes Log in again", "src/components/GlobalHeader.tsx", (s) => s.replace("<HeaderAuthNav />", '<a href="/login">Log in</a>'), GATE],
  ["the picker goes blind again", "src/lib/celpip/session.ts", (s) => s.replace('return chooseItem(items, { difficulty, exclude: new Set(excludeIds), seen: new Set(done.map((d) => d.itemId)) });', "return items.length ? items[Math.floor(Math.random() * items.length)].id : null;"), GATE],
  ["the clock ignores the minutes (unit test)", "src/lib/celpip/mock-clock.ts", (s) => s.replace("MOCK_SECTION_MINUTES[subTest] * 60_000", "MOCK_SECTION_MINUTES[subTest] * 6_000"), TEST],
  ["chooseItem ignores what was done (unit test)", "src/lib/celpip/pick.ts", (s) => s.replace("items.filter((i) => i.difficulty === want.difficulty && fresh(i) && !want.seen.has(i.id)),", "items.filter((i) => i.difficulty === want.difficulty && fresh(i)),"), TEST],
];

let bad = 0;
for (const [name, file, inject, check] of FAULTS) {
  const orig = readFileSync(file);
  const changed = inject(orig.toString("utf8"));
  if (changed === orig.toString("utf8")) { console.log(`  NOT INJECTED  ${name}`); bad++; continue; }
  writeFileSync(file, changed);
  let r1;
  try { r1 = run(check); } finally { writeFileSync(file, orig); }
  const r2 = run(check);
  const okay = red(r1) && !red(r2) && readFileSync(file).equals(orig);
  if (!okay) bad++;
  console.log(`  ${okay ? "PASS" : "FAIL"}  ${name}: RED ${red(r1) ? "yes" : "NO"} → restored → GREEN ${!red(r2) ? "yes" : "NO"}`);
}
console.log(bad ? `\nSABOTAGE FAIL (${bad})` : `\nSABOTAGE PASS (${FAULTS.length} faults, each RED then GREEN)`);
process.exit(bad ? 1 : 0);
