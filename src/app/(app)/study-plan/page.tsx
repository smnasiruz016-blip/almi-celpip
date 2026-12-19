// RR-475 gap 4 · /study-plan (signed in). The server reads the learner's scored attempts (read only) to find the
// current estimate and the trend per skill; the plan itself is built in the browser from the rules in
// src/lib/celpip/study-plan.ts, and the target CLB and test date are kept in this browser's localStorage (no
// database column, no migration).

import type { Metadata } from "next";
import type { CelpipSubTest } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { currentEstimates, skillTrend, ALL_SKILLS, type Trend } from "@/lib/celpip/study-plan";
import { StudyPlanClient } from "./StudyPlanClient";

export const metadata: Metadata = { title: "Study plan", robots: { index: false } };

export default async function StudyPlanPage() {
  const user = await requireUser();
  const attempts = await prisma.celpipAttempt.findMany({
    where: { userId: user.id, status: "SCORED", submittedAt: { not: null } },
    orderBy: { submittedAt: "desc" },
    take: 400,
    select: { subTest: true, pointsEarned: true, pointsMax: true, submittedAt: true },
  });
  const estimates = currentEstimates(attempts);
  const trends = Object.fromEntries(ALL_SKILLS.map((s) => [s, skillTrend(attempts, s)])) as Record<CelpipSubTest, Trend>;
  const counts = Object.fromEntries(ALL_SKILLS.map((s) => [s, attempts.filter((a) => a.subTest === s).length])) as Record<CelpipSubTest, number>;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">AlmiCELPIP · Study plan</p>
        <h1 className="mt-1 text-3xl font-semibold text-almi-ink">Your study plan</h1>
        <p className="mt-2 max-w-2xl text-sm text-almi-text">
          Tell us your target CLB and your test date. The plan gives more practice to your weakest skills, using your
          scored practice so far (or every skill evenly if you have none yet). It follows fixed rules, not AI.
        </p>
      </header>
      <StudyPlanClient version={user.targetVersion ?? "GENERAL"} estimates={estimates} trends={trends} attemptCounts={counts} />
    </div>
  );
}
