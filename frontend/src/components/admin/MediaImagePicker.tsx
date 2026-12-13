"use client";
// Pick one dedicated display image from the existing media library (approved/public assets only).
// Upload and approval stay in /admin/media, the project's single image-upload flow. Empty = no
// dedicated image, so the storefront keeps its current fallback. No placeholder is ever invented.
import { useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

type Asset = { id: string; url: string; alt_text: string; thumbnail_data_uri: string };

export function MediaImagePicker({ value, onChange, label = "تصویر اختصاصی" }: { value: string; onChange: (url: string) => void; label?: string }) {
  const { token } = useAuth();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load(p = page) {
    if (!token) return;
    setBusy(true); setError("");
    try {
      const d = await apiRequest<{ items: Asset[]; total: number }>(`/admin/media?status=public&page=${p}&q=${encodeURIComponent(q)}`, { token });
      setAssets(d.items); setTotal(d.total); setPage(p);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <fieldset style={{ border: "1px solid #DFE5E9", borderRadius: 12, padding: 12, display: "grid", gap: 8 }}>
      <legend>{label}</legend>
      {value ? (
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt="تصویر انتخاب‌شده" style={{ width: 96, height: 72, objectFit: "cover", borderRadius: 8, background: "#F8F7F4" }} />
          <button type="button" onClick={() => onChange("")}>حذف انتخاب (نمایش تصویر پیش‌فرض فعلی)</button>
        </div>
      ) : <p style={{ fontSize: 12 }}>تصویر اختصاصی ندارد؛ نمایش فعلی (تصویر کالاها یا آیکن) حفظ می‌شود.</p>}
      <p style={{ fontSize: 12 }}>فقط تصاویر تأییدشده‌ی عمومی قابل انتخاب‌اند. برای بارگذاری و تأیید تصویر تازه، <Link href="/admin/media" target="_blank" rel="noopener noreferrer">کتابخانه رسانه</Link> را باز کنید و سپس فهرست را تازه کنید.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی متن جایگزین" aria-label="جست‌وجوی تصویر" />
        <button type="button" disabled={busy} onClick={() => void load(1)}>{busy ? "در حال دریافت…" : "دریافت تصاویر تأییدشده"}</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {assets.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(96px,1fr))", gap: 8 }}>
          {assets.map((x) => (
            <button type="button" key={x.id} onClick={() => onChange(x.url)} aria-pressed={value === x.url} title={x.alt_text}
              style={{ border: value === x.url ? "2px solid #112D46" : "1px solid #DFE5E9", borderRadius: 8, padding: 4, background: "#fff" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={x.thumbnail_data_uri} alt={x.alt_text} style={{ width: "100%", aspectRatio: "1", objectFit: "cover" }} />
              <small style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.alt_text}</small>
            </button>
          ))}
        </div>
      )}
      {total > 24 && (
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button type="button" disabled={busy || page === 1} onClick={() => void load(page - 1)}>قبلی</button>
          <span>صفحه {page}</span>
          <button type="button" disabled={busy || page * 24 >= total} onClick={() => void load(page + 1)}>بعدی</button>
        </div>
      )}
    </fieldset>
  );
}
