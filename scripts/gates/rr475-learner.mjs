// RR-475 (helper B) · AlmiCELPIP learner gate. Pure node: no install, no database, no network. Run: node scripts/gates/rr475-learner.mjs
// Each check carries its rule id; scripts/rr475/sabotage-learner.mjs breaks each rule once and proves only that rule goes RED.
// RED when:
//  S1 any file in src says "CLB 1–12" or "M/3–12" (the old scale), or code text gives the CLB as "(1–12)";
//  S2 a page that states the scale does not say 0–12, or the "M" note is gone;
//  S3 the level → CLB table is not exactly the official one (3–12 = CLB 3–12, 2 = CLB 1–2, 1 and 0 = none);
//  S4 the sign-in probe is not per path (reset on a new path, [path] deps), the header shows "Log in" before the probe
//     answers, or a plain <Link href="/login"> is left on a page;
//  S5 the home page or the practice hub does not show counts computed from the database (cached, null on failure), or a
//     page hand-types a bank total;
//  S6 the study plan page, its rules, its localStorage inputs or its sidebar link is missing, or it writes to the database;
//  S7 a CELPIP task has no one-screen lesson (structure, timing, mistakes), or /lessons is not in the sitemap;
//  S8 the estimate is not worded as an estimated CELPIP level with its CLB, the "no raw-score table / AlmiCELPIP
//     estimate" wording is gone, or /scores claims an accuracy figure;
//  S9 /clb-goals has no date read or no IRCC link.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const fails = [];
const ok = (rule, c, n) => { if (!c) fails.push(`${rule} ${n}`); console.log(`  [${c ? "PASS" : "FAIL"}] ${rule} ${n}`); };
const read = (p) => (existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p), "utf8") : "");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const walk = (d) => (!existsSync(d) ? [] : readdirSync(d).flatMap((n) => { const f = join(d, n); const st = statSync(f); return st.isDirectory() ? walk(f) : /\.(tsx?|jsx?|mdx?|json)$/.test(n) ? [f] : []; }));
const SRC = walk(join(ROOT, "src")).map((f) => [relative(ROOT, f).split(sep).join("/"), readFileSync(f, "utf8")]);

