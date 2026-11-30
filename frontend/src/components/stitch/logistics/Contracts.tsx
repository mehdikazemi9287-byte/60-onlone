"use client";
// Printable A4 commercial documents built only from real, owner-scoped backend data:
//  • Stitch 10 — periodic supply contract draft: GET /me/recurring/{id} + /me/recurring/{id}/quote (+ /orgs/{org}/credit-contract).
//  • Stitch 32 — pro-forma based contract draft: GET /me/proformas/{number} (owner only; buyer = the proforma's organization).
//  • Stitch 53 — price-inquiry reply sheet for Setad (سامانهٔ ستاد): same proforma. This is a 60Online document the buyer can
//    attach in Setad; it does NOT reproduce Setad's emblem or claim to be issued by Setad. The Setad «شمارهٔ نیاز» has no
//    backend field and is printed as a blank to fill in by hand.
// Stamp/signature images (Stitch 10 panel) stay in this browser tab's memory only: never uploaded or stored.
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ExternalLink, FileSignature, Lock, Stamp } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { errText, FREQ_FA, RECUR_FA, type CreditContract, type DraftQuote, type RecurringList } from "@/lib/commerce";
import { Alert, EmptyState, OpsSection } from "@/components/stitch/ops/OpsUi";
import { useOrganization } from "@/components/organization/Dashboard";
import { A4Page, Box, DocHead, Notice, Signatures, Toolbar, fa, faDateTime, toman } from "./A4";

export type Proforma = { number: string; organization: string | null; created_at: string; valid_until: string; expired: boolean; used: boolean;
  organization_details: { legal_name: string; national_id: string | null; economic_code: string | null; billing_address: string | null } | null;
  items: { product_id: number; title_fa: string; sku: string; quantity: number; unit_price_minor: number; line_total_minor: number }[];
  subtotal_minor: number; shipping_fee_minor: number; tax_minor: number; total_minor: number; shopping_mode?: string };

const cell = "border border-[#dcdfe1] px-2 py-2";
function Blank({ w = "9rem" }: { w?: string }) {
  return <span className="inline-block border-b border-dotted border-neutral-400 align-bottom" style={{ width: w }} aria-label="جای خالی برای تکمیل دستی">&nbsp;</span>;
}
function Kv({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <table className="mb-4 w-full border-collapse text-right text-[12px]"><tbody>
      {Array.from({ length: Math.ceil(rows.length / 2) }, (_, i) => rows.slice(i * 2, i * 2 + 2)).map((pair, i) => (
        <tr key={i}>{pair.map(([k, v]) => [<th key={k + "k"} scope="row" className={`${cell} w-[18%] bg-neutral-50 font-bold`}>{k}</th>, <td key={k + "v"} className={cell}>{v ?? "—"}</td>])}</tr>))}
    </tbody></table>
  );
}

function useStampPanel() {
  const [stamp, setStamp] = useState<string | null>(null), [sign, setSign] = useState<string | null>(null);
  const read = (f: File | undefined, set: (v: string | null) => void) => {
    if (!f || !/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 2_000_000) return;
    const r = new FileReader(); r.onload = () => set(typeof r.result === "string" ? r.result : null); r.readAsDataURL(f);
  };
  const panel = (
    <OpsSection icon={Stamp} title="مهر و امضای سازمان خریدار" desc="برای درج روی نسخهٔ چاپی">
      <div className="space-y-3 text-xs">
        <label className="grid gap-1 font-bold text-neutral-700">تصویر مهر (PNG/JPG، حداکثر ۲ مگابایت)
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => read(e.target.files?.[0], setStamp)} className="text-[11px]" /></label>
        <label className="grid gap-1 font-bold text-neutral-700">تصویر امضای مجاز
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => read(e.target.files?.[0], setSign)} className="text-[11px]" /></label>
        {(stamp || sign) && <button type="button" onClick={() => { setStamp(null); setSign(null); }} className="text-[11px] font-bold text-danger-700">برداشتن تصاویر</button>}
        <p className="flex items-start gap-2 rounded-xl bg-mm-mint p-2 leading-6 text-success-700"><Lock className="mt-1 h-3.5 w-3.5 shrink-0" aria-hidden />
          فایل‌های مهر و امضا فقط در همین صفحهٔ مرورگر نگه داشته می‌شوند و به سرور ارسال یا ذخیره نمی‌شوند.</p>
      </div>
    </OpsSection>
  );
  // eslint-disable-next-line @next/next/no-img-element
  const overlay = <>{stamp && <img src={stamp} alt="مهر سازمان خریدار" className="absolute bottom-6 left-3 h-20 w-auto opacity-90" />}{sign && <img src={sign} alt="امضای نمایندهٔ خریدار" className="absolute bottom-7 left-24 h-12 w-auto" />}</>;
  return { panel, overlay };
}

