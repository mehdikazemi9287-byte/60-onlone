"use client";
import Link from "next/link";
import LegacyMatch from "./LegacyMatch";
import PriceSheetImport from "./admin/PriceSheetImport";
import { FormEvent, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useCanUseAdmin, useStaffCan } from "@/lib/admin-access";
import { useAdminEditorState } from "./admin/AdminShell";
import { CATALOG_CSV_TEMPLATE, readCatalogCsv } from "./admin/catalog-file";
import { adminNumber, provenanceFa, statusFa } from "@/lib/admin-labels";
import c from "./content/content.module.css";
import a from "./admin/admin.module.css";
import t from "./admin/panel.module.css";
type Category = { slug: string; name_fa: string; level: string; id: number; parent_id: number | null };
type Master = {
  id: number;
  canonical_name_fa: string;
  brand?: string;
  category?: string;
  status: string;
  provenance: string;
  image_urls?: string[];
};
type Preview = {
  total: number;
  valid: number;
  invalid: number;
  created: number;
  updated: number;
  published: number;
  confirmed: boolean;
  preview_token: string | null;
  rows: {
    row_number: number;
    status: string;
    errors: string[];
    data: { canonical_name_fa: string; category_slug: string };
  }[];
};
export default function AdminCatalog() {
  const { user, token, loading } = useAuth();
  const canAdmin = useCanUseAdmin(user?.role);
  const canManage = useStaffCan("catalog"), canCreate = useStaffCan("catalog", "uploader");
  const [q, setQ] = useState(""),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1),
    [total, setTotal] = useState<number | null>(null),
    [rows, setRows] = useState<Master[]>([]),
    [category, setCategory] = useState(""),
    [status, setStatus] = useState(""),
    [categories, setCategories] = useState<Category[]>([]),
    [importOpen, setImportOpen] = useState(false);
  useEffect(() => { if (window.location.hash === "#catalog-import") setImportOpen(true); }, []);
  useEffect(() => {
    if (!token || !canAdmin) return;
    apiRequest<{ items: Category[] }>("/admin/catalog/categories", { token }).then((r) => setCategories(r.items)).catch(() => {});
  }, [token, canAdmin]);
  const [csv, setCsv] = useState(""),
    [source, setSource] = useState(""),
    [preview, setPreview] = useState<Preview | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0);
  const setDirty = useAdminEditorState();
  const fileSequence = useRef(0);
  const importInFlight = useRef(false);
  const [reading, setReading] = useState(false);
  const [listBusy, setListBusy] = useState(true);
  const [listError, setListError] = useState("");
  const hasUnsavedImport = reading || busy || Boolean((csv || source.trim()) && !preview?.confirmed);
  useEffect(() => {
    setDirty(hasUnsavedImport);
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (hasUnsavedImport) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => { window.removeEventListener("beforeunload", beforeUnload); setDirty(false); };
  }, [hasUnsavedImport, setDirty]);
  useEffect(() => () => { fileSequence.current += 1; }, []);
  async function selectFile(file: File | undefined) {
    const selection = ++fileSequence.current;
    setPreview(null); setCsv(""); setError(""); setReading(Boolean(file));
    if (!file) return;
    try {
      const text = await readCatalogCsv(file);
      // A slow, previously selected file must not replace the current selection.
      if (selection === fileSequence.current) setCsv(text);
    } catch (cause: unknown) {
      if (selection === fileSequence.current) setError(cause instanceof Error ? cause.message : "خواندن فایل انجام نشد.");
    } finally {
      if (selection === fileSequence.current) setReading(false);
    }
  }
  useEffect(() => {
    if (!token || !canAdmin) return;
    let live = true;
    setListBusy(true); setListError(""); setRows([]); setTotal(null);
    apiRequest<{ items: Master[]; total: number }>(
      "/admin/catalog/products?page_size=25&status=" +
        status +
        "&category=" +
        encodeURIComponent(category) +
        "&page=" +
        page +
        "&q=" +
        encodeURIComponent(query),
      { token },
    )
      .then((r) => {
        if (live) {
          setRows(r.items);
          setTotal(r.total);
        }
      })
      .catch((e) => {
        if (live) setListError(e instanceof Error ? e.message : "فهرست کالاها دریافت نشد.");
      })
      .finally(() => { if (live) setListBusy(false); });
    return () => {
      live = false;
    };
  }, [token, canAdmin, page, query, category, status, refresh]);
  async function upload(confirm: boolean) {
    if (importInFlight.current || reading || !token || !csv || !source.trim()) return;
    if (confirm && (!preview?.preview_token || preview.confirmed || preview.invalid > 0 || preview.valid < 1)) return;
    importInFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<Preview>("/admin/catalog/import", {
        token: token!,
        method: "POST",
        body: JSON.stringify({
          csv_text: csv,
          source,
          confirm,
          preview_token: preview?.preview_token,
        }),
      });
      setPreview(result);
      if (result.confirmed) setRefresh((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
      setPreview(null);
    } finally {
      importInFlight.current = false;
      setBusy(false);
    }
  }
  if (loading) return <p className="p-8">در حال بررسی ورود…</p>;
  if (!user)
    return (
      <main className="container-page py-12">
        <Link href="/login">ورود به حساب مدیر</Link>
      </main>
    );
  if (!canAdmin)
    return <p className="p-8">دسترسی مدیریت لازم است.</p>;
  return (
    <section className={c.editor}>
      <header className={c.toolbar}>
        <div><h1>کالاها</h1><p>همهٔ کالاهای ثبت‌شده. نمایش در فروشگاه از «بازبینی و انتشار» کنترل می‌شود.</p></div>
        <div>
          {canCreate && <Link className={a.primary} href="/admin/catalog/new">کالای جدید</Link>}
          <Link className={a.secondary} href="/admin/catalog-review">بازبینی و انتشار</Link>
        </div>
      </header>
      {listError && <div role="alert" className={c.message}><p>{listError}</p><button type="button" className="underline" onClick={() => setRefresh(v => v + 1)}>دریافت دوباره فهرست</button></div>}
      <div className={c.panel}>
        <form
          className={t.filters}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            setPage(1);
            setQuery(q);
          }}
        >
          <label>جست‌وجو<input type="search" value={q} placeholder="نام، برند یا مدل کالا…" onChange={(e) => setQ(e.target.value)} /></label>
          <label>دسته<select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
            <option value="">همهٔ دسته‌ها</option>
            {categories.filter((x) => x.level === "department").map((d) => (
              <optgroup key={d.id} label={d.name_fa}>
                {categories.filter((x) => x.parent_id === d.id).map((x) => <option key={x.id} value={x.slug}>{x.name_fa}</option>)}
              </optgroup>))}
          </select></label>
          <label>وضعیت<select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">همه</option><option value="active">فعال</option><option value="draft">پیش‌نویس</option><option value="merged">ادغام‌شده</option>
          </select></label>
          <button className={a.primary}>جست‌وجو</button>
        </form>
      </div>
      <div className={c.panel}>
        <p role="status" className={t.sub}>{listBusy ? "در حال دریافت کالاها…" : total === null ? "تعداد کالاها در دسترس نیست." : `${adminNumber(total)} کالا`}</p>
        {!listBusy && total === 0 && <p>کالایی با این جست‌وجو پیدا نشد.</p>}
        {rows.length > 0 && <div className={t.scroll}><table className={t.table}>
          <thead><tr><th>کالا</th><th>برند</th><th>وضعیت</th><th>کارها</th></tr></thead>
          <tbody>{rows.map((p) => (
            <tr key={p.id}>
              <td><div className={t.product}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.image_urls?.[0] ? <img className={t.thumb} src={p.image_urls[0]} alt="" loading="lazy" /> : <span className={t.thumb}>بدون عکس</span>}
                <div><b>{p.canonical_name_fa}</b><span className={t.sub}>{categories.find((x) => x.slug === p.category)?.name_fa ?? p.category ?? "بدون دسته"} · شمارهٔ {adminNumber(p.id)}{p.provenance !== "real" ? ` · ${provenanceFa(p.provenance)}` : ""}</span></div>
              </div></td>
              <td>{p.brand || "—"}</td>
              <td><span className={`${t.chip} ${p.status === "active" ? t.ok : ""}`}>{statusFa(p.status)}</span></td>
              <td>{p.provenance === "real" && p.status !== "merged" && <div className={t.actions}>
                <Link href={`/admin/catalog/${p.id}/edit`}>مشخصات و توضیح</Link>
                {canManage && <Link href={`/admin/catalog/${p.id}/identity`}>نام، برند، دسته</Link>}
                {canManage && <Link href={`/admin/catalog/${p.id}/manage`}>کد و منبع</Link>}
              </div>}</td>
            </tr>))}</tbody>
        </table></div>}
        <nav className={t.pager} aria-label="صفحه‌ها">
          <button className={a.secondary} disabled={listBusy || page <= 1} onClick={() => setPage((v) => v - 1)}>قبلی</button>
          <span>صفحهٔ {adminNumber(page)}</span>
          <button className={a.secondary} disabled={listBusy || total === null || page * 25 >= total} onClick={() => setPage((v) => v + 1)}>بعدی</button>
        </nav>
      </div>
      <details className={`${c.panel} ${t.fold}`}><summary>کالاهای قدیمی بدون مرجع</summary>
      {canManage && <LegacyMatch token={token!} masters={rows} />}
      </details>
      {canManage && token && <PriceSheetImport token={token} />}
      {canManage && <details id="catalog-import" open={importOpen} onToggle={(e) => setImportOpen(e.currentTarget.open)} aria-busy={reading || busy} className={`${c.panel} ${t.fold} space-y-4 scroll-mt-24`}>
        <summary>ورود گروهی کالا از فایل CSV</summary>
        <div className="flex flex-wrap gap-4">
          <a className="underline" href={"data:text/csv;charset=utf-8," + encodeURIComponent(CATALOG_CSV_TEMPLATE)} download="60online-products-template.csv">دریافت قالب خالی CSV</a>
          <Link className="underline" href="/admin/taxonomy">بررسی دسته‌بندی‌ها</Link>
        </div>
        <p className="text-sm">قالب فقط سرستون دارد؛ نام کالا و شناسهٔ دسته را از اطلاعات واقعی تکمیل کنید. ابتدا پیش‌نمایش بگیرید؛ ثبت فقط با تأیید همین فایل انجام می‌شود.</p>
        {error && <p role="alert">{error}</p>}
        {reading && <p role="status">در حال خواندن و بررسی فایل…</p>}
        <p>
          فایل UTF-8 با ستون‌های canonical_name_fa و category_slug لازم است.
          مقدار active در publish_status درخواست انتشار کاتالوگ است؛ قیمت و
          موجودی فروش باید جداگانه تأیید شوند.
        </p>
        <label className="block">
          فایل CSV
          <input
            className="block my-2 max-w-full"
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(e) => { void selectFile(e.target.files?.[0]); }}
          />
        </label>
        <label className="block">
          منشأ و شرح نسخه فایل
          <input
            className="block w-full border rounded-xl p-3"
            maxLength={500}
            value={source}
            disabled={busy}
            onChange={(e) => {
              setSource(e.target.value);
              setPreview(null);
            }}
          />
        </label>
        <button
          className="btn-primary"
          disabled={busy || reading || !csv || !source.trim()}
          onClick={() => upload(false)}
        >
          بررسی و پیش‌نمایش
        </button>
        {preview && (
          <div className="space-y-3">
            <p>
              معتبر: {preview.valid} · نامعتبر: {preview.invalid}
            </p>
            {preview.rows.map((row) => (
              <div className="border-b py-2" key={row.row_number}>
                <p>
                  ردیف {row.row_number}: {row.data.canonical_name_fa} ·{" "}
                  {row.data.category_slug}
                </p>
                {row.errors.map((e, i) => (
                  <p key={i}>{e}</p>
                ))}
              </div>
            ))}
            {preview.confirmed ? (
              <p role="status">
                ثبت انجام شد: {preview.created} جدید، {preview.updated} اصلاح،{" "}
                {preview.published} انتشار
              </p>
            ) : (
              <button
                className="btn-primary"
                disabled={busy || reading || !preview.preview_token || preview.invalid > 0 || preview.valid < 1}
                onClick={() => upload(true)}
              >
                تأیید ورود همین فایل
              </button>
            )}
          </div>
        )}
      </details>}
    </section>
  );
}
