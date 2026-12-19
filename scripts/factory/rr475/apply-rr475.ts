// RR-475 · the create-only write of the 2026-12 pack (210 CelpipItem rows). Never run by the build.
//   npx tsx scripts/factory/rr475/apply-rr475.ts                          dry run: writes nothing, prints the plan
//   npx tsx scripts/factory/rr475/apply-rr475.ts --write --yes-insert     the write: ONE transaction of creates, then a per-row readback
// It reaches the database only through prisma443() (Neon, port 443) with DATABASE_URL from the environment (never printed or logged).
// Before it writes anything it checks, and it refuses on any failure:
//   1. the inputs are the sha-pinned pack files;
//   2. every Listening part has all its clips rendered from THIS script with a passed listen check (else the test would not be offered);
//   3. every clip and picture the rows point to is SERVED by the live site with the committed bytes (sha256), i.e. the merge is deployed;
//   4. no row's taskType + title is taken by a live row, and no row's text overlaps a live item's (5-gram share ≥ TRUE_DUP).
// It creates only. It never updates or deletes a row: a row whose key exists is reported and left as it is.
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import type { PrismaClient, Prisma } from "@prisma/client";
import { checkInputs, readLR, readManifest, readWS } from "../../../src/lib/factory/rr475/inputs";
import { packRows, storedRow, type Row } from "../../../src/lib/factory/rr475/build";
import { canon } from "../../../src/lib/factory/rr418/plan";

export const TRUE_DUP = 0.6;
export const ORIGIN = process.env.ALMICELPIP_ORIGIN ?? "https://almicelpip.almiworld.com";
const COLS = ["subTest", "taskType", "title", "prompt", "payload", "difficulty", "topicTag", "active", "audioUrl", "audioDurationSec", "guidanceNote", "timeLimitSeconds"] as const;
const SELECT = { id: true, ...Object.fromEntries(COLS.map((c) => [c, true])) } as Record<string, true>;
type Live = Record<(typeof COLS)[number], unknown> & { id: string; taskType: string; title: string };
type Db = Pick<PrismaClient, "celpipItem">;

