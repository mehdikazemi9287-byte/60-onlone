"use client";

// Staff queue for «همکاری با ما» (/admin/careers). Backend: GET /admin/careers/applications (filters kind/status/category,
// 30 per page) and POST /admin/careers/applications/<id>/status — super-admin or the 'support' staff role, audit-logged.

import { useCallback, useEffect, useState } from "react";
import { Handshake, Save } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { adminCareers, CAREERS_STATUS_FA, JOB_CATEGORIES, PARTNER_CATEGORIES, type CareersApplication, type CareersList,
  type CareersStatus } from "@/lib/careers";
import { errText } from "@/lib/commerce";
import { faDate, toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, OpsSection, T } from "@/components/stitch/ops/OpsUi";

const field = "mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm font-normal";
const TONE: Record<CareersStatus, "navy" | "honey" | "mint" | "danger"> = {
  new: "honey", reviewing: "navy", contacted: "navy", rejected: "danger", accepted: "mint",
};

function Row({ a, onSaved }: { a: CareersApplication; onSaved: (a: CareersApplication) => void }) {
  const { token } = useAuth();
  const [status, setStatus] = useState<CareersStatus>(a.status);
  const [note, setNote] = useState(a.admin_note ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const dirty = status !== a.status || note !== (a.admin_note ?? "");
  async function save() {
    if (!token) return;
    setBusy(true); setErr(null);
    try { onSaved((await adminCareers.setStatus(token, a.id, status, note)).application); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  return (
    <tr className={T.tr}>
      <td className={T.td}>
        <b className="block text-neutral-900">{a.full_name}</b>
        <span className="block text-xs text-neutral-500" dir="ltr">{a.mobile}</span>
        {a.email && <span className="block text-xs text-neutral-500" dir="ltr">{a.email}</span>}
      </td>
      <td className={T.td}>
        <span className="block font-bold text-neutral-800">{a.category_fa}</span>
        <span className="text-xs text-neutral-500">{a.kind_fa}{a.company_name ? ` — ${a.company_name}` : ""}</span>
      </td>
      <td className={T.td}>{[a.province, a.city].filter(Boolean).join("، ") || "—"}</td>
      <td className={`${T.td} max-w-[280px]`}>
        {a.message ? <p className="line-clamp-3 whitespace-pre-line text-xs leading-6 text-neutral-700" title={a.message}>{a.message}</p> : "—"}
        {a.link_url && <a href={a.link_url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 block truncate text-xs font-bold text-neutral-800 underline" dir="ltr">{a.link_url}</a>}
      </td>
      <td className={`${T.td} whitespace-nowrap text-xs text-neutral-500`}>{faDate(a.created_at)}</td>
      <td className={`${T.td} min-w-[220px]`}>
        <Chip tone={TONE[a.status]}>{a.status_fa}</Chip>
        <select aria-label="وضعیت" value={status} onChange={(e) => setStatus(e.target.value as CareersStatus)} className={field}>
          {Object.entries(CAREERS_STATUS_FA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <textarea aria-label="یادداشت" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={field} placeholder="یادداشت داخلی" />
        <div className="mt-2"><OpsButton primary onClick={save} disabled={!dirty || busy}><Save className="h-4 w-4" aria-hidden />{busy ? "…" : "ذخیره"}</OpsButton></div>
        {err && <p role="alert" className="mt-1 text-xs text-red-700">{err}</p>}
      </td>
    </tr>
  );
}

export function AdminCareers() {
  const { token, loading } = useAuth();
  const [q, setQ] = useState({ kind: "", status: "", category: "", page: 1 });
  const [data, setData] = useState<CareersList | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    setError(null);
    adminCareers.list(token, q).then(setData).catch((e) => setError(errText(e)));
  }, [token, q]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <p className="p-6 text-sm">در حال بررسی حساب…</p>;
  if (!token) return <Alert>برای دیدن درخواست‌ها وارد شوید.</Alert>;

  const cats = q.kind === "job" ? JOB_CATEGORIES : q.kind === "partner" ? PARTNER_CATEGORIES
    : [...JOB_CATEGORIES.filter(([c]) => c !== "other"), ...PARTNER_CATEGORIES];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const setFilter = (k: "kind" | "status" | "category") => (e: React.ChangeEvent<HTMLSelectElement>) =>
    setQ({ ...q, [k]: e.target.value, ...(k === "kind" ? { category: "" } : {}), page: 1 });
  const replace = (a: CareersApplication) => setData((d) => d && { ...d, items: d.items.map((x) => (x.id === a.id ? a : x)) });

  return (
    <div dir="rtl" className="space-y-4">
      <OpsHero icon={Handshake} eyebrow="همکاری با ما" title="درخواست‌های استخدام و همکاری تجاری"
        desc="درخواست‌های ثبت‌شده در صفحهٔ /careers. وضعیت و یادداشت هر درخواست را به‌روز کنید؛ هیچ پیامی خودکار برای متقاضی فرستاده نمی‌شود." />
      {error && <Alert>{error}</Alert>}
      <OpsSection title="فهرست درخواست‌ها"
        desc={data ? `${toPersianNum(data.total)} درخواست — ${Object.entries(data.counts).map(([k, n]) => `${CAREERS_STATUS_FA[k as CareersStatus]}: ${toPersianNum(n)}`).join("، ")}` : "در حال بارگذاری…"}>
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-bold text-neutral-700">نوع
            <select value={q.kind} onChange={setFilter("kind")} className={field}>
              <option value="">همه</option><option value="job">فرصت شغلی</option><option value="partner">همکاری تجاری</option>
            </select></label>
          <label className="text-xs font-bold text-neutral-700">زمینه
            <select value={q.category} onChange={setFilter("category")} className={field}>
              <option value="">همه</option>{cats.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
            </select></label>
          <label className="text-xs font-bold text-neutral-700">وضعیت
            <select value={q.status} onChange={setFilter("status")} className={field}>
              <option value="">همه</option>{Object.entries(CAREERS_STATUS_FA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></label>
        </div>
        {data && data.items.length === 0 ? <EmptyState>درخواستی با این فیلترها نیست.</EmptyState> : (
          <div className={T.wrap}>
            <table className={`${T.table} min-w-[960px]`}>
              <thead className={T.thead}><tr>{["متقاضی", "زمینه", "شهر", "پیام / پیوند", "تاریخ", "وضعیت و یادداشت"].map((h) => <th key={h} className={T.th}>{h}</th>)}</tr></thead>
              <tbody>{data?.items.map((a) => <Row key={`${a.id}-${a.updated_at}`} a={a} onSaved={replace} />)}</tbody>
            </table>
          </div>
        )}
        {data && pages > 1 && (
          <div className="mt-4 flex items-center justify-center gap-3 text-sm">
            <OpsButton onClick={() => setQ({ ...q, page: q.page - 1 })} disabled={q.page <= 1}>قبلی</OpsButton>
            <span className="text-neutral-600">صفحهٔ {toPersianNum(q.page)} از {toPersianNum(pages)}</span>
            <OpsButton onClick={() => setQ({ ...q, page: q.page + 1 })} disabled={q.page >= pages}>بعدی</OpsButton>
          </div>
        )}
      </OpsSection>
    </div>
  );
}
