// RR-475 · the frozen pack inputs: read from their sha256-pinned copies in src/content/factory/rr475/ (the owner's pack2026 files,
// byte for byte). A changed byte stops every RR-475 script before it builds anything.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Manifest, PackLR, PackWS } from "./build";

export const DIR = join("src", "content", "factory", "rr475");
export const INPUTS = Object.freeze({
  "CELPIP_pack_LISTENING_READING.json": "bd9179db273c0e09b756f08e883ea7b1dc3637e1ba5a956a8f8af9aa21fb2168",
  "CELPIP_pack_WRITING_SPEAKING.json": "53dfdecc09b8652264b89eafbb6aea24c35582e4446599ba6209a22102e783d9",
});
export const MANIFEST_FILE = join(DIR, "audio-manifest.json");
export const MODELS_FILE = join(DIR, "model-answers.json");

/** → [] when every input has its pinned sha256; otherwise one line per problem */
export function inputProblems(root = "."): string[] {
  const out: string[] = [];
  for (const [f, want] of Object.entries(INPUTS)) {
    const p = join(root, DIR, f);
    if (!existsSync(p)) { out.push(`${f}: missing`); continue; }
    const got = createHash("sha256").update(readFileSync(p)).digest("hex");
    if (got !== want) out.push(`${f}: sha256 ${got.slice(0, 12)}… is not the pinned ${want.slice(0, 12)}…`);
  }
  return out;
}
export function checkInputs(root = "."): void {
  const p = inputProblems(root);
  if (p.length) throw new Error(`RR-475 inputs changed: ${p.join("; ")}`);
}
const json = <T>(root: string, f: string): T => JSON.parse(readFileSync(join(root, DIR, f), "utf8")) as T;
export const readLR = (root = ".") => json<PackLR>(root, "CELPIP_pack_LISTENING_READING.json");
export const readWS = (root = ".") => json<PackWS>(root, "CELPIP_pack_WRITING_SPEAKING.json");
export const readManifest = (root = "."): Manifest | null => (existsSync(join(root, MANIFEST_FILE)) ? (JSON.parse(readFileSync(join(root, MANIFEST_FILE), "utf8")) as Manifest) : null);