function Status({ err }: { err: string | null }) {
  return <main className="mx-auto max-w-xl p-8" dir="rtl">{err ? <Alert>{err}</Alert> : <EmptyState>در حال بارگذاری سند…</EmptyState>}</main>;
}

function useProforma(number: string) {
  const { token, loading } = useAuth();
  const [pf, setPf] = useState<Proforma | null>(null), [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (loading) return;
    if (!token) { setErr("برای دیدن این سند وارد شوید."); return; }
    apiRequest<Proforma>(`/me/proformas/${encodeURIComponent(number)}`, { token }).then(setPf).catch((e) => setErr(errText(e, "پیش‌فاکتور یافت نشد.")));
  }, [number, token, loading]);
  return { pf, err };
}

function ProformaItems({ pf, withCode }: { pf: Proforma; withCode?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="mb-4 w-full min-w-[560px] border-collapse text-right text-[12px]">
        <thead className="bg-[#EEF3F9] text-[11px] font-bold"><tr>{["ردیف", "شرح کالا", withCode ? "کد کالا (SKU)" : "شناسه", "تعداد", "بهای واحد (تومان)", "مبلغ ردیف (تومان)"].map((h) =>
          <th key={h} scope="col" className={cell}>{h}</th>)}</tr></thead>
        <tbody>{pf.items.map((it, i) => (
          <tr key={`${it.product_id}-${i}`}><td className={cell}>{fa(i + 1)}</td><td className={`${cell} font-bold`}>{it.title_fa}</td>
            <td className={cell} dir="ltr">{it.sku || "—"}</td><td className={cell}>{fa(it.quantity)}</td>
            <td className={cell}>{toman(it.unit_price_minor)}</td><td className={cell}>{toman(it.line_total_minor)}</td></tr>))}</tbody>
        <tfoot className="font-bold">
          <tr><td className={cell} colSpan={5}>جمع کالاها</td><td className={cell}>{toman(pf.subtotal_minor)}</td></tr>
          <tr><td className={cell} colSpan={5}>هزینهٔ ارسال</td><td className={cell}>{toman(pf.shipping_fee_minor)}</td></tr>
          <tr><td className={cell} colSpan={5}>مالیات بر ارزش افزوده (طبق محاسبهٔ سامانه)</td><td className={cell}>{toman(pf.tax_minor)}</td></tr>
          <tr className="bg-neutral-50 text-[13px]"><td className={cell} colSpan={5}>مبلغ قابل پرداخت</td><td className={cell}>{toman(pf.total_minor)} تومان</td></tr>
        </tfoot>
      </table>
    </div>
  );
}

const pfStatus = (pf: Proforma) => (pf.used ? "استفاده‌شده در سفارش" : pf.expired ? "منقضی‌شده" : "معتبر");

/** Stitch 32 — pro-forma contract draft (A4). */
export function ProformaContract({ number }: { number: string }) {
  const { pf, err } = useProforma(number);
  const { panel, overlay } = useStampPanel();
  if (!pf) return <Status err={err} />;
  const org = pf.organization_details;
  return (
    <A4Page aside={panel} toolbar={<Toolbar back={`/me/proformas/${encodeURIComponent(pf.number)}`} backLabel="پیش‌فاکتور" title={`پیش‌نویس قرارداد ${pf.number}`}>
      <Link href={`/me/proformas/${encodeURIComponent(pf.number)}/setad`} className="inline-flex min-h-10 items-center rounded-xl border border-line-strong bg-white px-3 text-sm font-bold text-brand-navy">برگهٔ استعلام ستاد</Link>
    </Toolbar>}>
      <DocHead kicker="شصت‌آنلاین | امور بازرگانی سازمانی" title="پیش‌نویس قرارداد تأمین اقلام سازمانی"
        meta={[["شمارهٔ پیش‌نویس", <span key="n" dir="ltr">CT-{pf.number}</span>], ["تاریخ صدور", faDateTime(pf.created_at)], ["پیوست", "جدول اقلام"]]} />
      <Notice tone="warn">توجه: این سند پیش‌نویس اداری است و تا امضای نمایندگان مجاز طرفین هیچ تعهد حقوقی ندارد. مبالغ از پیش‌فاکتور <span dir="ltr">{pf.number}</span> برداشته شده و تا {faDateTime(pf.valid_until)} معتبر است.</Notice>
      {!org && <Notice>این پیش‌فاکتور در حالت خرید سازمانی صادر نشده است؛ مشخصات خریدار حقوقی باید دستی تکمیل شود.</Notice>}
      <Kv rows={[["طرف خریدار", org?.legal_name ?? <Blank />], ["شناسهٔ ملی", org?.national_id ? fa(org.national_id) : <Blank />],
        ["کد اقتصادی", org?.economic_code ? fa(org.economic_code) : <Blank />], ["نشانی", org?.billing_address ?? <Blank w="12rem" />],
        ["وضعیت پیش‌فاکتور", pfStatus(pf)], ["شرایط پرداخت", <Blank key="p" w="12rem" />]]} />
      <ProformaItems pf={pf} withCode />
      <Signatures boxes={[
        { title: "نمایندهٔ مجاز سازمان خریدار (طرف اول)", lines: [org?.legal_name ?? ""], extra: overlay },
        { title: "شصت‌آنلاین (تأمین‌کننده، طرف دوم)", lines: ["مهر رسمی و امضای مدیر تأمین"] },
      ]} />
    </A4Page>
  );
}