const key = (r: { taskType: unknown; title: unknown }) => `${r.taskType}::${r.title}`;
const words = (s: string) => s.toLowerCase().match(/[a-z0-9']+/g) ?? [];
const grams = (s: string) => { const w = words(s), g = new Set<string>(); for (let i = 0; i + 5 <= w.length; i++) g.add(w.slice(i, i + 5).join(" ")); return g; };
/** the task text of a row (what a learner reads or hears), without the fixed instructions */
const taskText = (r: { payload: unknown; title: unknown }) => JSON.stringify(r.payload).replace(/"(fullTest|speakers|sections|options|imageUrl|audioUrl|wordMin|wordMax|prepSeconds|speakSeconds|chooseSeconds)":(\{[^}]*\}|\[[^\]]*\]|"[^"]*"|\d+)/g, "");

/** every URL the rows point to that must be served: clips and pictures, with the bytes they must have */
export function assetsOf(rows: Row[]): { url: string; file: string }[] {
  const urls = new Set<string>();
  const walk = (x: unknown) => {
    if (typeof x === "string" && /^\/(audio|images)\/rr475\//.test(x)) urls.add(x);
    else if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === "object") Object.values(x).forEach(walk);
  };
  for (const r of rows) { walk(r.payload); walk(r.audioUrl); }
  return [...urls].sort().map((url) => ({ url, file: `public${url}` }));
}
const sha256 = (b: Buffer | Uint8Array) => createHash("sha256").update(b).digest("hex");

export async function servedProblems(rows: Row[], origin = ORIGIN, fetcher: typeof fetch = fetch): Promise<string[]> {
  const out: string[] = [];
  for (const a of assetsOf(rows)) {
    if (!existsSync(a.file)) { out.push(`${a.url}: not in the repo`); continue; }
    const want = sha256(readFileSync(a.file));
    try {
      const res = await fetcher(`${origin}${a.url}`, { cache: "no-store" } as RequestInit);
      if (!res.ok) { out.push(`${a.url}: HTTP ${res.status}`); continue; }
      const got = sha256(new Uint8Array(await res.arrayBuffer()));
      if (got !== want) out.push(`${a.url}: served bytes differ from the repo`);
    } catch (e) { out.push(`${a.url}: ${String((e as Error)?.message ?? e).slice(0, 80)}`); }
  }
  return out;
}

export async function plan(db: Db, opts: { origin?: string; fetcher?: typeof fetch; skipServed?: boolean } = {}) {
  checkInputs();
  const rows = packRows(readLR(), readWS(), readManifest());
  const live = (await db.celpipItem.findMany({ select: SELECT, orderBy: { id: "asc" } })) as unknown as Live[];
  const byKey = new Map(live.map((r) => [key(r), r]));
  const liveG = live.map((r) => ({ title: r.title, g: grams(taskText(r)) }));
  const audioBad = rows.filter((r) => r.subTest === "LISTENING" && !r.active).map((r) => r.key);
  const served = opts.skipServed ? [] : await servedProblems(rows, opts.origin, opts.fetcher);
  const items = rows.map((r) => {
    const have = byKey.get(key(r));
    if (have) {
      const same = COLS.every((c) => canon(have[c]) === canon((storedRow(r) as Record<string, unknown>)[c]));
      return { r, status: same ? ("already" as const) : ("taken" as const), dup: null as null | { title: string; o: number } };
    }
    const g = grams(taskText(r));
    let dup: { title: string; o: number } | null = null;
    for (const l of liveG) { let n = 0; for (const x of g) if (l.g.has(x)) n++; const o = g.size ? n / g.size : 0; if (o >= TRUE_DUP && (!dup || o > dup.o)) dup = { title: l.title, o }; }
    return { r, status: dup ? ("duplicate" as const) : ("create" as const), dup };
  });
  return { rows, live, items, audioBad, served };
}

type Plan = Awaited<ReturnType<typeof plan>>;
function report(p: Plan) {
  const n = (s: string) => p.items.filter((x) => x.status === s).length;
  console.log("RR-475 plan (a dry run writes nothing). Creates only: no UPDATE, no DELETE, no table change.");
  console.log(`live rows: ${p.live.length} · pack rows: ${p.rows.length} → create ${n("create")}, already there ${n("already")}, key taken by a different live row ${n("taken")}, true duplicate ${n("duplicate")}`);
  for (const x of p.items.filter((x) => x.status === "taken" || x.status === "duplicate")) console.log(`  ${x.status.toUpperCase()} ${x.r.key} ${x.r.title}${x.dup ? ` ~ ${x.dup.title} (${x.dup.o.toFixed(2)})` : ""}`);
  console.log(`audio: ${p.audioBad.length ? `INCOMPLETE for ${p.audioBad.join(", ")}` : "every Listening part has passing clips"}`);
  console.log(`served assets: ${p.served.length ? `${p.served.length} problem(s)` : "every clip and picture is served with the committed bytes"}`);
  for (const s of p.served.slice(0, 10)) console.log(`  ${s}`);
  const by: Record<string, number> = {};
  for (const x of p.items.filter((x) => x.status === "create")) by[x.r.taskType] = (by[x.r.taskType] ?? 0) + 1;
  console.log(`to create by task type: ${Object.entries(by).map(([k, v]) => `${k} ${v}`).join(" · ") || "none"}`);
}
export const refusal = (p: Plan) => [
  ...(p.audioBad.length ? [`${p.audioBad.length} Listening part(s) have no passing audio`] : []),
  ...(p.served.length ? [`${p.served.length} clip/picture problem(s) on ${ORIGIN} (is the merge deployed?)`] : []),
  ...(p.items.some((x) => x.status === "taken") ? ["a pack key is taken by a different live row"] : []),
];

export async function run(db: PrismaClient, opts: { write: boolean; yes: boolean; origin?: string; fetcher?: typeof fetch; skipServed?: boolean }): Promise<number> {
  const p = await plan(db, opts);
  report(p);
  if (!opts.write) { console.log("DRY RUN: nothing written."); return 0; }
  if (!opts.yes) { console.log("NOT WRITTEN: the write needs both --write and --yes-insert."); return 1; }
  const no = refusal(p);
  if (no.length) { console.log(`NOT WRITTEN: ${no.join("; ")}.`); return 1; }
  const create = p.items.filter((x) => x.status === "create").map((x) => storedRow(x.r));
  if (!create.length) { console.log("Nothing to create."); return 0; }
  await db.$transaction(async (tx) => {
    // made again inside the transaction: a row that appeared since the plan is not created twice
    const have = new Set((await tx.celpipItem.findMany({ select: { taskType: true, title: true } })).map(key));
    const data = create.filter((c) => !have.has(key(c)));
    await tx.celpipItem.createMany({ data: data.map((c) => ({ ...c, taskType: c.taskType as never, payload: c.payload as Prisma.InputJsonValue })) });
  }, { timeout: 300_000, maxWait: 30_000 });
  // readback: every created row, every column, compared by content (jsonb reorders keys)
  const back = (await db.celpipItem.findMany({ where: { OR: create.map((c) => ({ taskType: c.taskType as never, title: c.title })) }, select: SELECT })) as unknown as Live[];
  const got = new Map(back.map((r) => [key(r), r]));
  const bad: string[] = [];
  for (const c of create) {
    const r = got.get(key(c));
    if (!r) { bad.push(`${c.title}: not found`); continue; }
    for (const col of COLS) if (canon(r[col]) !== canon((c as Record<string, unknown>)[col])) bad.push(`${c.title}: ${col} differs`);
  }
  console.log(`WROTE ${create.length} rows in one transaction. Readback: ${create.length - new Set(bad.map((b) => b.split(":")[0])).size} of ${create.length} identical in all ${COLS.length} columns.`);
  for (const b of bad.slice(0, 20)) console.log(`  READBACK ${b}`);
  return bad.length ? 1 : 0;
}

if (process.argv[1] && /apply-rr475\.ts$/.test(process.argv[1])) {
  void (async () => {
    const { prisma443 } = await import("../rr418/db-443");
    const db = prisma443();
    run(db, { write: process.argv.includes("--write"), yes: process.argv.includes("--yes-insert") })
      .then((code) => { process.exitCode = code; })
      .catch((e) => { console.error(`STOPPED: ${String((e as Error)?.message ?? e).replace(/postgres(ql)?:\/\/\S+/gi, "<address hidden>").slice(0, 600)}`); process.exitCode = 1; })
      .finally(() => db.$disconnect());
  })();
}
