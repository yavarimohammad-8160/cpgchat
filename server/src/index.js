import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";

const dir = dirname(fileURLToPath(import.meta.url));
const parts = ["p0.z64", "p1.z64", "p2.z64", "p3.z64", "p4.z64", "p5.z64"];
try {
  const code = Buffer.concat(
    parts.map((f) => inflateSync(Buffer.from(readFileSync(join(dir, f), "utf8").trim(), "base64")))
  ).toString("utf8");
  const out = join(dir, "_assembled.mjs");
  writeFileSync(out, code);
  await import(pathToFileURL(out).href);
} catch (err) {
  console.error("INDEX_LOADER_FAILED", err);
  process.exit(1);
}
