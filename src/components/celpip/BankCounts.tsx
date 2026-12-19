// RR-475 gap 1 · the live bank counts, as computed by countBank() from the database (bank-counts-server.ts). This
// component only formats them; it holds no numbers of its own. With no counts (database unreachable) it renders
// nothing.
import type { BankCounts as Counts } from "@/lib/celpip/bank-counts";

const fmt = (n: number) => n.toLocaleString("en-CA");
const plural = (n: number, one: string, many: string) => `${fmt(n)} ${n === 1 ? one : many}`;

export function BankCounts({ counts, tone = "paper" }: { counts: Counts | null; tone?: "paper" | "plain" }) {
  if (!counts) return null;
  const rows: [string, string][] = [
    ["Listening", `${plural(counts.items.LISTENING, "item", "items")} · ${plural(counts.listeningQuestions, "question", "questions")}`],
    ["Reading", `${plural(counts.items.READING, "item", "items")} · ${plural(counts.readingQuestions, "question", "questions")}`],
    ["Writing", plural(counts.writingTasks, "task", "tasks")],
    ["Speaking", plural(counts.speakingTasks, "task", "tasks")],
    ["Full tests", `${plural(counts.fullListeningTests, "full Listening test", "full Listening tests")} · ${plural(counts.fullReadingTests, "full Reading test", "full Reading tests")}`],
  ];
  return (
    <div className={tone === "paper" ? "rounded-2xl border border-almi-bg-peach bg-almi-paper p-5" : ""}>
      <p className="text-sm font-semibold text-almi-ink">In the practice bank now</p>
      <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 border-b border-almi-bg-peach/70 py-1">
            <dt className="font-medium text-almi-ink">{k}</dt>
            <dd className="text-right text-almi-text">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-almi-text-muted">Counted from the live question bank, refreshed every hour.</p>
    </div>
  );
}