/** Stitch 53 — price-inquiry reply / pro-forma sheet to attach in Setad (A4). */
export function SetadInquiry({ number }: { number: string }) {
  const { pf, err } = useProforma(number);
  if (!pf) return <Status err={err} />;
  const org = pf.organization_details;
  return (
    <A4Page toolbar={<Toolbar back={`/me/proformas/${encodeURIComponent(pf.number)}`} backLabel="پیش‌فاکتور" title={`استعلام بها ${pf.number}`}>
      <a href="https://setadiran.ir" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line-strong bg-white px-3 text-sm font-bold text-brand-navy">ورود به سامانهٔ ستاد<ExternalLink className="h-4 w-4" aria-hidden /></a>
      <Link href={`/me/proformas/${encodeURIComponent(pf.number)}/contract`} className="inline-flex min-h-10 items-center rounded-xl border border-line-strong bg-white px-3 text-sm font-bold text-brand-navy"><FileSignature className="ml-1 h-4 w-4" aria-hidden />پیش‌نویس قرارداد</Link>
    </Toolbar>}>
      <DocHead kicker="شصت‌آنلاین | پاسخ به استعلام بهای دستگاه خریدار" title="پیش‌فاکتور و برگهٔ پاسخ استعلام بها"
        sub="برای پیوست در سامانهٔ تدارکات الکترونیکی دولت (ستاد)"
        meta={[["شمارهٔ پیش‌فاکتور", <span key="n" dir="ltr">{pf.number}</span>], ["تاریخ صدور", faDateTime(pf.created_at)],
          ["مهلت اعتبار", faDateTime(pf.valid_until)], ["شمارهٔ نیاز ستاد", <Blank key="s" w="7rem" />]]} />
      <Notice>این برگه را شصت‌آنلاین از پیش‌فاکتور ثبت‌شده صادر کرده است و سند صادرهٔ سامانهٔ ستاد نیست. شمارهٔ نیاز را خریدار پس از ثبت در ستاد درج می‌کند. بهای اقلام تا پایان مهلت اعتبار ثابت است.</Notice>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Box title="مشخصات خریدار / دستگاه اجرایی">
          <p>نام: <b>{org?.legal_name ?? <Blank />}</b></p><p>شناسهٔ ملی: {org?.national_id ? fa(org.national_id) : <Blank />}</p>
          <p>کد اقتصادی: {org?.economic_code ? fa(org.economic_code) : <Blank />}</p><p>نشانی: {org?.billing_address ?? <Blank w="12rem" />}</p>
          <p>کارشناس ذی‌حسابی: <Blank /></p></Box>
        <Box title="مشخصات فروشنده"><p className="font-bold text-[#0a2735]">شصت‌آنلاین</p><p>شمارهٔ ثبت / کد اقتصادی: <Blank /></p><p>نشانی و تلفن: <Blank w="12rem" /></p></Box>
      </div>
      <ProformaItems pf={pf} withCode />
      <Box title="شرایط پرداخت و تعهدات تحویل"><p>روش تسویه: <Blank w="12rem" /></p><p>زمان و محل تحویل: <Blank w="12rem" /></p>
        <p>وضعیت پیش‌فاکتور در سامانهٔ شصت‌آنلاین: <b>{pfStatus(pf)}</b></p></Box>
      <Signatures boxes={[{ title: "مهر و امضای فروشنده (شصت‌آنلاین)" }, { title: "تأیید کارشناس خرید دستگاه" }]} />
    </A4Page>
  );
}

