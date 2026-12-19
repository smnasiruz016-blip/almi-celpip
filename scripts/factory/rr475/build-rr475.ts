// RR-475 · writes what the app reads at run time from the frozen pack (no database):
//   src/content/factory/rr475/model-answers.json   the 4 level models of every Writing/Speaking item, notes split into the 4 criteria
//   public/images/rr475/reading/CR-T0n-P2.svg      the Reading Part 2 diagram, drawn from its data
// and prints the row counts. Run: npx tsx scripts/factory/rr475/build-rr475.ts   (--check: compare, write nothing; exit 1 if stale)
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { checkInputs, MODELS_FILE, readLR, readManifest, readWS } from "../../../src/lib/factory/rr475/inputs";
import { diagrams, modelItems, packRows } from "../../../src/lib/factory/rr475/build";

checkInputs();
const CHECK = process.argv.includes("--check");
const lr = readLR(), ws = readWS();
const m = modelItems(ws);
const out = `${JSON.stringify({ schema: 1, note: "RR-475: models at CELPIP 11–12 / 9 / 7 / 5 from CELPIP_pack_WRITING_SPEAKING.json, built by scripts/factory/rr475/build-rr475.ts. Do not edit by hand.", items: m.items }, null, 1)}\n`;
const files: [string, string][] = [[MODELS_FILE, out], ...diagrams(lr).map((d): [string, string] => [d.file, d.svg])];
let stale = 0;
for (const [f, body] of files) {
  const same = existsSync(f) && readFileSync(f, "utf8") === body;
  if (CHECK) { if (!same) { stale++; console.log(`stale: ${f}`); } continue; }
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, body);
}
const rows = packRows(lr, ws, readManifest());
const by: Record<string, number> = {};
for (const r of rows) by[r.taskType] = (by[r.taskType] ?? 0) + 1;
console.log(`rows ${rows.length} (active ${rows.filter((r) => r.active).length}) · model items ${m.items.length} · note 3 split ${m.split}, kept whole ${m.whole}`);
console.log(Object.entries(by).map(([k, v]) => `${k} ${v}`).join(" · "));
if (CHECK) { console.log(stale ? `${stale} generated file(s) stale` : "generated files current"); process.exit(stale ? 1 : 0); }
console.log(`wrote ${files.length} files`);
