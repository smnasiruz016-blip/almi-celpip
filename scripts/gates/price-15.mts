// The USD 15 price gate. Runs in every build. RED when:
//   · the price this deployment would sell is not PRICE_ID (Production), or Stripe says PRICE_ID is not 15.00 USD a month, live;
//   · an old price can be bought, or an old subscriber's renewal is no longer known here;
//   · a line under src/ still says "$12".
// Production only: if Stripe cannot be asked, the build stops too, and the site that is live now stays. Run: npx tsx scripts/gates/price-15.mts
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { OLD_PRICE_IDS, PRICE_ID } from "@/lib/billing/price-ids";

const production = process.env.VERCEL_ENV === "production";
const configured = (process.env.STRIPE_PRICE_ID_MONTHLY || process.env.STRIPE_PRICE_ID || "").trim();
const key = process.env.STRIPE_SECRET_KEY ?? "";
const base = process.env.STRIPE_API_BASE || "https://api.stripe.com"; // another base only in the gate's own proof
let bad = 0;
const ok = (pass: boolean, name: string) => { if (!pass) bad++; console.log(`  [${pass ? "PASS" : "FAIL"}] ${name}`); };

type Price = { unit_amount?: number; currency?: string; active?: boolean; livemode?: boolean; type?: string; recurring?: { interval?: string; interval_count?: number; trial_period_days?: number | null } | null };
async function ask(): Promise<Price | string> {
  let why = "";
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${base}/v1/prices/${PRICE_ID}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
      if (r.ok) return (await r.json()) as Price;
      why = `Stripe answered ${r.status}`;
      if (r.status < 500 && r.status !== 429) break;
    } catch (e) { why = e instanceof Error ? e.message : "no answer"; }
    await new Promise((d) => setTimeout(d, 1000 * (i + 1)));
  }
  return why;
}

async function main() {
  // 1. what this deployment would sell
  if (production) ok(configured === PRICE_ID, `Production sells the USD 15 price (its setting is ${configured === PRICE_ID ? "PRICE_ID" : configured ? "another price" : "empty"})`);
  else console.log(`  [note] not Production: its price setting is ${configured === PRICE_ID ? "PRICE_ID" : configured ? "another price; checkout refuses an old one" : "empty"}`);
  if (key) {
    const p = await ask();
    if (typeof p === "string") { if (production) ok(false, `Stripe could not confirm the price: ${p}`); else console.log(`  [note] Stripe not asked with success: ${p}`); }
    else {
      const good = p.unit_amount === 1500 && p.currency === "usd" && p.type === "recurring" && p.recurring?.interval === "month" && p.recurring.interval_count === 1 && !p.recurring.trial_period_days && p.active === true && (!production || p.livemode === true);
      ok(good, `Stripe: ${PRICE_ID} is ${((p.unit_amount ?? 0) / 100).toFixed(2)} ${p.currency} every ${p.recurring?.interval_count} ${p.recurring?.interval}, active ${p.active}, live ${p.livemode}`);
    }
  } else if (production) ok(false, "Production has no STRIPE_SECRET_KEY, so the price cannot be confirmed");
  else console.log("  [note] no Stripe key here, so the amount was not read");

  // 2. old and new prices in the code (the environment is set to the new price for this part)
  process.env.STRIPE_PRICE_ID_MONTHLY = PRICE_ID;
  delete process.env.STRIPE_PRICE_ID; delete process.env.STRIPE_PRICE_ID_YEARLY;
  const plans = await import("@/lib/billing/plans"), own = await import("@/lib/billing/own-event");
  const renewal = (price: string) => ({ type: "invoice.payment_succeeded", data: { object: { subscription: "sub_x", lines: { data: [{ price: { id: price } }] } } } }) as never;
  ok(OLD_PRICE_IDS.length > 0 && !OLD_PRICE_IDS.includes(PRICE_ID), "the old price is listed as old, the new one is not");
  ok(plans.isSellablePrice(PRICE_ID), "the USD 15 price can be bought");
  for (const old of OLD_PRICE_IDS) {
    ok(!plans.isSellablePrice(old), "the old price cannot be bought");
    ok(plans.priceIdToPlanLabel(old) === "pro_monthly", "an old subscriber keeps the plan name");
    ok(own.eventOwner(renewal(old)) === "own", "an old subscriber's renewal is known as ours");
  }
  ok(own.eventOwner(renewal(PRICE_ID)) === "own" && own.eventOwner(renewal("price_other")) !== "own", "a new renewal is ours, another product's price is not");
  ok(!plans.isSellablePrice("price_other") && !plans.isSellablePrice(""), "an unknown or empty price cannot be bought");
  ok(/if \(!isSellablePrice\(/.test(readFileSync("src/app/api/billing/checkout/route.ts", "utf8")), "the checkout asks isSellablePrice");

  // 3. the words
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const f = join(d, n); return statSync(f).isDirectory() ? walk(f) : /\.(tsx?|jsx?|mjs|css|html|txt)$/.test(n) ? [f] : []; });
  // the one other "$12": an example in a comment about numbers spoken in a listening test
  const left = walk("src").filter((f) => !f.replaceAll("\\", "/").endsWith("src/lib/factory/rr418/listen-check.ts")).flatMap((f) => readFileSync(f, "utf8").split(/\r?\n/).flatMap((l, i) => (/(?<![AC])\$ ?12(?![0-9]|[.,][0-9])/.test(l) ? [`${f}:${i + 1}`] : [])));
  ok(left.length === 0, `no line of the site says $12 (${left.length} left) ${left.slice(0, 5).join(" ")}`);

  console.log(bad ? `\nAlmiCELPIP PRICE GATE FAIL (${bad})` : "\nAlmiCELPIP PRICE GATE PASS");
  process.exit(bad ? 1 : 0);
}
main();
