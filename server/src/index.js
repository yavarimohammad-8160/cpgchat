import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";

const dir = dirname(fileURLToPath(import.meta.url));
const parts = ["p0.z64", "p1.z64", "p2.z64"];
const code = Buffer.concat(parts.map((f) => inflateSync(Buffer.from(readFileSync(join(dir, f), "utf8"), "base64")))).toString("utf8");
const out = join(dir, "_assembled.mjs");
writeFileSync(out, code);
await import(pathToFileURL(out).href);
