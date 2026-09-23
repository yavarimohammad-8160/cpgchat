import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const parts = ["p0.txt", "p1.txt", "p2.txt"];
const code = parts.map((f) => readFileSync(join(dir, f), "utf8")).join("");
const out = join(dir, "_assembled.mjs");
writeFileSync(out, code);
await import(pathToFileURL(out).href);
