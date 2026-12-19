// RR-475 · the create-only write for real, against a LOCAL Postgres (never production), with the owner's EXACT client (prisma443(): Prisma +
// the Neon adapter over a WebSocket; here the WebSocket goes to a local proxy). The schema is this repo's own migrations (migrate deploy);
// the rows are the 19 Dec 2026 read-only export of production (253 items). The "served" check reads the clips and pictures from the repo.
//   A. production as exported;   B. the deploy's seed:prod ran first (it must insert nothing).
// Each: dry run · the write without --yes-insert (refused) · the write · per-row readback · a second run (creates nothing) · seed:prod after
// (inserts nothing) · the 8 + 8 new full tests are whole and active.   Needs PostgreSQL binaries (PG_BIN).
//   npx tsx scripts/factory/rr475/rr475-local-pg.test.ts
import { spawnSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { PrismaClient, type Prisma } from "@prisma/client";
import { neonConfig } from "@neondatabase/serverless";
import { prisma443 } from "../rr418/db-443";
import { startWsTcpProxy } from "../rr418/ws-tcp-proxy";
import { keyOf } from "../rr418/seed-plan";
import { presentKeys, seedItems } from "../../seed/append";
import { run } from "./apply-rr475";

const PG_BIN = process.env.PG_BIN ?? "C:\\Program Files\\PostgreSQL\\18\\bin";
const exe = (n: string) => join(PG_BIN, process.platform === "win32" ? `${n}.exe` : n);
if (!existsSync(exe("initdb"))) { console.log(`SKIPPED — no PostgreSQL binaries at ${PG_BIN}`); process.exit(0); }

const PORT = 55800 + Math.floor(Math.random() * 400);
const DIR = mkdtempSync(join(tmpdir(), "rr475pg-"));
const sh = (cmd: string, args: string[], env: Record<string, string> = {}) => {
  const r = spawnSync(cmd, args, { windowsHide: true, encoding: "utf8", env: { ...process.env, ...env }, shell: false });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")}: ${r.stderr || r.stdout}`);
  return r.stdout;
};
const psql = (db: string, sql: string) => sh(exe("psql"), ["-h", "127.0.0.1", "-p", String(PORT), "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-qAt", "-c", sql]);
const local = (db: string) => `postgresql://postgres@127.0.0.1:${PORT}/${db}`;

type ExportRow = { id: string; subTest: string; taskType: string; title: string; prompt: string; payload: unknown; difficulty: string; audioUrl: string | null; audioDurationSec: number | null; guidanceNote: string | null; timeLimitSeconds: number; topicTag: string; active: boolean; createdAt: string };
const EXPORT = (JSON.parse(readFileSync("scripts/factory/fixtures/rr475/live-2026-12-19.json", "utf8")) as { items: ExportRow[] }).items;
const fromRepo = (async (u: string | URL) => {
  const p = `public${String(u).replace(/^https?:\/\/[^/]+/, "")}`;
  return existsSync(p) ? new Response(readFileSync(p)) : new Response("nf", { status: 404 });
}) as typeof fetch;

async function fill(db: string) {
  const c = new PrismaClient({ datasources: { db: { url: local(db) } } });
  await c.celpipItem.createMany({ data: EXPORT.map((r) => ({ ...r, subTest: r.subTest as never, taskType: r.taskType as never, difficulty: r.difficulty as never, payload: r.payload as Prisma.InputJsonValue, createdAt: new Date(r.createdAt) })) });
  await c.$disconnect();
}
async function seedProdInserts(db: string, write: boolean): Promise<string[]> {
  const c = new PrismaClient({ datasources: { db: { url: local(db) } } });
  const seen = presentKeys(await c.celpipItem.findMany({ select: { taskType: true, title: true } }));
  const add = seedItems().filter((it) => !seen.has(keyOf(String(it.taskType), it.title)));
  if (write && add.length) await c.celpipItem.createMany({ data: add });
  await c.$disconnect();
  return add.map((a) => a.title);
}
async function capture(f: () => Promise<number>): Promise<{ code: number; out: string }> {
  const lines: string[] = [], log = console.log;
  console.log = (...a: unknown[]) => { lines.push(a.map(String).join(" ")); };
  try { return { code: await f(), out: lines.join("\n") }; } finally { console.log = log; }
}

let pg: ReturnType<typeof spawn> | null = null;
let pass = 0, fail = 0;
(async () => {
  const t = async (name: string, f: () => Promise<void>) => { try { await f(); pass++; console.log(`  PASS  ${name}`); } catch (e) { fail++; console.log(`  FAIL  ${name}\n        ${String((e as Error).message).split("\n").slice(0, 10).join("\n        ")}`); } };
  try {
    sh(exe("initdb"), ["-D", DIR + "/data", "-U", "postgres", "-A", "trust", "-E", "UTF8"]);
    pg = spawn(exe("postgres"), ["-D", DIR + "/data", "-p", String(PORT), "-c", "listen_addresses=127.0.0.1"], { windowsHide: true, stdio: "ignore" });
    for (let i = 0; i < 60; i++) { if (spawnSync(exe("pg_isready"), ["-h", "127.0.0.1", "-p", String(PORT)], { windowsHide: true }).status === 0) break; await new Promise((r) => setTimeout(r, 500)); }
    psql("postgres", "CREATE DATABASE rr475a");
    sh(process.execPath, [join("node_modules", "prisma", "build", "index.js"), "migrate", "deploy"], { DATABASE_URL: local("rr475a"), DATABASE_URL_UNPOOLED: local("rr475a") });
    await fill("rr475a");
    psql("postgres", "CREATE DATABASE rr475b TEMPLATE rr475a");
    await t("B: the deploy's seed:prod, run before the write, inserts nothing", async () => assert.deepEqual(await seedProdInserts("rr475b", true), []));
    const proxy = await startWsTcpProxy(PORT);
    const owners = (db: string) => {
      const c = prisma443(`postgresql://postgres@ep-local-rr475.neon.tech/${db}`);
      neonConfig.useSecureWebSocket = false;
      neonConfig.wsProxy = () => `127.0.0.1:${proxy.port}/v2`;
      return c;
    };
    for (const [db, label] of [["rr475a", "A: production as exported"], ["rr475b", "B: after the deploy's seed:prod"]] as const) {
      const c = owners(db);
      await t(`${label} — the DRY RUN: create 210, nothing taken, no duplicate, audio and pictures served`, async () => {
        const r = await capture(() => run(c, { write: false, yes: false, fetcher: fromRepo }));
        assert.equal(r.code, 0, r.out);
        assert.match(r.out, /live rows: 253 · pack rows: 210 → create 210, already there 0, key taken by a different live row 0, true duplicate 0/);
        assert.match(r.out, /every Listening part has passing clips/);
        assert.match(r.out, /every clip and picture is served with the committed bytes/);
        assert.match(r.out, /DRY RUN: nothing written\./);
      });
      await t(`${label} — without --yes-insert nothing is written`, async () => {
        const r = await capture(() => run(c, { write: true, yes: false, fetcher: fromRepo }));
        assert.equal(r.code, 1); assert.match(r.out, /NOT WRITTEN/);
        assert.equal(psql(db, `SELECT count(*) FROM "CelpipItem"`).trim(), "253");
      });
      await t(`${label} — the WRITE: 210 rows in one transaction, every row read back identical`, async () => {
        const r = await capture(() => run(c, { write: true, yes: true, fetcher: fromRepo }));
        assert.equal(r.code, 0, r.out);
        assert.match(r.out, /WROTE 210 rows in one transaction\. Readback: 210 of 210 identical in all 12 columns\./);
        assert.equal(psql(db, `SELECT count(*) FROM "CelpipItem"`).trim(), "463");
      });
      await t(`${label} — a second run creates nothing`, async () => {
        const r = await capture(() => run(c, { write: true, yes: true, fetcher: fromRepo }));
        assert.equal(r.code, 0, r.out);
        assert.match(r.out, /create 0, already there 210/);
        assert.equal(psql(db, `SELECT count(*) FROM "CelpipItem"`).trim(), "463");
      });
      await t(`${label} — seed:prod after the write inserts nothing; no key twice; the live rows untouched`, async () => {
        assert.deepEqual(await seedProdInserts(db, false), []);
        assert.equal(psql(db, `SELECT count(*) FROM (SELECT "taskType", title FROM "CelpipItem" GROUP BY 1, 2 HAVING count(*) > 1) d`).trim(), "0");
        const ids = EXPORT.map((e) => `'${e.id}'`).join(",");
        assert.equal(psql(db, `SELECT count(*) FROM "CelpipItem" WHERE id IN (${ids})`).trim(), "253");
      });
      await t(`${label} — 8 + 8 new full tests, each whole and active (L6–L13 with 6 parts, R6–R13 with 4)`, async () => {
        const rows = psql(db, `SELECT payload->'fullTest'->>'test', count(*), bool_and(active) FROM "CelpipItem" WHERE "topicTag" = 'full-test' GROUP BY 1 ORDER BY 1`).trim().split(/\r?\n/);
        const got = Object.fromEntries(rows.map((l) => { const [k, n, a] = l.split("|"); return [k, `${n}${a}`]; }));
        for (let i = 6; i <= 13; i++) { assert.equal(got[`L${i}`], "6t", `L${i}`); assert.equal(got[`R${i}`], "4t", `R${i}`); }
      });
      await c.$disconnect();
    }
    proxy.server.close();
  } finally {
    if (pg?.pid) { spawnSync(exe("pg_ctl"), ["-D", DIR + "/data", "stop", "-m", "immediate"], { windowsHide: true }); }
    try { rmSync(DIR, { recursive: true, force: true }); } catch { /* the data dir can stay locked a moment on Windows */ }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
})();
