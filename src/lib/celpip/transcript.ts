// RR-475 · the Listening transcript shown in the review AFTER submit (server-rendered from the stored payload's audioScript).
// It never crosses to the browser before submit: client-payload.ts is an allowlist that does not name audioScript.
//
// Scripts come in two shapes: one line per turn ("Greg: …\nNadia: …", full tests) or one run of text ("Customer: … Rep: …", older
// practice items). Both are split into lines with the speaker's name. A full test's Part 1 joins its three sections with a blank line,
// so when the number of blocks matches the number of sections, each section gets its own heading.

export type TranscriptLine = { speaker: string | null; text: string };
export type TranscriptSection = { label: string | null; lines: TranscriptLine[] };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** split one block of script into speaker lines; `roles` are the speaker names from the payload */
export function transcriptLines(script: string, roles: string[]): TranscriptLine[] {
  const names = [...new Set(roles.map((r) => r.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  const out: TranscriptLine[] = [];
  for (const raw of (script ?? "").split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    const re = names.length
      ? new RegExp(`(?:^|\\s)(${names.map(esc).join("|")}):\\s`, "g")
      : /(?:^)([A-Z][A-Za-z .'-]{0,30}):\s/g;
    const hits: { name: string; start: number; end: number }[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      const start = m.index + (m[0].length - m[0].trimStart().length);
      hits.push({ name: m[1], start, end: m.index + m[0].length });
    }
    if (hits.length === 0) { out.push({ speaker: null, text: line }); continue; }
    if (hits[0].start > 0) out.push({ speaker: null, text: line.slice(0, hits[0].start).trim() });
    hits.forEach((h, i) => {
      const text = line.slice(h.end, i + 1 < hits.length ? hits[i + 1].start : line.length).trim();
      if (text) out.push({ speaker: h.name, text });
    });
  }
  return out;
}

/** the transcript of a stored Listening payload, by section when it has sections */
export function transcriptOf(payload: unknown): TranscriptSection[] {
  const p = (payload ?? {}) as { audioScript?: unknown; speakers?: { role?: unknown }[]; sections?: { label?: unknown }[] };
  const script = typeof p.audioScript === "string" ? p.audioScript : "";
  if (!script.trim()) return [];
  const roles = (p.speakers ?? []).map((s) => (typeof s?.role === "string" ? s.role : "")).filter(Boolean);
  const sections = Array.isArray(p.sections) ? p.sections : [];
  const blocks = script.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  if (sections.length > 1 && blocks.length === sections.length) {
    return blocks.map((b, i) => ({ label: typeof sections[i]?.label === "string" ? (sections[i].label as string) : `Section ${i + 1}`, lines: transcriptLines(b, roles) }));
  }
  return [{ label: null, lines: transcriptLines(script, roles) }];
}
