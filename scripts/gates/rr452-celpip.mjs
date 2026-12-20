// RR-452 · AlmiCELPIP gate: a real section clock in the mock, no false lines, a header that knows who is signed in, a picker that
// prefers items the learner has not done. Pure node (no install, no database), run in the Vercel build. Run: node scripts/gates/rr452-celpip.mjs
// RED when:
//  A. the mock has no per-skill countdown (session page, server expiry, Writing on time-up) or the minutes are not stated on the mock page;
//  B. a customer-facing line says Listening/Reading are free without "3 days", or calls the mock "full mock" / "full-length practice
//     across all four skills";
//  C. the header hard-codes "Log in" or the 48-hour button for everyone;
//  D. the item picker is a blind Math.random.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const fails = [];
const ok = (c, n) => { if (!c) fails.push(n); console.log(`  [${c ? "PASS" : "FAIL"}] ${n}`); };
const read = (p) => (existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p), "utf8") : "");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1").replace(/\{\s*\}/g, "");

console.log("A. real countdown in the mock");
const clock = strip(read("src/lib/celpip/mock-clock.ts"));
ok(/MOCK_SECTION_MINUTES[^=]*= Object\.freeze\(\{ LISTENING: \d+, READING: \d+, WRITING: \d+, SPEAKING: \d+ \}\)/.test(clock), "mock-clock.ts states minutes for every skill");
ok(/MOCK_SECTION_MINUTES\[subTest\] \* 60_000/.test(clock) && /export function nextSectionStep/.test(clock), "a section's deadline is its minutes from its first attempt, and the next skill is found");
const sess = strip(read("src/lib/celpip/session.ts"));
ok(/export function mockSectionSecondsLeft/.test(sess) && /export async function expireMockSection/.test(sess), "session.ts has the mock clock and the server-side section end");
ok(/mockSectionSecondsLeft\(session, now\) !== 0\) return;/.test(sess), "the server never ends a section while its clock still runs");
const rawSess = read("src/lib/celpip/session.ts");
ok(/answers: \{\}/.test(rawSess.slice(rawSess.indexOf("export async function expireMockSection"))) && !/evaluateWriting|evaluateSpeaking/.test(sess.slice(sess.indexOf("expireMockSection"))), "at time-up the server marks Listening/Reading with no answers and calls no AI");
const page = strip(read("src/app/(app)/practice/session/[sessionId]/page.tsx"));
ok(/mockSectionSecondsLeft\(session\) === 0/.test(page) && /expireMockSection\(sessionId, user\.id\)/.test(page), "the session page ends an expired section on load (reload-safe)");
ok(/<FullTestTimer key=\{current\.subTest\} secondsLeft=\{mockLeft\} finish=\{endSection\}(?: restart=\{startAgain\})? \/>/.test(page), "the session page shows the section countdown and ends the section at zero"); // RR-475: an optional restart={startAgain} (the ask-first "Start again") is allowed
const comp = strip(read("src/components/celpip/CelpipComposer.tsx"));
ok((comp.match(/useTimeUp\(/g) ?? []).length >= 5 && /useTimeUp\(\(\) => \{ if \(!submitting && text\.trim\(\)\) void submit\(\{ text \}\); \}\);/.test(comp), "Listening, Reading and Writing submit what they have at time-up");
const mockPage = read("src/app/(app)/practice/mock/page.tsx");
ok(/Listening \{M\.LISTENING\} min · Reading \{M\.READING\} min · Writing \{M\.WRITING\} min · Speaking \{M\.SPEAKING\} min/.test(mockPage), "the mock page states each skill's minutes");

console.log("B. no false lines on customer-facing pages");
const SKIP = /node_modules|\.next|[\\/](seed|seeds|fixtures|generated|__tests__|factory|content)[\\/]|\.test\./i;
const walk = (d) => !existsSync(d) ? [] : readdirSync(d).flatMap((n) => { const f = join(d, n); if (SKIP.test(f)) return []; const st = statSync(f); return st.isDirectory() ? walk(f) : /\.(tsx?|jsx?|mdx?)$/.test(n) ? [f] : []; });
const files = walk(join(ROOT, "src")).map((f) => [relative(ROOT, f).split(sep).join("/"), strip(readFileSync(f, "utf8"))]);
const lines = files.flatMap(([p, t]) => t.split("\n").map((l, i) => [p, i + 1, l]));
// the time must be stated INSIDE the Listening/Reading phrase itself (a "48 hours" elsewhere on the line does not excuse it)
const LR_SEG = /(?:Listening (?:&amp;|&|and) Reading|L&R)[^."·]{0,80}|free,? auto-marked Listening[^."·]{0,80}/gi;
const lrFree = lines.filter(([, , l]) => (l.match(LR_SEG) ?? []).some((seg) => /\bfree\b/i.test(seg) && !/3 days|48 hours/i.test(seg)));
ok(lrFree.length === 0, `no line says Listening & Reading are free without saying for how long (${lrFree.length} found)`);
for (const [p, n, l] of lrFree.slice(0, 5)) console.log(`      ${p}:${n}: ${l.trim().slice(0, 120)}`);
const fullMock = lines.filter(([, , l]) => /Full mock for CELPIP|Full-length practice across all four|Begin full mock|>Full mock</i.test(l));
ok(fullMock.length === 0, `no line calls the mock a "full mock" or "full-length practice across all four skills" (${fullMock.length} found)`);
for (const [p, n, l] of fullMock.slice(0, 5)) console.log(`      ${p}:${n}: ${l.trim().slice(0, 120)}`);

console.log("C. the header shows who is signed in");
const gh = strip(read("src/components/GlobalHeader.tsx")), mm = strip(read("src/components/HeaderMobileMenu.tsx")), nav = read("src/components/header-nav.ts");
const auth = strip(read("src/components/HeaderAuthNav.tsx")), me = strip(read("src/app/api/me/route.ts"));
ok(!/Log in|Try free for 48 hours|PRODUCT_NAV/.test(gh + mm), "GlobalHeader and the mobile menu hard-code no Log in / 48-hour button");
ok(/SIGNED_IN_NAV[\s\S]*label: "Account"/.test(nav) && !/SIGNED_IN_NAV = \[[^\]]*Log in/.test(nav), "signed in, the header lists Account (and not Log in)");
// RR-480c: the stricter form (hidden until /api/me says signed out, so no flash) also passes; the old form (hidden once signed in) still does.
const hidesWhenIn = (src) => (/useSignedIn\(\)/.test(src) && /signedIn \? null/.test(src)) || (/useAuthState\(\)/.test(src) && /authState !== "out" \? null/.test(src));
ok(hidesWhenIn(auth) && hidesWhenIn(mm), "desktop and mobile hide the 48-hour button when signed in");
ok(/getCurrentUser\(\)/.test(me) && /loggedIn: Boolean\(user\)/.test(me), "/api/me answers whether someone is signed in");

console.log("D. the picker prefers items the learner has not done");
const pick = strip(read("src/lib/celpip/pick.ts"));
const pickFn = sess.slice(sess.indexOf("async function pickItemId"), sess.indexOf("async function pickPracticeStart"));
ok(/chooseItem\(/.test(pickFn) && /seen: new Set\(done\.map/.test(pickFn) && !/Math\.random/.test(pickFn), "pickItemId passes the learner's done items to chooseItem (no blind Math.random)");
ok(/!want\.seen\.has\(i\.id\)/.test(pick) && /tiers\.find\(\(t\) => t\.length > 0\)/.test(pick), "chooseItem serves never-done items first");

console.log(fails.length ? `\nRR-452 CELPIP GATE FAIL (${fails.length})` : "\nRR-452 CELPIP GATE PASS");
process.exit(fails.length ? 1 : 0);
