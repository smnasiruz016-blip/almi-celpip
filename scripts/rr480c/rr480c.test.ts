// RR-480c · offline proof: a signed-in learner never sees "Try free for 48 hours" (no database, no network).
//   npx tsx scripts/rr480c/rr480c.test.ts
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { trialTextFor, withoutTrial, TRIAL_PHRASE } from "../../src/lib/billing/trial-text";
import { OFFER_LINE } from "../../src/lib/billing/offer";
import { edgeVoiceFor } from "../../src/lib/celpip/dialogue";

// RR-480c (build fix): the build-time speakers check reads the LIVE bank. After the RR-475 write (19 Dec) every build went RED:
// 8 of the pack's voices were not known names. Every voice the RR-475 pack uses must map to itself.
{
  const pack = readFileSync("src/content/factory/rr475/CELPIP_pack_LISTENING_READING.json", "utf8");
  const voices = [...new Set(pack.match(/"[a-z]{2}-[A-Z]{2}-[A-Za-z]+Neural"/g) ?? [])].map((v) => v.slice(1, -1));
  const unmapped = voices.filter((v) => edgeVoiceFor(v) !== v);
  const ok = voices.length >= 12 && unmapped.length === 0;
  console.log(`  ${ok ? "PASS" : "FAIL"}  every voice in the RR-475 pack maps to itself (${voices.length} voices)${ok ? "" : `\n        unmapped: ${unmapped.join(", ")}`}`);
  if (!ok) process.exitCode = 1;
}

let passed = 0, failed = 0;
const t = (name: string, fn: () => void) => {
  try { fn(); passed++; console.log(`  PASS  ${name}`); }
  catch (e) { failed++; process.exitCode = 1; console.log(`  FAIL  ${name}\n        ${String((e as Error).message).split("\n")[0]}`); }
};

t("signed in: the offer line loses the trial clause and keeps the price", () => {
  assert.equal(trialTextFor("in", OFFER_LINE), "$12/month. Cancel anytime.");
});
t("before /api/me answers: no trial words either (no flash for a signed-in learner)", () => {
  assert.ok(!trialTextFor("unknown", OFFER_LINE).includes(TRIAL_PHRASE));
});
t("signed out: the owner's offer line is unchanged", () => {
  assert.equal(trialTextFor("out", OFFER_LINE), OFFER_LINE);
});
t("every home-page offer sentence reads cleanly without the trial clause", () => {
  assert.equal(withoutTrial("Try free for 48 hours, no card. Then $12/month, cancel anytime"), "$12/month, cancel anytime");
  assert.equal(withoutTrial("Real CELPIP skills, honest per-skill CLB estimates, original material. Try free for 48 hours, no card. Then $12/month."), "Real CELPIP skills, honest per-skill CLB estimates, original material. $12/month.");
  assert.equal(withoutTrial("Try free for 48 hours"), "");
});

// ── every public page: the phrase renders only behind the sign-in probe ────────────────────────────
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(f) ? [p] : []; });
// (auth) pages redirect a signed-in visitor; (app) pages need a session and carry no offer.
const files = [...walk("src/app"), ...walk("src/components")].filter((f) => !/[\\/]\(auth\)[\\/]/.test(f));

function bareOffers(file: string): string[] {
  const src = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const out: string[] = [];
  let i = -1;
  while ((i = src.indexOf(TRIAL_PHRASE, i + 1)) !== -1) {
    const line = src.slice(src.lastIndexOf("\n", i) + 1, src.indexOf("\n", i));
    const before = src.slice(0, i);
    if (/^\s*(\/\/|\*|\{\/\*)/.test(line)) continue; // a comment
    const lastOpen = Math.max(before.lastIndexOf("<TrialText>"), before.lastIndexOf("<AuthAwareLink"));
    const lastClose = Math.max(before.lastIndexOf("</TrialText>"), before.lastIndexOf("</AuthAwareLink>"));
    if (lastOpen > lastClose) continue; // inside the probe-aware text or link
    if (/\buser \?/.test(line) || /!isLoggedIn \?/.test(before.slice(-600))) continue; // a server branch for signed-out only
    // a data string: allowed only when every place the file renders that data goes through <TrialText>
    if (/^\s*(a: )?"/.test(line)) {
      const arr = before.slice(before.lastIndexOf("const ")).match(/^const (\w+)/)?.[1];
      if (arr === "PRICING_LINES" && src.includes("<TrialText>{line}</TrialText>") && !/<span>\{line\}<\/span>/.test(src)) continue;
      if (arr === "FAQ" && /<TrialText( signedIn=\{[^}]*\})?>\{f\.a\}<\/TrialText>/.test(src) && !/<dd[^>]*>\{f\.a\}</.test(src)) continue;
    }
    out.push(`${file.replace(/\\/g, "/")}: ${line.trim().slice(0, 90)}`);
  }
  return out;
}

t("no public page draws \"Try free for 48 hours\" without asking /api/me first", () => {
  const bare = files.flatMap(bareOffers);
  assert.deepEqual(bare, [], `${bare.length} bare: ${bare.join(" | ")}`);
});

