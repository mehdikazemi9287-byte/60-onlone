"use client";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { useCanUseAdmin } from "@/lib/admin-access";
import { apiRequest } from "@/lib/api";
import { statusFa, supplierTypeFa } from "@/lib/admin-labels";
import c from "./content/content.module.css";
import a from "./admin/admin.module.css";
import t from "./admin/panel.module.css";
type Supplier = {
  id: number;
  display_name: string;
  legal_name: string;
  status: string;
  supplier_type: string;
  onboarding_stage?: string;
};
export default function AdminSuppliers() {
  const { user, token, loading } = useAuth();
  const canAdmin = useCanUseAdmin(user?.role);
  const [rows, setRows] = useState<Supplier[]>([]),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [legal, setLegal] = useState(""),
    [name, setName] = useState(""),
    [national, setNational] = useState(""),
    [type, setType] = useState(""),
    [source, setSource] = useState("");
  useEffect(() => {
    if (!token || !canAdmin) return;
    let active = true;
    setBusy(true);
    setError("");
    apiRequest<{ suppliers: Supplier[] }>(
      "/admin/suppliers?limit=25&offset=" + (page - 1) * 25,
      { token },
    )
      .then((r) => {
        if (active) setRows(r.suppliers);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [token, canAdmin, page, reload]);
  async function create(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("/admin/suppliers", {
        token: token!,
        method: "POST",
        body: JSON.stringify({
          legal_name: legal,
          display_name: name,
          national_id: national,
          supplier_type: type,
          status: "pending",
          notes: source,
        }),
      });
      setNotice(
        "ثبت اولیه انجام شد؛ قرارداد، پیشنهاد معتبر و آمادگی تحویل باید جداگانه احراز شوند.",
      );
      setLegal("");
      setName("");
      setNational("");
      setSource("");
      setReload((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <p className="p-8">در حال بررسی ورود…</p>;
  if (!user)
    return (
      <main className="container-page py-12">
        <Link href="/login?next=%2Fadmin%2Fsuppliers">ورود به حساب مدیر</Link>
      </main>
    );
  if (!canAdmin)
    return <p className="p-8">دسترسی مدیریت لازم است.</p>;
  return (
    <section className={c.editor}>
      <header className={c.toolbar}>
        <div><h1>تأمین‌کنندگان</h1><p>ثبت نام تأمین‌کننده به معنی قرارداد، قیمت معتبر یا آمادگی تحویل نیست.</p></div>
        <div><Link className={a.secondary} href="/admin/offers">قیمت و موجودی</Link><Link className={a.secondary} href="/admin/catalog/sources">فایل‌های کاتالوگ</Link></div>
      </header>
      {error && <p role="alert" className={c.message}>{error}</p>}
      {notice && <p role="status" className={c.message}>{notice}</p>}
      <div className={c.panel}>
        {busy && <p role="status">در حال دریافت…</p>}
        {!busy && !rows.length && !error && <p>تأمین‌کننده‌ای در این صفحه نیست.</p>}
        {rows.length > 0 && <div className={t.scroll}><table className={t.table}>
          <thead><tr><th>تأمین‌کننده</th><th>نوع فعالیت</th><th>وضعیت</th><th>مرحلهٔ پذیرش</th><th /></tr></thead>
          <tbody>{rows.map((s) => (
            <tr key={s.id}>
              <td><b>{s.display_name}</b><span className={t.sub}>{s.legal_name}</span></td>
              <td>{supplierTypeFa(s.supplier_type)}</td>
              <td><span className={`${t.chip} ${s.status === "active" ? t.ok : t.warn}`}>{statusFa(s.status)}</span></td>
              <td><span className={`${t.chip} ${s.onboarding_stage === "approved" ? t.ok : t.warn}`}>{s.onboarding_stage ? statusFa(s.onboarding_stage) : "ثبت نشده"}</span></td>
              <td><div className={t.actions}><Link href={`/admin/suppliers/${s.id}`}>پرونده و محصولات</Link></div></td>
            </tr>))}</tbody>
        </table></div>}
        {(page > 1 || rows.length === 25) && <nav className={t.pager} aria-label="صفحه‌ها">
          <button className={a.secondary} disabled={busy || page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</button>
          <span>صفحهٔ {page.toLocaleString("fa-IR")}</span>
          <button className={a.secondary} disabled={busy || rows.length < 25} onClick={() => setPage((p) => p + 1)}>بعدی</button>
        </nav>}
      </div>
      <details className={`${c.panel} ${t.fold}`}><summary>ثبت تأمین‌کنندهٔ جدید</summary>
      <form onSubmit={create}>
        <fieldset disabled={busy} className={t.formGrid}>
          <label>
            نام حقوقی
            <input
              required
              maxLength={200}
              value={legal}
              onChange={(e) => setLegal(e.target.value)}
            />
          </label>
          <label>
            نام نمایشی
            <input
              required
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            شناسه ملی واقعی
            <input
              required
              maxLength={50}
              value={national}
              onChange={(e) => setNational(e.target.value)}
            />
          </label>
          <label>
            نوع فعالیت
            <select
              required
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="">انتخاب کنید</option>
              <option value="producer">تولیدکننده</option>
              <option value="distributor">توزیع‌کننده</option>
              <option value="wholesaler">عمده‌فروش</option>
              <option value="retailer">خرده‌فروش</option>
              <option value="local_shop">فروشگاه محلی</option>
            </select>
          </label>
          <label className={t.wide}>
            منشأ اطلاعات و وضعیت بررسی
            <textarea
              required
              minLength={20}
              maxLength={2000}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
          </label>
          <button className={`${a.primary} mt-4 justify-self-start`}>ثبت در انتظار بررسی</button>
        </fieldset>
      </form>
      </details>
    </section>
  );
}