/** Stitch 10 — periodic supply contract draft with local stamp/signature panel (A4). */
export function RecurringContract({ id }: { id: string }) {
  const { token, loading } = useAuth();
  const o = useOrganization();
  const [list, setList] = useState<RecurringList | null>(null), [quote, setQuote] = useState<DraftQuote | null>(null);
  const [contract, setContract] = useState<CreditContract | null>(null), [err, setErr] = useState<string | null>(null);
  const { panel, overlay } = useStampPanel();
  useEffect(() => {
    if (loading) return;
    if (!token || !/^\d+$/.test(id)) { setErr(token ? "فهرست یافت نشد." : "برای دیدن این سند وارد شوید."); return; }
    apiRequest<{ list: RecurringList }>(`/me/recurring/${id}`, { token }).then((r) => {
      setList(r.list);
      if (r.list.organization_id) apiRequest<{ contract: CreditContract | null }>(`/orgs/${r.list.organization_id}/credit-contract`, { token })
        .then((c) => setContract(c.contract)).catch(() => setContract(null));
    }).catch((e) => setErr(errText(e, "فهرست یافت نشد.")));
    apiRequest<{ quote: DraftQuote }>(`/me/recurring/${id}/quote`, { token }).then((r) => setQuote(r.quote?.lines?.length ? r.quote : null)).catch(() => setQuote(null));
  }, [id, token, loading]);
  if (!list) return <Status err={err} />;
  const orgName = o.orgs.find((x) => x.id === list.organization_id)?.display_name ?? null;
  const lineOf = (pid: number) => quote?.lines.find((x) => x.product_id === pid);
  return (
    <A4Page aside={panel} toolbar={<Toolbar back="/organization/supply-contracts" backLabel="قراردادهای تأمین دوره‌ای" title={`RC-${list.id}`} />}>
      <DocHead kicker="شصت‌آنلاین | امور حقوقی و بازرگانی سازمانی" title="پیش‌نویس قرارداد تأمین و شارژ دوره‌ای اقلام سازمانی"
        meta={[["شمارهٔ پیش‌نویس", <span key="n" dir="ltr">RC-{list.id}</span>], ["تاریخ تهیه", faDateTime(new Date().toISOString())], ["پیوست", "جدول اقلام"]]} />
      <Notice tone="warn">توجه: این سند صرفاً پیش‌نویس اداری است و تا امضای نمایندگان مجاز طرفین تعهد حقوقی ندارد. مبالغ پیش‌برآورد با قیمت روز است و در هر نوبت دوباره محاسبه می‌شود.</Notice>
      <Kv rows={[["طرف خریدار", orgName ?? <Blank />], ["عنوان فهرست تأمین", list.title], ["دوره و تناوب تحویل", FREQ_FA[list.frequency] ?? list.frequency],
        ["نوبت تأمین بعدی", faDateTime(list.next_run_on)], ["وضعیت فهرست", RECUR_FA[list.status] ?? list.status],
        ["شرایط پرداخت", contract ? `قرارداد اعتباری ${contract.contract_number || contract.reference} | مهلت پرداخت ${fa(contract.due_days)} روز` : "قرارداد اعتباری ثبت نشده"]]} />
      <div className="overflow-x-auto">
        <table className="mb-4 w-full min-w-[520px] border-collapse text-right text-[12px]">
          <thead className="bg-[#EEF3F9] text-[11px] font-bold"><tr>{["ردیف", "شرح کالا", "تعداد در هر نوبت", "بهای واحد (تومان)", "مبلغ پس از تخفیف (تومان)"].map((h) => <th key={h} scope="col" className={cell}>{h}</th>)}</tr></thead>
          <tbody>{list.items.map((it, i) => { const ln = lineOf(it.product_id); return (
            <tr key={it.product_id}><td className={cell}>{fa(i + 1)}</td><td className={`${cell} font-bold`}>{it.title_fa}</td><td className={cell}>{fa(it.quantity)}</td>
              <td className={cell}>{ln ? toman(ln.unit_price_minor) : "—"}</td><td className={cell}>{ln ? toman(ln.line_after_discounts_minor) : "قابل فروش نیست"}</td></tr>); })}</tbody>
          {quote && <tfoot className="font-bold">
            <tr><td className={cell} colSpan={4}>جمع پایهٔ اقلام</td><td className={cell}>{toman(quote.totals.base_line_minor)}</td></tr>
            {quote.totals.discount_total_minor > 0 && <tr><td className={cell} colSpan={4}>تخفیف دوره‌ای</td><td className={cell}>−{toman(quote.totals.discount_total_minor)}</td></tr>}
            <tr className="bg-neutral-50 text-[13px]"><td className={cell} colSpan={4}>خالص قابل پرداخت هر نوبت (پیش‌برآورد)</td><td className={cell}>{toman(quote.totals.payable_minor)} تومان</td></tr>
          </tfoot>}
        </table>
      </div>
      {!quote && <Notice>پیش‌برآورد قیمت این فهرست در دسترس نیست؛ مبالغ پس از محاسبه در هر نوبت اعلام می‌شود.</Notice>}
      <Signatures boxes={[
        { title: "نمایندهٔ مجاز سازمان خریدار (طرف اول)", lines: [orgName ?? ""], extra: overlay },
        { title: "شصت‌آنلاین (تأمین‌کننده)", lines: ["مهر رسمی و امضای مدیریت زنجیرهٔ تأمین"] },
      ]} />
    </A4Page>
  );
}
