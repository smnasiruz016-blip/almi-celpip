// RR-475 gap 1 · the cached database read behind the published counts. One read of the active items, cached for an
// hour across requests (unstable_cache), counted by the pure countBank(). If the database cannot be reached the
// answer is null and the page shows no counts at all, never a wrong or stale-by-guess number. A failed read is
// thrown INSIDE the cache, so it is not cached; the next request tries again.
import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { countBank, publishable, type BankCounts } from "@/lib/celpip/bank-counts";

export const BANK_COUNTS_REVALIDATE_SECONDS = 3600;

const cachedCounts = unstable_cache(
  async (): Promise<BankCounts> => {
    const rows = await prisma.celpipItem.findMany({
      where: { active: true },
      select: { subTest: true, topicTag: true, active: true, payload: true },
    });
    return countBank(rows);
  },
  ["rr475-bank-counts-v1"],
  { revalidate: BANK_COUNTS_REVALIDATE_SECONDS, tags: ["bank-counts"] },
);

export async function getBankCounts(): Promise<BankCounts | null> {
  try {
    const c = await cachedCounts();
    return publishable(c) ? c : null;
  } catch {
    return null;
  }
}
