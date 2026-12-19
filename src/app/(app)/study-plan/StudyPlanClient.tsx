"use client";

// RR-475 gap 4 · the study-plan form and plan. The inputs (target CLB, test date) are stored in this browser's
// localStorage under STORAGE_KEY: no database write, no migration. Clearing the browser's data clears them.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { CelpipSubTest, CelpipVersion } from "@prisma/client";
import { buildStudyPlan, skillsFor, TARGET_MIN, TARGET_MAX, type Trend } from "@/lib/celpip/study-plan";
import { clbForCelpipLevel } from "@/lib/celpip/scale";
import { SUBTEST_LABEL, VERSION_LABEL } from "@/lib/celpip/types";

const STORAGE_KEY = "almicelpip.studyPlan.v1";

type Saved = { targetClb: number; testDate: string };

const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const TREND_LABEL: Record<Trend["direction"], string> = {
  up: "Going up",
  down: "Going down",
  steady: "Steady",
  "too few": "Not enough attempts yet (4 needed)",
};

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const last = points.slice(-12);
  const w = 120, h = 32, min = 1, max = 12;
  const x = (i: number) => (i / (last.length - 1)) * (w - 4) + 2;
  const y = (v: number) => h - 2 - ((v - min) / (max - min)) * (h - 4);
  const d = last.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Last ${last.length} estimates: ${last.join(", ")}`}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" className="text-almi-teal-text" />
    </svg>
  );
}

export function StudyPlanClient({
  version,
  estimates,
  trends,
  attemptCounts,
}: {
  version: CelpipVersion;
  estimates: Record<CelpipSubTest, number | null>;
  trends: Record<CelpipSubTest, Trend>;
  attemptCounts: Record<CelpipSubTest, number>;
}) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [target, setTarget] = useState("7");
  const [date, setDate] = useState("");
  const [today, setToday] = useState<string | null>(null);

  useEffect(() => {
    setToday(todayLocal());
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as Saved;
        if (typeof s.targetClb === "number" && typeof s.testDate === "string") {
          setSaved(s);
          setTarget(String(s.targetClb));
          setDate(s.testDate);
        }
      }
    } catch {
      /* unreadable storage: start empty */
    }
  }, []);

  const plan = useMemo(
    () => (saved && today ? buildStudyPlan({ targetClb: saved.targetClb, testDate: saved.testDate, today, version, estimates }) : null),
    [saved, today, version, estimates],
  );

  function save(e: React.FormEvent) {
    e.preventDefault();
    const s = { targetClb: Number(target), testDate: date };
    setSaved(s);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch {
      /* storage full or blocked: the plan still shows for this visit */
    }
  }

  const skills = skillsFor(version);

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="flex flex-wrap items-end gap-4 rounded-2xl border border-almi-bg-peach bg-almi-paper p-5">
        <label className="text-sm font-medium text-almi-ink">
          Target CLB
          <select value={target} onChange={(e) => setTarget(e.target.value)} className="mt-1 block rounded-lg border border-almi-ink/15 bg-almi-bg px-3 py-2 text-sm">
            {Array.from({ length: TARGET_MAX - TARGET_MIN + 1 }, (_, i) => TARGET_MIN + i).map((n) => (
              <option key={n} value={n}>
                CLB {n}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-almi-ink">
          Test date
          <input type="date" required value={date} min={today ?? undefined} onChange={(e) => setDate(e.target.value)} className="mt-1 block rounded-lg border border-almi-ink/15 bg-almi-bg px-3 py-2 text-sm" />
        </label>
        <button type="submit" className="inline-flex min-h-[40px] items-center rounded-full bg-almi-coral px-5 py-2 text-sm font-semibold text-almi-ink hover:bg-almi-coral-deep">
          Make my plan
        </button>
        <p className="w-full text-xs text-almi-text-muted">
          Planning for {VERSION_LABEL[version]} (change it on your <Link href="/account" className="underline">account page</Link>). Your target
          and date are saved in this browser only. Not sure what CLB you need? <Link href="/clb-goals" className="underline">CLB goals by program</Link>.
        </p>
      </form>

      <section className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-5">
        <h2 className="text-lg font-semibold text-almi-ink">Where you are now</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {skills.map((s) => {
            const e = estimates[s];
            const t = trends[s];
            return (
              <li key={s} className="rounded-xl border border-almi-bg-peach bg-almi-bg p-3">
                <p className="text-sm font-semibold text-almi-ink">{SUBTEST_LABEL[s]}</p>
                <p className="mt-1 text-sm text-almi-text">
                  {e === null ? "No scored practice yet" : `Estimated CELPIP level ${e} (${clbForCelpipLevel(e) ?? "not enough to assess"})`}
                  <span className="text-almi-text-muted"> · {attemptCounts[s]} scored</span>
                </p>
                <p className="mt-1 flex items-center gap-2 text-xs text-almi-text-muted">
                  Trend: {TREND_LABEL[t.direction]} <Sparkline points={t.points} />
                </p>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-almi-text-muted">AlmiCELPIP estimates, not official results. <Link href="/scores" className="underline">How we score</Link>.</p>
      </section>

      {plan && !plan.ok && <p className="rounded-xl border border-almi-coral/40 bg-almi-coral/5 px-4 py-3 text-sm text-almi-coral-text">{plan.error}</p>}

      {plan && plan.ok && (
        <>
          <section className="rounded-2xl border border-almi-teal/40 bg-almi-teal/5 p-5">
            <h2 className="text-lg font-semibold text-almi-ink">
              {plan.daysLeft} days ({plan.weeksLeft} {plan.weeksLeft === 1 ? "week" : "weeks"}) to your test · target CLB {saved?.targetClb}
            </h2>
            <p className="mt-1 text-sm text-almi-text">
              {plan.basis === "attempts"
                ? "More practice goes to the skills furthest below your target."
                : "No scored practice yet, so every skill gets the same time. Do a few sets and the plan will lean toward your weakest skills."}
            </p>
            <ul className="mt-3 flex flex-wrap gap-2 text-xs">
              {plan.skills.map((s) => (
                <li key={s} className="rounded-full bg-almi-paper px-3 py-1 text-almi-ink">
                  {SUBTEST_LABEL[s]}: {Math.round((plan.weights[s] ?? 0) * 100)}% of practice
                  {plan.status[s]?.gap ? ` · ${plan.status[s]!.gap} below target` : plan.status[s]?.estimate !== null ? " · at target" : ""}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-almi-ink">Your daily 10 minutes</h2>
            <ol className="mt-3 space-y-2">
              {plan.daily.map((d) => (
                <li key={d.day} className="rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-2 text-sm">
                  <span className="font-semibold text-almi-ink">Day {d.day}{d.skill ? ` · ${SUBTEST_LABEL[d.skill]}` : ""}:</span>{" "}
                  <span className="text-almi-text">{d.activity}</span>
                </li>
              ))}
            </ol>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-almi-ink">Week by week</h2>
            {plan.planned < plan.weeksLeft && (
              <p className="mt-1 text-xs text-almi-text-muted">Showing the last {plan.planned} weeks before your test; until then, follow the first week shown.</p>
            )}
            <ol className="mt-3 space-y-3">
              {plan.weeks.map((w) => (
                <li key={w.week} className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-4">
                  <p className="text-sm font-semibold text-almi-ink">
                    Week {w.week} · from {w.starts} · {w.phase}
                  </p>
                  <p className="mt-1 text-sm text-almi-text">
                    Practice sets:{" "}
                    {plan.skills.map((s, i) => (
                      <span key={s}>
                        {i ? " · " : ""}
                        {SUBTEST_LABEL[s]} {w.sets[s] ?? 0}
                      </span>
                    ))}
                  </p>
                  <ul className="mt-1 list-disc pl-5 text-sm text-almi-text">
                    {w.extra.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </section>
          <p className="text-sm">
            <Link href="/practice" className="font-semibold text-almi-coral-text hover:underline">Start today&apos;s practice →</Link>
            {" · "}
            <Link href="/lessons" className="font-semibold text-almi-coral-text hover:underline">Strategy lessons</Link>
          </p>
        </>
      )}
    </div>
  );
}
