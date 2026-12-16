"use client";
// «لوگوی برندها»: real storefront brands (same list as /storefront/brands) and their OFFICIAL logo.
// Logos come only from approved media in the library (upload + approval at /admin/media). No drawn/look-alike logos.
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { brandLogo } from "@/lib/brand-logos";
import { MediaImagePicker } from "./MediaImagePicker";
import a from "./admin.module.css";
import s from "@/components/content/content.module.css";

type Row = { name: string; product_count: number; image_url: string | null; logo_url: string | null };

export default function AdminBrandLogos() {
  const { token } = useAuth();
  const [items, setItems] = useState<Row[]>([]), [selected, setSelected] = useState<Row | null>(null), [url, setUrl] = useState("");
  const [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [q, setQ] = useState("");
  async function load() {
    if (!token) return;
    setBusy(true); setError("");
    try { setItems((await apiRequest<{ items: Row[] }>("/admin/catalog/brand-logos", { token })).items); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  function choose(r: Row) { setSelected(r); setUrl(r.logo_url ?? ""); setReason(""); setNotice(""); }
  async function save() {
    if (!token || !selected) return;
    setBusy(true); setError("");
    try {
      await apiRequest("/admin/catalog/brand-logos", { token, method: "PUT", body: JSON.stringify({ name: selected.name, logo_url: url, reason }) });
      setNotice(`لوگوی ${selected.name} ذخیره شد.`); setSelected(null); await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const visible = items.filter((r) => !q || r.name.includes(q));
  return (
    <section className={s.editor}>
      <header className={s.toolbar}><div><h1>لوگوی برندها</h1><p>فقط لوگوی رسمی برند (از سایت برند یا ارسالی برند/تأمین‌کننده) را در کتابخانه رسانه بارگذاری و تأیید کنید، سپس اینجا به برند وصل کنید. صفحه اول فقط برندهای دارای لوگو را نشان می‌دهد.</p></div>
        <button className={a.secondary} onClick={() => void load()} disabled={busy}>به‌روزرسانی</button></header>
      {error && <p role="alert" className={s.message}>{error}</p>}
      {notice && <p role="status" className={s.message}>{notice}</p>}
      {selected && (
        <form className={s.panel} onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <h2>لوگوی {selected.name}</h2>
          {brandLogo(selected.name) && <p className={s.note}>این برند لوگوی ثابت در کد دارد که اولویت نمایش با همان است.</p>}
          <MediaImagePicker label="لوگوی رسمی برند" value={url} onChange={setUrl} />
          <label>منبع لوگو و دلیل تغییر<textarea required minLength={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثلاً: فایل رسمی از سایت برند" /></label>
          <div className={s.toolbar}><button className={a.primary} disabled={busy || reason.trim().length < 3}>{busy ? "در حال ذخیره…" : "ثبت لوگو"}</button>
            <button type="button" className={a.secondary} onClick={() => setSelected(null)}>انصراف</button></div>
        </form>
      )}
      <div className={s.panel}>
        <label>جست‌وجوی برند<input value={q} onChange={(e) => setQ(e.target.value)} /></label>
        {busy && !items.length ? <p role="status">در حال دریافت برندها…</p> : !visible.length ? <p>برندی یافت نشد.</p> : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 12 }}>
            {visible.map((r) => {
              const logo = brandLogo(r.name)?.src ?? r.logo_url;
              return (
                <div key={r.name} style={{ border: "1px solid #DFE5E9", borderRadius: 12, padding: 12, display: "grid", gap: 6, justifyItems: "center" }}>
                  {logo
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={logo} alt={`لوگوی ${r.name}`} style={{ width: 64, height: 64, objectFit: "contain" }} />
                    : <span style={{ width: 64, height: 64, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11 }}>بدون لوگو</span>}
                  <b>{r.name}</b><small>{new Intl.NumberFormat("fa-IR").format(r.product_count)} کالا</small>
                  <button className={a.secondary} disabled={busy} onClick={() => choose(r)}>{r.logo_url ? "تغییر لوگو" : "افزودن لوگو"}</button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
