"use client";

// «کدهای تخفیف» (/admin/discount-codes). Backend (migration 0097): GET/POST /admin/discount-codes and
// POST /admin/discount-codes/<id>/disable — super-admin only, audit-logged. Codes are never deleted, only disabled.
// Customers can use codes only while the server flag DISCOUNT_CODES_ENABLED is on (shown below as `enabled`).

import { useCallback, useEffect, useState } from "react";
import { TicketPercent, Plus } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest } from "@/lib/api";
import { errText } from "@/lib/commerce";
import { faDate, formatPrice, toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, OpsSection, T } from "@/components/stitch/ops/OpsUi";

interface DiscountCode {
  id: number; code: string; kind: "percent" | "fixed"; percent_bps: number | null; amount_minor: number | null;
  max_discount_minor: number | null; min_subtotal_minor: number; starts_at: string | null; ends_at: string | null;
  max_total_uses: number | null; max_uses_per_user: number; status: "active" | "disabled"; description: string | null;
  uses: number; discount_total_minor: number; created_at: string;
}
interface CodeList { items: DiscountCode[]; total: number; page: number; page_size: number; enabled: boolean }

const field = "mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm font-normal";
const FA_DIGITS = /[۰-۹]/g;
const latin = (v: string) => v.replace(FA_DIGITS, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
const intOrNull = (v: string) => { const t = latin(v).replace(/[,\s]/g, ""); return t === "" ? null : Number(t); };
// Dates are entered as Tehran calendar days (Gregorian input); stored by the server as UTC instants.
const tehran = (d: string) => (d ? `${d}T00:00:00+03:30` : null);

export function AdminDiscountCodes() {
  const { token } = useAuth();
  const [data, setData] = useState<CodeList | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ code: "", kind: "percent", percent: "", amount: "", cap: "", min: "", starts: "", ends: "",
    total: "", perUser: "1", description: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const load = useCallback(async () => {
    if (!token) return;
    try { setData(await apiRequest<CodeList>("/admin/discount-codes", { token })); setErr(null); }
    catch (e) { setErr(errText(e)); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    const pct = intOrNull(f.percent);
    const body = {
      code: f.code.trim(), kind: f.kind,
      percent_bps: f.kind === "percent" && pct !== null ? Math.round(pct * 100) : undefined,
      amount_minor: f.kind === "fixed" ? intOrNull(f.amount) : undefined,
      max_discount_minor: intOrNull(f.cap), min_subtotal_minor: intOrNull(f.min) ?? 0,
      starts_at: tehran(f.starts), ends_at: tehran(f.ends),
      max_total_uses: intOrNull(f.total), max_uses_per_user: intOrNull(f.perUser) ?? 1,
      description: f.description.trim() || null,
    };
    setBusy(true); setErr(null); setOk(null);
    try {
      await apiRequest("/admin/discount-codes", { token, method: "POST", body: JSON.stringify(body) });
      setOk(`کد ${body.code.toUpperCase()} ساخته شد.`);
      setF({ ...f, code: "", description: "" });
      await load();
    } catch (e2) { setErr(errText(e2)); } finally { setBusy(false); }
  }

  async function disable(c: DiscountCode) {
    if (!token || !window.confirm(`کد ${c.code} غیرفعال شود؟ (کد حذف نمی‌شود)`)) return;
    setBusy(true); setErr(null); setOk(null);
    try { await apiRequest(`/admin/discount-codes/${c.id}/disable`, { token, method: "POST" }); setOk(`کد ${c.code} غیرفعال شد.`); await load(); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <OpsHero icon={TicketPercent} eyebrow="فروش شخصی" title="کدهای تخفیف"
        desc={<>تخفیف فقط روی جمع کالاهای سبد شخصی و پیش از مالیات اعمال می‌شود؛ هرگز روی قیمت سازمانی یا هزینهٔ ارسال. کدها حذف نمی‌شوند، فقط غیرفعال.</>}>
        {data && !data.enabled && (
          <div className="mt-3"><Alert>این قابلیت در سرور خاموش است (DISCOUNT_CODES_ENABLED)؛ کدها را می‌توانید از قبل بسازید ولی مشتری هنوز نمی‌تواند استفاده کند.</Alert></div>
        )}
      </OpsHero>
      {err && <Alert>{err}</Alert>}
      {ok && <Alert ok>{ok}</Alert>}

      <OpsSection icon={Plus} title="ساخت کد جدید" desc="مبالغ به ریال. برای کد درصدی، سقف تخفیف و برای همهٔ کدها تاریخ پایان لازم است.">
        <form onSubmit={create} className="grid gap-3 md:grid-cols-3">
          <label className="text-xs font-bold text-neutral-700">کد (لاتین/عدد، ۳ تا ۳۲ نویسه)
            <input required dir="ltr" className={field} value={f.code} onChange={set("code")} maxLength={32} /></label>
          <label className="text-xs font-bold text-neutral-700">نوع
            <select className={field} value={f.kind} onChange={set("kind")}>
              <option value="percent">درصدی</option><option value="fixed">مبلغ ثابت</option></select></label>
          {f.kind === "percent" ? (
            <label className="text-xs font-bold text-neutral-700">درصد (مثلاً ۱۰)
              <input required inputMode="decimal" className={field} value={f.percent} onChange={set("percent")} /></label>
          ) : (
            <label className="text-xs font-bold text-neutral-700">مبلغ تخفیف (ریال)
              <input required inputMode="numeric" className={field} value={f.amount} onChange={set("amount")} /></label>
          )}
          <label className="text-xs font-bold text-neutral-700">سقف تخفیف (ریال)
            <input inputMode="numeric" required={f.kind === "percent"} className={field} value={f.cap} onChange={set("cap")} /></label>
          <label className="text-xs font-bold text-neutral-700">حداقل خرید (ریال)
            <input inputMode="numeric" className={field} value={f.min} onChange={set("min")} /></label>
          <label className="text-xs font-bold text-neutral-700">تاریخ شروع (اختیاری)
            <input type="date" className={field} value={f.starts} onChange={set("starts")} /></label>
          <label className="text-xs font-bold text-neutral-700">تاریخ پایان
            <input type="date" required className={field} value={f.ends} onChange={set("ends")} /></label>
          <label className="text-xs font-bold text-neutral-700">سقف استفادهٔ کل (خالی = بدون سقف)
            <input inputMode="numeric" className={field} value={f.total} onChange={set("total")} /></label>
          <label className="text-xs font-bold text-neutral-700">سقف استفادهٔ هر کاربر
            <input inputMode="numeric" required className={field} value={f.perUser} onChange={set("perUser")} /></label>
          <label className="text-xs font-bold text-neutral-700 md:col-span-2">توضیح داخلی
            <input className={field} value={f.description} onChange={set("description")} maxLength={300} /></label>
          <div className="flex items-end"><OpsButton type="submit" primary disabled={busy}>ساخت کد</OpsButton></div>
        </form>
      </OpsSection>

      <OpsSection icon={TicketPercent} title="فهرست کدها" desc={data ? `${toPersianNum(data.total)} کد` : undefined}>
        {!data ? (err ? null : <EmptyState>در حال بارگذاری…</EmptyState>) : data.items.length === 0 ? (
          <EmptyState>هنوز کدی ساخته نشده است.</EmptyState>
        ) : (
          <div className={T.wrap}><table className={T.table}>
            <thead className={T.thead}><tr>
              <th className={T.th}>کد</th><th className={T.th}>تخفیف</th><th className={T.th}>شرط‌ها</th>
              <th className={T.th}>بازه</th><th className={T.th}>استفاده</th><th className={T.th}>وضعیت</th><th className={T.th}></th>
            </tr></thead>
            <tbody>{data.items.map((c) => (
              <tr key={c.id} className={T.tr}>
                <td className={T.td}><b dir="ltr">{c.code}</b>{c.description && <span className="block text-xs text-neutral-500">{c.description}</span>}</td>
                <td className={T.td}>{c.kind === "percent" ? `٪${toPersianNum(((c.percent_bps ?? 0) / 100).toString())}` : formatPrice(c.amount_minor ?? 0)}
                  {c.max_discount_minor !== null && <span className="block text-xs text-neutral-500">سقف {formatPrice(c.max_discount_minor)}</span>}</td>
                <td className={`${T.td} text-xs`}>حداقل خرید {formatPrice(c.min_subtotal_minor)}<br />هر کاربر {toPersianNum(c.max_uses_per_user)} بار</td>
                <td className={`${T.td} whitespace-nowrap text-xs`}>{c.starts_at ? faDate(c.starts_at) : "—"} تا {c.ends_at ? faDate(c.ends_at) : "—"}</td>
                <td className={`${T.td} text-xs`}>{toPersianNum(c.uses)}{c.max_total_uses !== null ? ` از ${toPersianNum(c.max_total_uses)}` : ""}
                  <span className="block text-neutral-500">جمع تخفیف {formatPrice(c.discount_total_minor)}</span></td>
                <td className={T.td}><Chip tone={c.status === "active" ? "mint" : "danger"}>{c.status === "active" ? "فعال" : "غیرفعال"}</Chip></td>
                <td className={T.td}>{c.status === "active" && <OpsButton onClick={() => disable(c)} disabled={busy}>غیرفعال کردن</OpsButton>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </OpsSection>
    </div>
  );
}
