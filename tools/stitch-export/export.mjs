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

const manifest = { project_id: projectId, exported_at: new Date().toISOString(), screens: [], failures: [] };
let n = 0;
for (const item of screens) {
  n += 1;
  // Newer Stitch projects list ids as "node_<digits>"; get_screen wants the bare id.
  const rawId = String(item.name || item.id || "").split("/").pop().replace(/^node_/, "");
  const name = `projects/${projectId}/screens/${rawId}`;
  const screenId = rawId;
  const base = `${String(n).padStart(3, "0")}-${slug(item.title)}`;
  try {
    let s;
    try { s = await client.callTool("get_screen", { name }); }
    catch (e1) { s = await client.callTool("get_screen", { projectId, screenId: `node_${screenId}` }); }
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
