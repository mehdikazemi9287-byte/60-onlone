"use client";
// Stitch 68 — general ledger / treasury block of /admin/reports, bound ONLY to the read-only API
// GET /api/v1/admin/ledger/{summary,accounts,trial-balance,trial-balance.csv,journal,supplier-payables}
// (super-admin + «مالی» staff role). Every amount is an integer minor-unit STRING (ریال); balances are folded
// from append-only entries on the server, never stored. Nothing here writes: no manual/adjusting voucher.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Download, Landmark, ListTree, Receipt, RefreshCw, RotateCcw, Scale, Search, Truck, TriangleAlert, Undo2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ApiError, apiRequest } from "@/lib/api";
import { toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, Kpi, OpsButton, OpsSection, Soon, T, groupMinor } from "./OpsUi";

type Bal = { currency: string; entry_count: number; debit_minor: string; credit_minor: string; balance_minor: string };
type Account = { code: string; name_fa: string; type: string; normal_side: "debit" | "credit"; balances: Bal[] };
type KeyBal = { code: string; name_fa: string | null; exists: boolean; balances: Bal[] };
type Totals = { currency: string; debit_minor: string; credit_minor: string; balanced: boolean };
type Payables = { unbatched_minor: string; in_batch_minor: string; settled_minor: string; total_gross_minor: string };
type Summary = { vat_payable: KeyBal; customer_refundable: KeyBal; trial_balance_totals: Totals[]; balanced: boolean;
  transaction_count: number; supplier_payables: Payables };
type TbRow = { code: string; name_fa: string; type: string; currency: string; debit_minor: string; credit_minor: string; closing_balance_minor: string };
type Tb = { from: string | null; to: string | null; rows: TbRow[]; totals: Totals[]; balanced: boolean; transaction_count: number };
type JEntry = { account_code: string; account_name: string; direction: "debit" | "credit"; amount_minor: string; currency: string };
type Tx = { id: number; reference: string; description: string; created_at: string; currency: string | null;
  debit_minor: string; credit_minor: string; balanced: boolean; entries: JEntry[] };
type Journal = { items: Tx[]; total: number; page: number; page_size: number };
type SupplierRow = Payables & { supplier_id: number; display_name: string; entry_count: number };

const TYPE_FA: Record<string, string> = { asset: "دارایی", liability: "بدهی", equity: "حقوق مالکانه", revenue: "درآمد", expense: "هزینه" };
const cur = (c: string | null | undefined) => (!c || c === "IRR" ? "ریال" : c);
const money = (v: string | null | undefined, c?: string | null) => {
  const g = groupMinor(v);
  return g === null ? "—" : <>{g} <span className="text-[11px] font-normal text-neutral-500">{cur(c)}</span></>;
};
const irrBal = (k?: KeyBal) => k?.balances.find((b) => b.currency === "IRR") ?? null;
const faDateTime = (s: string) => {
  const d = new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString("fa-IR-u-ca-persian", { dateStyle: "short", timeStyle: "short" });
};
const BASE = process.env.NEXT_PUBLIC_API_URL ?? "";

function qs(params: Record<string, string | number | undefined>) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") u.set(k, String(v));
  const s = u.toString();
  return s ? "?" + s : "";
}