console.log("S1. no old scale text in src");
const OLD = /CLB 1\s*[–-]\s*12|M\s*\/\s*3\s*[–-]\s*12/;
const oldHits = SRC.filter(([, t]) => OLD.test(t)).map(([p]) => p);
ok("S1", oldHits.length === 0, `no "CLB 1–12" or "M/3–12" anywhere in src (${oldHits.length} files${oldHits.length ? ": " + oldHits.slice(0, 4).join(", ") : ""})`);
const codeHits = SRC.filter(([, t]) => /CLB[^\n"<]{0,30}\(\s*1\s*[–-]\s*12\s*\)/.test(strip(t))).map(([p]) => p);
ok("S1", codeHits.length === 0, `no code text gives the CLB as "(1–12)" (${codeHits.join(", ") || "none"})`);

console.log("S2. the scale is stated as 0–12, with the M note");
const SCALE_PAGES = ["src/app/page.tsx", "src/app/layout.tsx", "src/app/(app)/practice/page.tsx", "src/app/(auth)/signup/page.tsx", "src/app/pricing/page.tsx", "src/components/celpip-seo/kit.tsx", "src/components/celpip/CelpipSessionResult.tsx", "src/app/scores/page.tsx"];
const no012 = SCALE_PAGES.filter((p) => !/0–12/.test(strip(read(p))));
ok("S2", no012.length === 0, `every page that states the scale says 0–12 (${no012.join(", ") || "all"})`);
const scale = strip(read("src/lib/celpip/scale.ts"));
ok("S2", /export const CELPIP_SCALE = "0–12"/.test(scale) && /CELPIP_LEVEL_MIN = 0;/.test(scale) && /CELPIP_LEVEL_MAX = 12;/.test(scale), "scale.ts states the 0–12 scale");
ok("S2", /OLDER_M_NOTE =\s*"Older Paragon materials show “M”/.test(scale) && /\{OLDER_M_NOTE\}/.test(read("src/app/scores/page.tsx")) && /show &quot;M&quot;/.test(read("src/components/celpip-seo/kit.tsx")), "the note that older materials show \"M\" is shown");

console.log("S3. the official level → CLB mapping");
const table = scale.slice(scale.indexOf("OFFICIAL_LEVEL_TO_CLB"), scale.indexOf("]);", scale.indexOf("OFFICIAL_LEVEL_TO_CLB")));
const pairs = [...table.matchAll(/\{ level: (\d+), clb: (null|"[^"]*") \}/g)].map((m) => `${m[1]}:${m[2] === "null" ? "-" : m[2].slice(1, -1)}`);
const OFFICIAL = ["12:12", "11:11", "10:10", "9:9", "8:8", "7:7", "6:6", "5:5", "4:4", "3:3", "2:1–2", "1:-", "0:-"];
ok("S3", pairs.join(",") === OFFICIAL.join(","), `level → CLB is exactly the official table (${pairs.join(",")})`);
ok("S3", /export function clbForCelpipLevel[\s\S]{0,200}OFFICIAL_LEVEL_TO_CLB\.find/.test(scale), "clbForCelpipLevel reads only the official table");

console.log("S4. a signed-in learner never sees Log in");
const probe = strip(read("src/components/auth-probe.ts")), hook = strip(read("src/components/useSignedIn.ts"));
ok("S4", /if \(probedPath !== path\) \{\s*probe = null;\s*probedPath = path;/.test(probe), "the cached probe is reset when the path changes");
ok("S4", /usePathname\(\)/.test(hook) && /createPathProbe\(fetchSignedIn\)/.test(hook) && (hook.match(/\}, \[path\]\);/g) ?? []).length >= 2 && !/\}, \[\]\);/.test(hook), "both hooks ask per path with [path] deps");
const navTs = read("src/components/header-nav.ts"), auth = strip(read("src/components/HeaderAuthNav.tsx")), mm = strip(read("src/components/HeaderMobileMenu.tsx"));
ok("S4", /state === "out" \? SIGNED_OUT_NAV : SIGNED_OUT_NAV\.filter\(\(i\) => i\.href !== "\/login"\)/.test(navTs) && /navForState\(authState\)/.test(auth) && /navForState\(authState\)/.test(mm), "the header hides Log in until the probe says signed out");
const plainLogin = SRC.filter(([p, t]) => p !== "src/app/(auth)/login/page.tsx" && /<Link[^>]*href="\/login"/.test(strip(t))).map(([p]) => p);
ok("S4", plainLogin.length === 0, `no plain <Link href="/login"> left on a page (${plainLogin.join(", ") || "none"})`);
const awareFiles = ["src/app/page.tsx", "src/app/(auth)/signup/page.tsx", "src/app/(auth)/forgot-password/page.tsx", "src/app/(auth)/verify-email/page.tsx"];
ok("S4", awareFiles.every((p) => /<AuthAwareLink[\s\S]{0,120}href="\/login"[\s\S]{0,200}signedIn=\{\{ href: "\/(practice|account)"/.test(read(p))), "home, signup, forgot-password and verify-email send a signed-in learner on");

console.log("S5. counts computed from the database, not typed");
const server = strip(read("src/lib/celpip/bank-counts-server.ts")), counter = strip(read("src/lib/celpip/bank-counts.ts"));
ok("S5", /unstable_cache\(/.test(server) && /revalidate: BANK_COUNTS_REVALIDATE_SECONDS/.test(server) && /BANK_COUNTS_REVALIDATE_SECONDS = 3600/.test(server) && /return countBank\(rows\)/.test(server) && /catch \{\s*return null;/.test(server), "a cached (1 h) database read through countBank, null on failure");
ok("S5", /export function countBank\(rows: readonly BankRow\[\]\)/.test(counter) && !/@\/lib\/prisma|\bprisma\./.test(counter), "countBank is a pure function over rows");
const home = strip(read("src/app/page.tsx")), hub = strip(read("src/app/(app)/practice/page.tsx"));
ok("S5", [home, hub].every((t) => /await getBankCounts\(\)/.test(t) && /<BankCounts counts=\{counts\}/.test(t)), "the home page and the practice hub show the computed counts");
const TOTAL = /\b(\d{1,3}(?:,\d{3})+|\d{2,})\+?\s+(?:practice\s+|original\s+|full\s+)?(?:questions|items|tasks|tests|recordings|passages|prompts|mocks)\b/gi;
const typed = ["src/app/page.tsx", "src/app/(app)/practice/page.tsx", "src/app/pricing/page.tsx", "src/components/celpip/BankCounts.tsx", "src/app/layout.tsx"]
  .flatMap((p) => [...strip(read(p)).matchAll(TOTAL)].filter((m) => Number(m[1].replace(/,/g, "")) > 38).map((m) => `${p}: ${m[0]}`));
ok("S5", typed.length === 0, `no hand-typed bank totals in pages (official format counts up to 38 allowed) (${typed.join("; ") || "none"})`);

console.log("S6. the study plan");
const planLib = strip(read("src/lib/celpip/study-plan.ts")), planPage = strip(read("src/app/(app)/study-plan/page.tsx")), planClient = strip(read("src/app/(app)/study-plan/StudyPlanClient.tsx"));
ok("S6", /export function buildStudyPlan\(input: PlanInput\): Plan/.test(planLib) && /TARGET_MIN = 4;/.test(planLib) && /TARGET_MAX = 12;/.test(planLib) && /export function skillTrend/.test(planLib) && /export function dailySet/.test(planLib), "the plan rules exist (target 4–12, plan, daily set, trend)");
ok("S6", !/anthropic|@\/lib\/ai|openai/i.test(planLib + planPage + planClient), "the plan uses no AI");
ok("S6", /localStorage\.setItem\(STORAGE_KEY/.test(planClient) && /localStorage\.getItem\(STORAGE_KEY/.test(planClient) && /buildStudyPlan\(/.test(planClient), "the inputs are kept in localStorage and the plan is built from the rules");
ok("S6", /currentEstimates\(attempts\)/.test(planPage) && !/\.(create|update|upsert|delete|createMany|updateMany|deleteMany)\(/.test(planPage + planClient), "the page reads attempts and writes nothing");
ok("S6", /href: "\/study-plan"/.test(read("src/components/Sidebar.tsx")), "the signed-in sidebar links to the study plan");

console.log("S7. a one-screen lesson for every task");
const schema = read("prisma/schema.prisma");
const enumBody = (schema.match(/enum CelpipTaskType \{([\s\S]*?)\}/) ?? ["", ""])[1];
const taskTypes = [...enumBody.matchAll(/^\s*([A-Z_]+)\s*$/gm)].map((m) => m[1]);
const lessons = strip(read("src/lib/celpip/lessons.ts"));
const missing = taskTypes.filter((t) => !new RegExp(`\\n\\s*${t}: \\{\\s*\\n\\s*part: "`).test(lessons));
ok("S7", taskTypes.length === 20 && missing.length === 0, `every task type has a lesson (${taskTypes.length} types; missing: ${missing.join(", ") || "none"})`);
const count = (re) => (lessons.match(re) ?? []).length;
ok("S7", count(/\n\s*structure: \[/g) === 20 && count(/\n\s*timing: \[/g) === 20 && count(/\n\s*mistakes: \[/g) === 20, "each lesson has a structure, a timing plan and common mistakes");
const sitemap = read("src/lib/celpip/seo/sitemap-urls.ts");
ok("S7", existsSync(join(ROOT, "src/app/lessons/page.tsx")) && /push\("\/lessons"/.test(sitemap) && /push\("\/scores"/.test(sitemap) && /push\("\/clb-goals"/.test(sitemap), "/lessons, /scores and /clb-goals exist and are in the sitemap");

console.log("S8. the estimate wording");
ok("S8", /return `Estimated CELPIP level \$\{level\} \(= \$\{clb \?\? NOT_ENOUGH_TO_ASSESS\}\)`;/.test(scale), "the midpoint is worded \"Estimated CELPIP level n (= CLB n)\"");
const est = strip(read("src/components/celpip/ClbEstimate.tsx"));
ok("S8", /estimateLevelLabel\(estimate\.clb\)/.test(est) && /clbForCelpipLevel\(estimate\.clb\)/.test(est) && /an AlmiCELPIP estimate, not an official CELPIP result\. Paragon publishes no raw-score table\./.test(est), "ClbEstimate shows the CELPIP level and CLB side by side and says it is our estimate");
ok("S8", /NO_RAW_TABLE_NOTE =\s*"Paragon publishes no table that turns a raw Listening or Reading score into a level/.test(scale), "scale.ts says Paragon publishes no raw-score table");
const scores = strip(read("src/app/scores/page.tsx"));
ok("S8", /\{NO_RAW_TABLE_NOTE\}/.test(scores) && /We have not measured how closely our estimates match real CELPIP results/.test(scores) && /four dimensions/.test(scores), "/scores explains how we score and claims no accuracy");
ok("S8", !/\d+\s*%\s*(?:accura|within|match|of (?:our|the) (?:scores|estimates))/i.test(scores + est + home), "no accuracy percentage is claimed");

console.log("S9. CLB goals by program");
const goalsPage = strip(read("src/app/clb-goals/page.tsx")), goals = strip(read("src/lib/celpip/clb-goals.ts"));
ok("S9", /CLB_GOALS_DATE_READ = "18 December 2026"/.test(goals) && /\{CLB_GOALS_DATE_READ\}/.test(goalsPage), "the date read is shown");
ok("S9", /https:\/\/www\.canada\.ca\/en\/immigration-refugees-citizenship\//.test(goals) && /IRCC_LINKS\.map/.test(goalsPage) && /Check IRCC/.test(goalsPage), "a \"check IRCC\" link is shown");

console.log(fails.length ? `\nRR-475 LEARNER GATE FAIL (${fails.length})` : "\nRR-475 LEARNER GATE PASS");
process.exit(fails.length ? 1 : 0);
