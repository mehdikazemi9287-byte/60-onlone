// Runs right after `next build`. Serves the browser bundles from /_next/static/assets/ instead of
// /_next/static/chunks/: on 2026-12-23 every URL containing the word "chunks" was cut off between the visitor and
// the server (even for missing files, even by direct IP) while all other paths loaded, so pages never became
// interactive. Next.js has no option for this folder name, so the build output is rewritten. "assets" has the same
// length as "chunks", which keeps every length-prefixed payload valid. Server-only files (.next/server/chunks) stay.
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dist = process.argv[2] || process.env.REVIEW_DIST_DIR || ".next";
const from = join(dist, "static", "chunks"), to = join(dist, "static", "assets");
const TEXT = /\.(?:js|mjs|cjs|json|html|rsc|body|meta|css|map|txt)$/;
const NEEDLE = /(static(?:\/|\\\/|%2F))chunks(?=\/|\\\/|%2F)/gi;

if (!existsSync(from)) { console.error(`rename-static-dir: ${from} not found`); process.exit(1); }
if (existsSync(to)) { console.error(`rename-static-dir: ${to} already exists`); process.exit(1); }

function* files(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (p !== join(dist, "cache")) yield* files(p); }
    else if (TEXT.test(e.name)) yield p;
  }
}

renameSync(from, to);
let changed = 0;
for (const p of files(dist)) {
  const s = readFileSync(p, "utf8"), out = s.replace(NEEDLE, "$1assets");
  if (out !== s) { writeFileSync(p, out); changed += 1; }
}
let left = 0;
for (const p of files(dist)) { NEEDLE.lastIndex = 0; if (NEEDLE.test(readFileSync(p, "utf8"))) { left += 1; console.error("still references static/chunks:", p); } }
if (!changed || left) process.exit(1);
console.log(`rename-static-dir: static/chunks -> static/assets (${changed} files updated)`);
