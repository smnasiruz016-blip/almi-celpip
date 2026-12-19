// RR-475 (helper B) proofs, offline: no database, no network, no key. npm run verify:rr475-learner
import assert from "node:assert/strict";
import { createPathProbe } from "../../src/components/auth-probe";
import {
  OFFICIAL_LEVEL_TO_CLB,
  clbForCelpipLevel,
  estimateLevelLabel,
  fractionToEstimate,
  CELPIP_LEVEL_MIN,
  CELPIP_LEVEL_MAX,
} from "../../src/lib/celpip/scale";

let n = 0;
const failures: string[] = [];
const pending: Promise<void>[] = [];
const proof = (name: string, f: () => void | Promise<void>) => {
  const done = (err?: unknown) => {
    if (err) { failures.push(name); console.log(`✗ ${name}\n    ${err instanceof Error ? err.message : String(err)}`); }
    else { n++; console.log(`✓ ${name}`); }
  };
  try {
    const r = f();
    if (r instanceof Promise) pending.push(r.then(() => done(), done));
    else done();
  } catch (e) { done(e); }
};

// ── 1. the scale ────────────────────────────────────────────────────────────
proof("the scale runs 0–12", () => { assert.equal(CELPIP_LEVEL_MIN, 0); assert.equal(CELPIP_LEVEL_MAX, 12); });
proof("levels 3–12 map to the same CLB", () => { for (let l = 3; l <= 12; l++) assert.equal(clbForCelpipLevel(l), `CLB ${l}`); });
proof("level 2 is CLB 1–2; levels 1 and 0 have no CLB", () => {
  assert.equal(clbForCelpipLevel(2), "CLB 1–2");
  assert.equal(clbForCelpipLevel(1), null);
  assert.equal(clbForCelpipLevel(0), null);
  assert.equal(clbForCelpipLevel(13), null);
});
proof("the official table has exactly the 13 levels 12..0", () => assert.deepEqual(OFFICIAL_LEVEL_TO_CLB.map((r) => r.level), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]));
proof("the numbers learners get are unchanged (bucket midpoints)", () => {
  // fraction → [lo, hi, shown], exactly as before RR-475
  const cases: [number, number, number, number][] = [
    [0, 1, 3, 2], [0.3, 3, 5, 4], [0.5, 4, 6, 5], [0.6, 5, 7, 6], [0.72, 6, 8, 7],
    [0.82, 7, 9, 8], [0.9, 8, 10, 9], [0.95, 9, 11, 10], [1, 10, 12, 11],
  ];
  for (const [f, lo, hi, clb] of cases) assert.deepEqual(fractionToEstimate(f), { lo, hi, clb }, `fraction ${f}`);
});
proof("the shown number is worded as an estimated CELPIP level with its CLB", () => {
  assert.equal(estimateLevelLabel(8), "Estimated CELPIP level 8 (= CLB 8)");
  assert.equal(estimateLevelLabel(2), "Estimated CELPIP level 2 (= CLB 1–2)");
  assert.equal(estimateLevelLabel(1), "Estimated CELPIP level 1 (= not enough to assess)");
});

// ── 2. the per-path sign-in probe ───────────────────────────────────────────
proof("one path asks /api/me once, however many components ask", async () => {
  let calls = 0;
  const ask = createPathProbe(async () => { calls++; return false; });
  await Promise.all([ask("/"), ask("/"), ask("/")]);
  assert.equal(calls, 1);
});
proof("after a form sign-in (a client navigation to a new path) the probe asks again and says signed in", async () => {
  let signedIn = false, calls = 0;
  const ask = createPathProbe(async () => { calls++; return signedIn; });
  assert.equal(await ask("/login"), false); // the login page: signed out
  signedIn = true; // the server action sets the cookie and redirects (client-side) to /account
  assert.equal(await ask("/account"), true, "the old per-page-load cache kept saying signed out here");
  assert.equal(calls, 2);
});
proof("coming back to a path asks again (after sign-out too)", async () => {
  let signedIn = true, calls = 0;
  const ask = createPathProbe(async () => { calls++; return signedIn; });
  assert.equal(await ask("/practice"), true);
  signedIn = false;
  assert.equal(await ask("/"), false);
  assert.equal(calls, 2);
});

// ── end ─────────────────────────────────────────────────────────────────────
void (async () => {
  await Promise.all(pending);
  console.log(failures.length ? `RR-475 learner: ${failures.length} FAILED, ${n} passed` : `RR-475 learner: ${n} proofs pass`);
  process.exit(failures.length ? 1 : 0);
})();