export default function LedgerBooks() {
  const { token } = useAuth();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [tb, setTb] = useState<Tb | null>(null);
  const [journal, setJournal] = useState<Journal | null>(null);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Applied filters (from/to drive both trial balance and journal) and the form drafts.
  const [range, setRange] = useState({ from: "", to: "" });
  const [draft, setDraft] = useState({ from: "", to: "" });
  const [account, setAccount] = useState("");
  const [refDraft, setRefDraft] = useState(""), [reference, setReference] = useState("");
  const [page, setPage] = useState(1);

  const fail = (e: unknown) => {
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) setDenied(true);
    else setError((e as Error).message);
  };

  const loadStatic = useCallback(async () => {
    if (!token) return;
    try {
      const [s, a, p] = await Promise.all([
        apiRequest<Summary>("/admin/ledger/summary", { token }),
        apiRequest<{ items: Account[] }>("/admin/ledger/accounts", { token }),
        apiRequest<{ items: SupplierRow[] }>("/admin/ledger/supplier-payables", { token }),
      ]);
      setSummary(s); setAccounts(a.items); setSuppliers(p.items);
    } catch (e) { fail(e); }
  }, [token]);

  const loadRange = useCallback(async () => {
    if (!token) return;
    setBusy(true); setError("");
    try {
      const [t, j] = await Promise.all([
        apiRequest<Tb>("/admin/ledger/trial-balance" + qs(range), { token }),
        apiRequest<Journal>("/admin/ledger/journal" + qs({ ...range, account, reference, page }), { token }),
      ]);
      setTb(t); setJournal(j);
    } catch (e) { fail(e); } finally { setBusy(false); }
  }, [token, range, account, reference, page]);

  useEffect(() => { void loadStatic(); }, [loadStatic]);
  useEffect(() => { void loadRange(); }, [loadRange]);

  const pages = journal ? Math.max(1, Math.ceil(journal.total / journal.page_size)) : 1;
  const vat = irrBal(summary?.vat_payable), refund = irrBal(summary?.customer_refundable);
  const totalsIrr = summary?.trial_balance_totals.find((t) => t.currency === "IRR");
  const accountOptions = useMemo(() => accounts.map((a) => ({ code: a.code, label: `${toPersianNum(a.code)} · ${a.name_fa}` })), [accounts]);

  async function downloadCsv() {
    if (!token) return;
    try {
      const res = await fetch(`${BASE}/api/v1/admin/ledger/trial-balance.csv${qs(range)}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error("دریافت فایل تراز آزمایشی ناموفق بود.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = `60online-trial-balance-${range.from || "start"}_${range.to || "now"}.csv`;
      a.click(); URL.revokeObjectURL(a.href);
    } catch (e) { setError((e as Error).message); }
  }

  if (denied) {
    return <OpsSection id="ledger" icon={BookOpen} title="دفتر کل دوطرفه و تراز آزمایشی">
      <EmptyState>دفتر کل فقط برای مدیر ارشد و نقش «مالی» نمایش داده می‌شود.</EmptyState>
    </OpsSection>;
  }

  return (
    <div className="flex flex-col gap-5">
      {error && <Alert>{error}</Alert>}

      <section className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4" aria-label="شاخص‌های دفتر کل">
        <Kpi feature icon={Receipt} label="مالیات ارزش افزودهٔ پرداختنی (حساب ۲۰۱۰)" busy={!summary}
          value={summary ? groupMinor(vat?.balance_minor ?? "0") : null} unit="ریال"
          note={summary?.vat_payable.exists ? "ماندهٔ واقعی دفتر کل تا این لحظه" : "این حساب هنوز سندی نخورده است."} />
        <Kpi icon={Undo2} tone="danger" label="بازپرداختنی به مشتریان (حساب ۲۰۶۰)" busy={!summary}
          value={summary ? groupMinor(refund?.balance_minor ?? "0") : null} unit="ریال"
          note="وجه سفارش‌های لغوشده که باید به مشتری برگردد" href="/admin/orders" />
        <Kpi icon={Truck} tone="honey" label="بدهی تسویه‌نشدهٔ تأمین‌کنندگان" busy={!summary}
          value={summary ? groupMinor(String(BigInt(summary.supplier_payables.unbatched_minor) + BigInt(summary.supplier_payables.in_batch_minor))) : null} unit="ریال"
          note="ناخالص (پیش از کسر کارمزد): آمادهٔ دسته‌بندی + در دستهٔ باز" href="/admin/settlements" />
        <Kpi icon={Scale} tone={summary && !summary.balanced ? "danger" : "mint"} label="کنترل تراز دوطرفهٔ کل دفتر" busy={!summary}
          value={summary ? (summary.balanced ? "متوازن" : "نامتوازن") : null}
          note={summary ? `${toPersianNum(summary.transaction_count)} سند · بدهکار = بستانکار${totalsIrr ? "" : " (هنوز سندی ثبت نشده)"}` : undefined} />
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <OpsSection className="lg:col-span-2" id="supplier-payables" icon={Landmark} title="میز کار تسویهٔ دومرحله‌ای غرفه‌داران"
          desc="ناخالص سهم تأمین‌کننده از سفارش‌های تحویل‌شده (کارمزد هنگام ساخت دستهٔ تسویه کسر می‌شود)."
          action={<OpsButton href="/admin/settlements">کارتابل تسویه<ChevronLeft size={16} aria-hidden="true" /></OpsButton>}>
          {!suppliers.length ? <EmptyState>هنوز بدهی تأمین‌کننده‌ای ثبت نشده است.</EmptyState> :
            <div className={T.wrap}><table className={T.table}>
              <thead className={T.thead}><tr><th className={T.th}>تأمین‌کننده</th><th className={T.th}>آمادهٔ دسته‌بندی</th><th className={T.th}>در دستهٔ باز</th><th className={T.th}>تسویه‌شده</th></tr></thead>
              <tbody>{suppliers.map((s) => <tr key={s.supplier_id} className={T.tr}>
                <td className={T.td + " font-bold"}>{s.display_name}<span className="block text-[11px] font-normal text-neutral-500">{toPersianNum(s.entry_count)} ردیف</span></td>
                <td className={T.td + " tabular-nums"}>{money(s.unbatched_minor)}</td>
                <td className={T.td + " tabular-nums"}>{money(s.in_batch_minor)}</td>
                <td className={T.td + " tabular-nums"}>{money(s.settled_minor)}</td>
              </tr>)}</tbody></table></div>}
          <p className="mt-3 text-[11px] leading-6 text-neutral-500">تأیید دونفره و ثبت شمارهٔ پیگیری پرداخت فقط در <Link href="/admin/settlements" className="font-bold text-brand-navy underline">مالی و تسویه</Link> انجام می‌شود.</p>
        </OpsSection>
        <OpsSection id="bank-reconcile" icon={RefreshCw} title="موتور تطبیق خودکار بانکی" desc="تطبیق تراکنش‌های شاپرک/پایا با اسناد دفتر کل">
          <Soon icon={RefreshCw} title="به اتصال بانکی نیاز دارد" text="صورت‌حساب بانک به سامانه وصل نیست؛ پرداخت تسویه‌ها بیرون از سامانه انجام و در «مالی و تسویه» با شمارهٔ پیگیری ثبت می‌شود. تا اتصال، هیچ نرخ تطبیقی نمایش داده نمی‌شود." />
        </OpsSection>
      </div>
      <OpsSection id="journal" icon={BookOpen} title="دفتر روزنامه — اسناد مکانیزهٔ پلتفرم"
        desc="هر سند با همهٔ آرتیکل‌های بدهکار و بستانکار. اسناد فقط‌افزودنی‌اند و پس از ثبت ویرایش یا حذف نمی‌شوند. بازهٔ تاریخ همان بازهٔ تراز است.">
        <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setPage(1); setReference(refDraft.trim()); }}>
          <label className="flex min-w-[220px] flex-col gap-1 text-xs font-bold text-neutral-600">حساب
            <select value={account} onChange={(e) => { setPage(1); setAccount(e.target.value); }} className="h-11 rounded-xl border border-line-strong bg-white px-3 text-sm text-neutral-900">
              <option value="">همهٔ حساب‌ها</option>
              {accountOptions.map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}
            </select></label>
          <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs font-bold text-neutral-600">شمارهٔ مرجع سند
            <input value={refDraft} onChange={(e) => setRefDraft(e.target.value)} maxLength={120} placeholder="بخشی از مرجع، مثلاً شمارهٔ سفارش" className="h-11 rounded-xl border border-line-strong bg-white px-3 text-sm text-neutral-900" dir="ltr" /></label>
          <OpsButton primary type="submit" disabled={busy}><Search size={16} aria-hidden="true" />جستجو</OpsButton>
        </form>
        {!journal ? <EmptyState>در حال دریافت اسناد…</EmptyState> : journal.items.length === 0 ? <EmptyState>سندی با این فیلترها پیدا نشد.</EmptyState> : <>
          <div className={T.wrap}><table className={T.table + " min-w-[860px]"}>
            <thead className={T.thead}><tr><th className={T.th}>مرجع سند</th><th className={T.th}>زمان ثبت</th><th className={T.th}>شرح</th><th className={T.th}>حساب‌های بدهکار</th><th className={T.th}>حساب‌های بستانکار</th><th className={T.th}>مبلغ سند</th><th className={T.th}>وضعیت</th></tr></thead>
            <tbody>{journal.items.map((t) => <tr key={t.id} className={T.tr + " align-top"}>
              <td className={T.td + " font-bold text-brand-navy"} dir="ltr">{t.reference}</td>
              <td className={T.td + " whitespace-nowrap text-xs text-neutral-600"}>{faDateTime(t.created_at)}</td>
              <td className={T.td + " max-w-[220px] text-xs leading-6"}>{t.description || "—"}</td>
              {(["debit", "credit"] as const).map((side) => <td key={side} className={T.td}>
                <ul className="space-y-1">{t.entries.filter((e) => e.direction === side).map((e, i) => <li key={i} className="text-xs leading-5">
                  <span className="font-bold text-neutral-800">{e.account_name}</span>
                  <span className="block text-[11px] text-neutral-500">کد {toPersianNum(e.account_code)} · <span className="tabular-nums">{money(e.amount_minor, e.currency)}</span></span>
                </li>)}</ul></td>)}
              <td className={T.td + " font-black tabular-nums text-neutral-900"}>{money(t.debit_minor, t.currency)}</td>
              <td className={T.td}>{t.balanced ? <Chip tone="mint">قطعی · متوازن</Chip> : <Chip tone="danger">نامتوازن</Chip>}</td>
            </tr>)}</tbody></table></div>
          <nav className="mt-3 flex items-center justify-between gap-2 text-xs text-neutral-600" aria-label="صفحه‌بندی اسناد">
            <span>{toPersianNum(journal.total)} سند · صفحهٔ {toPersianNum(journal.page)} از {toPersianNum(pages)}</span>
            <span className="flex gap-2">
              <OpsButton disabled={busy || page <= 1} onClick={() => setPage(page - 1)}><ChevronRight size={16} aria-hidden="true" />قبلی</OpsButton>
              <OpsButton disabled={busy || page >= pages} onClick={() => setPage(page + 1)}>بعدی<ChevronLeft size={16} aria-hidden="true" /></OpsButton>
            </span>
          </nav>
        </>}
      </OpsSection>
      <OpsSection id="trial-balance" icon={Scale} title="تراز آزمایشی"
        desc="گردش بدهکار و بستانکار هر حساب در بازهٔ انتخابی و ماندهٔ پایان بازه. مبالغ به ریال و دقیق (بدون گرد کردن). بازه بر اساس زمان ثبت سند است، پس هیچ سندی دو نیم نمی‌شود."
        action={<OpsButton onClick={downloadCsv} disabled={!token}><Download size={16} aria-hidden="true" />خروجی CSV تراز</OpsButton>}>
        <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setPage(1); setRange({ ...draft }); }}>
          <label className="flex flex-col gap-1 text-xs font-bold text-neutral-600">از تاریخ (میلادی)
            <input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} className="h-11 rounded-xl border border-line-strong bg-white px-3 text-sm text-neutral-900" /></label>
          <label className="flex flex-col gap-1 text-xs font-bold text-neutral-600">تا تاریخ (میلادی)
            <input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} className="h-11 rounded-xl border border-line-strong bg-white px-3 text-sm text-neutral-900" /></label>
          <OpsButton primary type="submit" disabled={busy}>اعمال بازه</OpsButton>
          {(range.from || range.to) && <OpsButton onClick={() => { setDraft({ from: "", to: "" }); setPage(1); setRange({ from: "", to: "" }); }}><RotateCcw size={16} aria-hidden="true" />همهٔ دوره‌ها</OpsButton>}
        </form>
        {!tb ? <EmptyState>در حال دریافت تراز…</EmptyState> : tb.rows.length === 0 ? <EmptyState>در این بازه هیچ سند حسابداری ثبت نشده است.</EmptyState> : <>
          <div className={T.wrap}><table className={T.table}>
            <thead className={T.thead}><tr><th className={T.th}>کد</th><th className={T.th}>سرفصل حساب</th><th className={T.th}>ماهیت</th><th className={T.th}>گردش بدهکار</th><th className={T.th}>گردش بستانکار</th><th className={T.th}>ماندهٔ پایان بازه</th></tr></thead>
            <tbody>
              {tb.rows.map((r) => <tr key={r.code + r.currency} className={T.tr}>
                <td className={T.td + " font-bold tabular-nums text-brand-navy"}>{toPersianNum(r.code)}</td>
                <td className={T.td}>{r.name_fa}</td>
                <td className={T.td}><Chip>{TYPE_FA[r.type] ?? r.type}</Chip></td>
                <td className={T.td + " tabular-nums"}>{money(r.debit_minor, r.currency)}</td>
                <td className={T.td + " tabular-nums"}>{money(r.credit_minor, r.currency)}</td>
                <td className={T.td + " font-black tabular-nums text-neutral-900"}>{money(r.closing_balance_minor, r.currency)}</td>
              </tr>)}
              {tb.totals.map((t) => <tr key={"t" + t.currency} className="border-t-2 border-line-strong bg-neutral-50 font-black">
                <td className={T.td} colSpan={3}>جمع ({cur(t.currency)})</td>
                <td className={T.td + " tabular-nums"}>{money(t.debit_minor, t.currency)}</td>
                <td className={T.td + " tabular-nums"}>{money(t.credit_minor, t.currency)}</td>
                <td className={T.td}>{t.balanced ? <Chip tone="mint">متوازن</Chip> : <Chip tone="danger">نامتوازن</Chip>}</td>
              </tr>)}
            </tbody></table></div>
          <div role="status" className={"mt-3 flex items-start gap-2 rounded-xl p-3 text-sm leading-7 " + (tb.balanced ? "bg-mm-mint text-success-700" : "bg-danger-50 text-danger-700")}>
            {tb.balanced ? <CheckCircle2 className="mt-1 h-4 w-4 shrink-0" aria-hidden /> : <TriangleAlert className="mt-1 h-4 w-4 shrink-0" aria-hidden />}
            <span>کنترل تراز دوطرفه: {tb.balanced ? "جمع گردش بدهکار با جمع گردش بستانکار برابر است (بدون مغایرت)" : "جمع بدهکار و بستانکار برابر نیست؛ موضوع را به تیم فنی گزارش کنید"} · {toPersianNum(tb.transaction_count)} سند در این بازه</span>
          </div>
        </>}
      </OpsSection>
      <OpsSection id="accounts" icon={ListTree} title="سرفصل حساب‌ها و ماندهٔ کل"
          desc="مانده از جمع آرتیکل‌ها محاسبه می‌شود (هیچ ماندهٔ ذخیره‌شده‌ای وجود ندارد)؛ دارایی و هزینه بدهکار-مثبت، بقیه بستانکار-مثبت.">
          {!accounts.length ? <EmptyState>هنوز هیچ حسابی در دفتر کل ساخته نشده است.</EmptyState> :
            <div className={T.wrap}><table className={T.table}>
              <thead className={T.thead}><tr><th className={T.th}>کد</th><th className={T.th}>حساب</th><th className={T.th}>ماهیت</th><th className={T.th}>تعداد آرتیکل</th><th className={T.th}>مانده</th></tr></thead>
              <tbody>{accounts.flatMap((a) => a.balances.map((b) => <tr key={a.code + b.currency} className={T.tr}>
                <td className={T.td + " font-bold tabular-nums text-brand-navy"}>{toPersianNum(a.code)}</td>
                <td className={T.td}>{a.name_fa}</td>
                <td className={T.td}><Chip>{TYPE_FA[a.type] ?? a.type}</Chip></td>
                <td className={T.td + " tabular-nums"}>{toPersianNum(b.entry_count)}</td>
                <td className={T.td + " font-black tabular-nums text-neutral-900"}>{money(b.balance_minor, b.currency)}</td>
              </tr>))}</tbody></table></div>}
        </OpsSection>


    </div>
  );
}