// RR-480c follow-up: the header draws the offer through GET_STARTED_LABEL (a .ts constant the scan above cannot see). It defaulted to
// "signed out" until /api/me answered, so a signed-in learner saw the button flash in the live HTML (seen 20 Dec after #32 went live).
t("both header menus draw the 48-hour button only once /api/me says signed out (no flash)", () => {
  for (const f of ["src/components/HeaderAuthNav.tsx", "src/components/HeaderMobileMenu.tsx"]) {
    const src = readFileSync(f, "utf8").replace(/\r\n/g, "\n");
    assert.ok(src.includes("GET_STARTED_LABEL"), `${f} draws the button`);
    assert.ok(/\{authState !== "out" \? null : \(/.test(src), `${f}: the button is not gated on authState === "out"`);
    assert.ok(!/\{signedIn \? null : \(/.test(src), `${f}: still gated on useSignedIn (false until the probe answers)`);
  }
});

t("a /signup link waits for the probe, like /login (a signed-in learner never sees it, not even for a moment)", () => {
  const src = readFileSync("src/components/AuthAwareLink.tsx", "utf8");
  assert.ok(/state === "unknown" && \(href === "\/login" \|\| href === "\/signup"\)/.test(src));
});

t("the pricing page heading has a signed-in version without the offer", () => {
  const src = readFileSync("src/app/pricing/page.tsx", "utf8");
  assert.ok(/<h1[^>]*>\{user \? "\$12\/month\. Cancel anytime\." :/.test(src));
});

// RR-495 · the scan above looks for "Try free for 48 hours" only; the hero line said "Free for 48 hours, no card…" and /pricing said
// "No card for the free 48 hours" and named the trial in its tab title, all to a signed-in learner. Any wording of the free 48 hours on
// a public page must sit behind the probe (<TrialText>/<AuthAwareLink>) or the server user.
const FREE48 = /\b(free for 48 hours|free 48 hours|48 hours free|try free)\b/i;
function bareFree48(file: string): string[] {
  const src = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  return src.split("\n").flatMap((line, n) => {
    if (!FREE48.test(line) || /^\s*(\/\/|\*|\{\/\*)/.test(line)) return [];
    if (/<TrialText\b|<\/TrialText>|<AuthAwareLink\b/.test(line) || /\buser \?|!user &&/.test(line)) return [];
    const before = src.split("\n").slice(0, n).join("\n");
    if (Math.max(before.lastIndexOf("<TrialText"), before.lastIndexOf("<AuthAwareLink")) > Math.max(before.lastIndexOf("</TrialText>"), before.lastIndexOf("</AuthAwareLink>"))) return [];
    if (/!isLoggedIn \?/.test(before.slice(-600))) return [];
    if (/^\s*(a: )?"/.test(line) && /const (FAQ|PRICING_LINES) = \[[^\]]*$/.test(before.slice(before.lastIndexOf("const ")))) return []; // rendered via <TrialText> (checked above)
    return [`${file.replace(/\\/g, "/")}:${n + 1}: ${line.trim().slice(0, 80)}`];
  });
}
t("RR-495: no public page names the free 48 hours (any wording) outside the probe or the server user", () => {
  const pub = ["src/app/page.tsx", "src/app/pricing/page.tsx", "src/app/demo/page.tsx", ...files.filter((f) => /celpip-seo|components[\\/](?!.*(FreeTimeBanner|Header))/.test(f))].filter((f) => { try { readFileSync(f); return true; } catch { return false; } });
  const bare = [...new Set(pub)].flatMap(bareFree48);
  assert.deepEqual(bare, []);
});
t("RR-495: the /pricing tab title and description do not sell the free 48 hours (a signed-in learner reads them too)", () => {
  const src = readFileSync("src/app/pricing/page.tsx", "utf8");
  const meta = src.slice(src.indexOf("export const metadata"), src.indexOf("};", src.indexOf("export const metadata")));
  assert.ok(!FREE48.test(meta), meta.slice(0, 160));
});
t("RR-495: a signed-in text can replace the whole line", () => {
  assert.equal(trialTextFor("in", "Free for 48 hours, no card. Then $12/month", "$12/month"), "$12/month");
  assert.equal(trialTextFor("out", "Free for 48 hours, no card. Then $12/month", "$12/month"), "Free for 48 hours, no card. Then $12/month");
});

t("RR-495: the cost FAQ has a signed-in answer that never names the free 48 hours, and the page uses it", () => {
  const src = readFileSync("src/app/page.tsx", "utf8");
  const aIn = src.match(/aIn: "([^"]+)"/)?.[1] ?? "";
  assert.ok(aIn.includes("$12/month") && !FREE48.test(aIn) && !/48 hours/.test(aIn), aIn);
  assert.ok(src.includes(`<TrialText signedIn={"aIn" in f ? f.aIn : undefined}>{f.a}</TrialText>`));
});

console.log(`\nRR-480c + RR-495: ${passed} passed, ${failed} failed`);
