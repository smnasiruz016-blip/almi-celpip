// RR-452 · which item a practice set or the mock serves next. Pure, so the proofs run it offline.
// Before RR-452 the pick was a blind Math.random over the pool, so a learner could get the same item again in a new session while others
// were never served. Now the learner's history decides first: an item the learner has never done comes before any item already done.
// Order of preference (the first tier that has any item wins; inside a tier the pick is random):
//   1. the wanted difficulty, not in this session, never done      2. any difficulty, not in this session, never done
//   3. the wanted difficulty, not in this session                  4. any difficulty, not in this session      5. any active item
export type PickItem = { id: string; difficulty: string };

export function chooseItem(
  items: PickItem[],
  want: { difficulty: string; exclude: ReadonlySet<string>; seen: ReadonlySet<string> },
  rand: () => number = Math.random,
): string | null {
  const fresh = (i: PickItem) => !want.exclude.has(i.id);
  const tiers = [
    items.filter((i) => i.difficulty === want.difficulty && fresh(i) && !want.seen.has(i.id)),
    items.filter((i) => fresh(i) && !want.seen.has(i.id)),
    items.filter((i) => i.difficulty === want.difficulty && fresh(i)),
    items.filter(fresh),
    items,
  ];
  const pool = tiers.find((t) => t.length > 0);
  if (!pool) return null;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))].id;
}
