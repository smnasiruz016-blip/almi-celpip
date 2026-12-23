// The payment webhook acts only on events of THIS product. All AlmiWorld products share one Stripe account, so a correctly signed
// event of another product must change nothing here, and a real subscriber's event must still work.
// The REAL route is called with real signatures (made-up secrets) and a stand-in database that records every change to an account.
// No network, no real database: checkout needs Stripe, and without a key the route stops with 500, which counts as "acted".
import { createHmac } from "node:crypto";

const TAG = "almi-celpip", OTHER = "almi-visibility";
const HANDLES_ALL = true; // false: this route acts on subscription events only
const OWN_PRICE = "price_gate_own", OTHER_PRICE = "price_gate_other", OLD_PRICE = "price_gate_retired";
const ROUTER = "gate-only-router", DIRECT = ["whsec", "gate_only_not_real"].join("_");
for (const k of ["STRIPE_SECRET_KEY", "STRIPE_PRICE_ID_YEARLY"]) delete process.env[k];
Object.assign(process.env, { ROUTER_WEBHOOK_SECRET: ROUTER, STRIPE_WEBHOOK_SECRET: DIRECT, STRIPE_PRICE_ID_MONTHLY: OWN_PRICE, STRIPE_PRICE_ID: OWN_PRICE });
const log = console.log; console.log = console.warn = console.error = () => {};

let changes = 0;
const USER = { id: "u_gate", email: "buyer@gate.invalid", name: "Gate", stripeCustomerId: "cus_gate", stripeSubscriptionId: "sub_stored" };
type Args = { where?: Record<string, unknown> };
const findUser = async (a?: Args) => { const w = a?.where ?? {}; return "stripeSubscriptionId" in w ? (w.stripeSubscriptionId === USER.stripeSubscriptionId ? USER : null) : w.stripeCustomerId === "cus_nobody" ? null : USER; };
const change = async () => { changes++; return { ...USER, count: 1 }; };
const user = { findUnique: findUser, findFirst: findUser, findMany: async () => [{ ...USER, stripeCustomerId: null }], count: async () => 1, update: change, updateMany: change, upsert: change, create: change };
const nothing = new Proxy({}, { get: (_t, m) => async () => (/^(find(Unique|First)|delete)/.test(String(m)) ? null : m === "findMany" ? [] : m === "count" ? 0 : { count: 0 }) });
(globalThis as { prisma?: unknown }).prisma = new Proxy({}, { get: (_t, model) => (model === "user" ? user : model === "then" ? undefined : nothing) });

const { POST } = await import("../../src/app/api/webhooks/stripe/route");
let n = 0;
const send = async (type: string, object: unknown, by: "router" | "stripe" | "forged" = "router") => {
  const body = JSON.stringify({ id: `evt_gate_${++n}`, object: "event", type, data: { object } }), t = Math.floor(Date.now() / 1000), secret = by === "router" ? ROUTER : by === "stripe" ? DIRECT : "wrong";
  const signature = `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
  changes = 0;
  const r = await POST(new Request("http://gate.invalid/", { method: "POST", body, headers: { [by === "stripe" ? "stripe-signature" : "x-almi-router-signature"]: signature } })), text = await r.text();
  return changes || (r.status === 500 && !/not configured/i.test(text)) ? "acted" : r.status === 200 ? (/"ignored":true/.test(text) ? "ignored" : "accepted") : r.status === 400 ? "refused" : `error ${r.status}`;
};
type Opts = { tag?: string; price?: string; sub?: string; customer?: string; old?: boolean };
const lines = (price?: string) => ({ data: price ? [{ price: { id: price } }] : [] });
const object = (type: string, { tag, price = OTHER_PRICE, sub = "sub_new", customer = "cus_gate", old }: Opts) => {
  const metadata = tag ? { product: tag } : {}, base = { customer, status: "active", cancel_at_period_end: false };
  if (type.startsWith("customer.subscription")) return { ...base, id: sub, metadata, items: lines(price) };
  if (type.startsWith("invoice")) return { ...base, id: "in_gate", lines: lines(price), ...(old ? { subscription: sub, subscription_details: { metadata } } : { parent: { subscription_details: { metadata, subscription: sub } } }) };
  return { ...base, id: "cs_gate", subscription: sub, metadata, customer_details: { email: USER.email } };
};
const SUBS = ["customer.subscription.updated", "customer.subscription.deleted"], CHECKOUT = "checkout.session.completed", INVOICES = ["invoice.payment_failed", "invoice.payment_succeeded"];
const done = (type: string) => (HANDLES_ALL || SUBS.includes(type) ? "acted" : "accepted");
const cases: [name: string, want: string, type: string, o: Opts, by?: "router" | "stripe" | "forged"][] = [];
// the 16 signed messages
for (const t of [CHECKOUT, ...SUBS]) cases.push([`${t}, our tag`, done(t), t, { tag: TAG, price: OLD_PRICE }], [`${t}, another product`, "ignored", t, { tag: OTHER }], [`${t}, no tag, not our price`, "ignored", t, {}]);
for (const t of INVOICES) cases.push([`${t}, our tag`, done(t), t, { tag: TAG, price: OLD_PRICE }], [`${t}, our tag, older shape`, done(t), t, { tag: TAG, price: OLD_PRICE, old: true }], [`${t}, another product`, "ignored", t, { tag: OTHER }]);
cases.push(["our tag, forged signature", "refused", CHECKOUT, { tag: TAG }, "forged"]);
// real subscribers keep working
cases.push(["no tag, our price", "acted", SUBS[0], { price: OWN_PRICE }], ["no tag, retired price, subscription saved here", "acted", SUBS[0], { price: OLD_PRICE, sub: "sub_stored" }], ["renewal, no tag, retired price, subscription saved here", done(INVOICES[1]), INVOICES[1], { price: OLD_PRICE, sub: "sub_stored" }]);
// what happened on AlmiPrep: another product's payment, matched by e-mail, its subscription id then saved here
cases.push(["another product's checkout, buyer known by e-mail only", "ignored", CHECKOUT, { tag: OTHER, customer: "cus_nobody" }], ["another product's subscription, id already saved here", "ignored", SUBS[0], { tag: OTHER, sub: "sub_stored" }], ["another product's renewal, id already saved here", "ignored", INVOICES[1], { tag: OTHER, sub: "sub_stored" }]);

const fails: string[] = []; let wronglyChanged = 0;
const check = async ([name, want, type, o, by]: (typeof cases)[number]) => { const got = await send(type, object(type, o), by); if (got !== want) { fails.push(`${name}: ${got}, expected ${want}`); if (want === "ignored" && got === "acted") wronglyChanged++; } };
for (const c of cases) await check(c);
// signed by Stripe itself, not the router (subscription events only: they need no call to Stripe)
process.env.STRIPE_SECRET_KEY = ["sk", "test", "gate_only_not_a_real_key"].join("_");
const direct: typeof cases = [["direct from Stripe, our tag", "acted", SUBS[0], { tag: TAG }, "stripe"], ["direct from Stripe, another product", "ignored", SUBS[0], { tag: OTHER }, "stripe"]];
for (const c of direct) await check(c);

const total = cases.length + direct.length;
if (fails.length) { log(`webhook-product RED: ${fails.length} of ${total} wrong; ${wronglyChanged} events of another product would change an account\n  - ${fails.join("\n  - ")}`); process.exit(1); }
log(`webhook-product GREEN: ${total} signed events; only those of ${TAG} are acted on`); process.exit(0);
