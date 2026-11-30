// Offline renderer for Stitch HTML exports (no CDN access needed).
// Usage: node render.mjs <stitch.html> <out.png> [width=1440] [height=2600]
// Compiles the page's inline `tailwind.config` with local Tailwind v3, swaps Google Fonts for
// local Vazirmatn + Material Symbols, then screenshots with headless Chrome.
// Remote images (lh3.googleusercontent.com) cannot load offline; they render as empty boxes.
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const [src, out, w = "1440", h = "2600"] = process.argv.slice(2);
if (!src || !out) { console.error("usage: node render.mjs in.html out.png [w] [h]"); process.exit(2); }
let html = readFileSync(src, "utf8");
const work = mkdtempSync(join(tmpdir(), "stitch-"));

// 1) tailwind config from the inline script
let config = {};
const m = html.match(/<script[^>]*id="tailwind-config"[^>]*>([\s\S]*?)<\/script>/);
if (m) {
  // Some exports have a truncated config (missing closing braces): retry with up to 6 extra "}".
  for (let extra = 0; extra <= 6; extra++) {
    try { const ctx = { tailwind: {} }; vm.runInNewContext(m[1] + "}".repeat(extra), ctx); config = ctx.tailwind.config || {}; break; }
    catch (e) { if (!(e instanceof SyntaxError) && e.name !== "SyntaxError") throw e; }
  }
}
const cdn = html.match(/<script[^>]*src="https:\/\/cdn\.tailwindcss\.com[^"]*"[^>]*><\/script>/)?.[0] || "";
const plugins = [];
if (/forms/.test(cdn)) plugins.push(`require(${JSON.stringify(join(here, "node_modules/@tailwindcss/forms"))})`);
if (/container-queries/.test(cdn)) plugins.push(`require(${JSON.stringify(join(here, "node_modules/@tailwindcss/container-queries"))})`);
const page = join(work, "page.html");
writeFileSync(page, html);
writeFileSync(join(work, "tailwind.config.cjs"),
  `module.exports = Object.assign(${JSON.stringify(config)}, { content: [${JSON.stringify(page)}], plugins: [${plugins.join(",")}] });`);
// Stitch pages may put custom CSS with @apply in <style type="text/tailwindcss">; include it.
const twStyles = [...html.matchAll(/<style[^>]*type="text\/tailwindcss"[^>]*>([\s\S]*?)<\/style>/g)].map(x => x[1]).join("\n");
writeFileSync(join(work, "in.css"), `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n${twStyles}\n`);
execFileSync(join(here, "node_modules/.bin/tailwindcss"), ["-c", join(work, "tailwind.config.cjs"), "-i", join(work, "in.css"), "-o", join(work, "out.css")], { stdio: "ignore" });

// 2) local fonts
const fontDir = join(here, "node_modules/@fontsource/vazirmatn/files");
const ms = join(here, "node_modules/material-symbols");
const fonts = `@import url('file://${ms}/outlined.css');\n` + [400, 500, 600, 700, 800].map(wt =>
  `@font-face{font-family:'Vazirmatn';font-weight:${wt};src:url('file://${fontDir}/vazirmatn-arabic-${wt}-normal.woff2') format('woff2'),url('file://${fontDir}/vazirmatn-latin-${wt}-normal.woff2') format('woff2');}`).join("\n")
  + `\n@font-face{font-family:'Plus Jakarta Sans';src:local('Vazirmatn');}`
;

html = html
  .replace(/<script[^>]*src="https:\/\/cdn\.tailwindcss\.com[^"]*"[^>]*><\/script>/g, "")
  .replace(/<script[^>]*id="tailwind-config"[^>]*>[\s\S]*?<\/script>/g, "")
  .replace(/<link[^>]*fonts\.googleapis\.com[^>]*>/g, "")
  .replace(/<style[^>]*type="text\/tailwindcss"[^>]*>[\s\S]*?<\/style>/g, "")
  .replace(/<head>/, `<head><style>${fonts}\n${readFileSync(join(work, "out.css"), "utf8")}</style>`);
const final = join(work, "final.html");
writeFileSync(final, html);
execFileSync("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
  "--allow-file-access-from-files", `--window-size=${w},${h}`, "--virtual-time-budget=6000",
  `--screenshot=${resolve(out)}`, `file://${final}`], { stdio: "ignore" });
console.log(`rendered ${src} -> ${out} (${w}x${h})`);
