// Official e-Namad (اینماد) trust seal. Renders NOTHING unless the owner sets the real values:
//   NEXT_PUBLIC_ENAMAD_ID + NEXT_PUBLIC_ENAMAD_CODE, or NEXT_PUBLIC_ENAMAD_HTML (the snippet from the e-Namad panel).
// From the HTML snippet only id and Code are read; the markup below is ours, so no raw HTML is injected.
// NEXT_PUBLIC_* values are inlined at build time: set them before the frontend build.
const ID_RE = /^\d{3,12}$/;
const CODE_RE = /^[A-Za-z0-9]{6,64}$/;

export function enamadValues(env: { id?: string; code?: string; html?: string }): { id: string; code: string } | null {
  let id = (env.id ?? "").trim(), code = (env.code ?? "").trim();
  if ((!id || !code) && env.html) {
    const html = env.html;
    if (/trustseal\.enamad\.ir/i.test(html)) {
      id = html.match(/[?&]id=(\d+)/i)?.[1] ?? "";
      code = html.match(/[?&]Code=([A-Za-z0-9]+)/)?.[1] ?? "";
    }
  }
  return ID_RE.test(id) && CODE_RE.test(code) ? { id, code } : null;
}

export function TrustBadges() {
  const v = enamadValues({
    id: process.env.NEXT_PUBLIC_ENAMAD_ID,
    code: process.env.NEXT_PUBLIC_ENAMAD_CODE,
    html: process.env.NEXT_PUBLIC_ENAMAD_HTML,
  });
  if (!v) return null;
  const qs = `id=${encodeURIComponent(v.id)}&Code=${encodeURIComponent(v.code)}`;
  return (
    <div className="flex items-center gap-3" aria-label="نماد اعتماد">
      <a referrerPolicy="origin" target="_blank" rel="noopener" href={`https://trustseal.enamad.ir/?${qs}`}
        className="inline-flex rounded-lg bg-white p-1">
        {/* eslint-disable-next-line @next/next/no-img-element -- the e-Namad seal must load from its own origin */}
        <img referrerPolicy="origin" src={`https://trustseal.enamad.ir/logo.aspx?${qs}`} alt="نماد اعتماد الکترونیکی"
          width={80} height={80} loading="lazy" style={{ cursor: "pointer" }} />
      </a>
    </div>
  );
}
