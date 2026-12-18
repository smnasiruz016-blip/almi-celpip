// RR-457 proofs: the countdown arithmetic. npx tsx scripts/rr457/rr457.test.ts
import assert from "node:assert/strict";
import { deadlineFrom, secondsUntil } from "../../src/lib/celpip/countdown";

let n = 0;
const proof = (name: string, f: () => void) => { f(); n++; console.log(`✓ ${name}`); };
const T0 = 1_766_000_000_000;

proof("a 30-minute section shows 30:00 at the start", () => assert.equal(secondsUntil(deadlineFrom(1800, T0), T0), 1800));
proof("after 16 minutes it shows 14:00 however few ticks ran (the live case showed 24:05)", () => assert.equal(secondsUntil(deadlineFrom(1800, T0), T0 + 16 * 60_000), 840));
proof("a tab hidden for ten minutes loses exactly ten minutes", () => {
  const d = deadlineFrom(600 + 75, T0);
  assert.equal(secondsUntil(d, T0 + 10 * 60_000), 75);
});
proof("at the deadline and after it the clock reads zero, never negative", () => {
  const d = deadlineFrom(1800, T0);
  assert.equal(secondsUntil(d, T0 + 1800_000), 0);
  assert.equal(secondsUntil(d, T0 + 3600_000), 0);
});
proof("a part second still counts as a second (no early zero)", () => assert.equal(secondsUntil(deadlineFrom(10, T0), T0 + 9_001), 1));
proof("a negative or zero start gives zero", () => { assert.equal(secondsUntil(deadlineFrom(-5, T0), T0), 0); assert.equal(secondsUntil(deadlineFrom(0, T0), T0), 0); });
console.log(`RR-457: ${n} proofs pass`);
