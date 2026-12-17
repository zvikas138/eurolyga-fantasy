// Nukopijuoja ../data/*.json (be podėlio) į public/data, kad PWA galėtų juos skaityti.
import { cpSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "..", "data");
const dst = join(here, "..", "public", "data");
mkdirSync(dst, { recursive: true });
if (existsSync(src)) {
  for (const f of readdirSync(src)) {
    if (f.endsWith(".json")) cpSync(join(src, f), join(dst, f));
  }
}
console.log("Duomenys nukopijuoti į public/data");
