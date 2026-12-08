// Stitch → GitHub exporter. Runs ONLY in GitHub Actions (no Mac, no clipboard).
// Reads every screen of a Stitch project through the official Stitch MCP API and writes, per screen:
//   <out>/screens/<NNN>-<slug>.html   raw HTML exactly as Stitch produced it
//   <out>/screens/<NNN>-<slug>.png    Stitch's screenshot (when Stitch provides one)
//   <out>/manifest.json               id, title, device, files, sha256
// Secret: STITCH_API_KEY (GitHub → Settings → Secrets → Actions). It is never printed or written to disk.
import { StitchToolClient } from "@google/stitch-sdk";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";

const projectId = process.env.STITCH_PROJECT_ID;
const out = process.env.STITCH_OUT_DIR;
if (!process.env.STITCH_API_KEY) throw new Error("STITCH_API_KEY secret is missing");
if (!/^\d+$/.test(projectId || "")) throw new Error("STITCH_PROJECT_ID must be numeric");
if (!out || out.includes("..")) throw new Error("bad STITCH_OUT_DIR");

const client = new StitchToolClient({ apiKey: process.env.STITCH_API_KEY, timeout: 300_000 });
const listed = await client.callTool("list_screens", { projectId });
const screens = listed?.screens || [];
console.log(`screens listed: ${screens.length}`);
await mkdir(`${out}/screens`, { recursive: true });

const slug = (s) => (s || "screen").normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "screen";
async function download(url) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url);
    if (r.ok) return Buffer.from(await r.arrayBuffer());
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
  throw new Error(`download failed after 3 tries`);
}

const manifest = { sample_list_keys: null, get_screen_args: null, project_id: projectId, exported_at: new Date().toISOString(), screens: [], failures: [] };
let n = 0;
for (const item of screens) {
  n += 1;
  const name = item.name || `projects/${projectId}/screens/${item.id}`;
  const screenId = name.split("/").pop();
  const base = `${String(n).padStart(3, "0")}-${slug(item.title)}`;
  try {
    if (n === 1) { manifest.sample_list_keys = Object.keys(item);
      const shape = (v) => v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "string" ? (x.startsWith("http") ? "<url>" : x.slice(0, 40)) : typeof x])) : typeof v;
      manifest.sample_html_shape = shape(item.htmlCode); manifest.sample_shot_shape = shape(item.screenshot); }
    const urlOf = (f) => f?.downloadUrl || f?.uri || f?.url || null;
    if (urlOf(item.htmlCode)) { item.htmlCode.downloadUrl = urlOf(item.htmlCode); if (item.screenshot) item.screenshot.downloadUrl = urlOf(item.screenshot); }
    let s = urlOf(item.htmlCode) ? item : null;
    const variants = [{ name }];
    let lastErr = null;
    for (const args of s ? [] : variants) {
      const c = new StitchToolClient({ apiKey: process.env.STITCH_API_KEY, timeout: 300_000 });
      try { s = await c.callTool("get_screen", args);
            if (s && n <= 2) { const shape = (v) => v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "string" ? (x.startsWith("http") ? "<url>" : x.slice(0, 60)) : (x && typeof x === "object" ? Object.keys(x).join("|") : typeof x)])) : typeof v;
              (manifest.get_screen_shapes ||= []).push({ top: shape(s), html: shape(s.htmlCode), shot: shape(s.screenshot) }); }
            if (s) break; }
      catch (e) { lastErr = e; }
      finally { try { await c.close(); } catch {} }
    }
    if (!s) throw lastErr || new Error("get_screen returned nothing");
    const entry = { n, id: screenId, title: s.title || item.title || null, device: s.deviceType || item.deviceType || null,
                    width: s.width || null, height: s.height || null, html: null, png: null, sha256: null };
    if (s.htmlCode?.downloadUrl) {
      const html = await download(s.htmlCode.downloadUrl);
      await writeFile(`${out}/screens/${base}.html`, html);
      entry.html = `screens/${base}.html`;
      entry.sha256 = createHash("sha256").update(html).digest("hex");
    }
    if (s.screenshot?.downloadUrl) {
      try {
        await writeFile(`${out}/screens/${base}.png`, await download(s.screenshot.downloadUrl));
        entry.png = `screens/${base}.png`;
      } catch { /* screenshot is optional */ }
    }
    if (s.htmlCode && !entry.html && s.htmlCode.name && n <= 3) {
      for (const path of [`${s.htmlCode.name}`, `${s.htmlCode.name}:download`, `${s.htmlCode.name}?alt=media`]) {
        try { const r = await fetch(`https://stitch.googleapis.com/v1/${path}`, { headers: { "X-Goog-Api-Key": process.env.STITCH_API_KEY } });
              (manifest.file_probe ||= []).push({ n, path: path.replace(/^projects\/\d+/, "P"), status: r.status, type: r.headers.get("content-type") }); } catch (e) { }
      }
    }
    if (!entry.html) manifest.failures.push({ n, id: screenId, title: entry.title, reason: "no HTML in get_screen" });
    manifest.screens.push(entry);
    console.log(`${base}: html=${!!entry.html} png=${!!entry.png}`);
  } catch (e) {
    manifest.failures.push({ n, id: screenId, title: item.title || null, reason: String(e.message || e).slice(0, 200) });
    console.log(`${base}: FAILED`);
  }
}
await writeFile(`${out}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n");
console.log(`done: ${manifest.screens.length} screens, ${manifest.failures.length} failures`);
