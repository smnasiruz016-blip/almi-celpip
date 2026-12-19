// RR-475 gap 10 · one task's strategy lesson on one screen: format, structure, timing plan, common mistakes,
// and a link to the longer /learn guide. Used on /lessons and on each practice task's start page.

import Link from "next/link";
import type { Lesson } from "@/lib/celpip/lessons";
import { lessonAnchor } from "@/lib/celpip/lessons";

function Block({ title, items, ordered = false }: { title: string; items: string[]; ordered?: boolean }) {
  const List = ordered ? "ol" : "ul";
  return (
    <div>
      <p className="text-sm font-semibold text-almi-ink">{title}</p>
      <List className={`mt-1 space-y-1 pl-5 text-sm text-almi-text ${ordered ? "list-decimal" : "list-disc"}`}>
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </List>
    </div>
  );
}

export function LessonCard({ lesson, headingLevel = "h2" }: { lesson: Lesson; headingLevel?: "h2" | "h3" }) {
  const H = headingLevel;
  return (
    <article id={lessonAnchor(lesson.taskType)} className="scroll-mt-28 rounded-2xl border border-almi-bg-peach bg-almi-paper p-5">
      <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{lesson.part}</p>
      <H className="mt-1 text-lg font-semibold text-almi-ink">{lesson.officialName}</H>
      <p className="mt-1 text-sm text-almi-text">{lesson.format}</p>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Block title="Structure" items={lesson.structure} ordered />
        <Block title="Timing plan" items={lesson.timing} />
        <Block title="Common mistakes" items={lesson.mistakes} />
      </div>
      <p className="mt-4 text-sm">
        <Link href={`/learn/${lesson.article}`} className="font-semibold text-almi-coral-text hover:underline">
          Full guide with a worked example →
        </Link>
      </p>
    </article>
  );
}
