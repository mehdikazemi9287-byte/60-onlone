"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { categories as categoriesApi } from "@/lib/api";
import type { Category } from "@/lib/types";
import { useModeAccess } from "@/lib/shopping-mode";
import { ArrowUp, PackageCheck, ShieldCheck, Truck, Undo2 } from "lucide-react";
import { BRAND_FA, BRAND_FA_WORD, COMPANY_ABBR, LEGAL_NAME } from "@/lib/org-identity";

// Mega-market footer (2026-11-19, navy). Contact details and trust
// badges (اینماد / ساماندهی) are intentionally absent until official data exists.
// Journey 2026-11-30: personal links for everyone + ONE access-dependent entry (پنل سازمان / مزایای پرسنل / ورود سازمان‌ها).
const LINKS: [string, string][] = [
  ["پیش‌فاکتورها", "/me/proformas"],
  ["سبد آماده", "/pack-builder"],
  ["شبکهٔ فروشگاه‌ها", "/stores"],
  ["در شصت‌آنلاین بفروشید", "/sell"],
  ["همکاری با ما", "/careers"],
  ["پیگیری سفارش", "/orders"],
];
// Organizational landing pages (seo-strong 2026-12-13): descriptive internal links from every page.
const B2B: [string, string][] = [
  ["تأمین کالای سازمانی", "/business/supply"],
  ["سبد کالای پرسنل و بن کارمندی", "/business/staff-basket"],
  ["هدایای مناسبتی سازمانی", "/business/corporate-gifts"],
  ["خرید عمده برای مراسم و نذری", "/bulk"],
  ["راهنمای خرید سازمانی", "/business/guide"],
];
const HELP: [string, string][] = [
  ["درباره‌ی ما", "/about"],
  ["راهنمای خرید", "/help/buying"],
  ["پرسش‌های متداول", "/help/faq"],
  ["قوانین و مقررات", "/terms"],
  ["حریم خصوصی", "/privacy"],
  ["تماس با ما", "/contact"],
];

// Trust strip (moved from the homepage 2026-11-30): only commitments the platform actually implements.
const TRUST: [typeof Truck, string, string, string][] = [
  [ShieldCheck, "قیمت تأییدشده", "قیمت فقط از پیشنهاد تأییدشده‌ی فروشنده", "/help/buying"],
  [Undo2, "۷ روز حق انصراف", "طبق قانون تجارت الکترونیکی", "/help/returns"],
  [Truck, "پیگیری سفارش", "وضعیت ارسال هر سفارش را ببینید", "/orders"],
  [PackageCheck, "پیش‌فاکتور رسمی", "پیش از پرداخت، از سبد خود", "/me/proformas"],
];

function Col({ title, items }: { title: string; items: [string, string][] }) {
  return (
    <div>
      <h3 className="mb-4 text-sm font-bold text-honey">{title}</h3>
      <ul className="space-y-3">
        {items.map(([label, href]) => (
          <li key={href + label}><Link href={href} className="text-sm text-white/75 transition hover:text-white">{label}</Link></li>
        ))}
      </ul>
    </div>
  );
}

export function Footer() {
  // D-2026-11-29-2: organizational links only for members the server grants them; everyone else gets «ورود سازمان‌ها».
  const access = useModeAccess();
  const links = [...LINKS];
  if (!access.loading) links.push(access.org ? ["پنل سازمان", "/org"] : access.staff ? ["مزایای پرسنل", "/benefits"] : ["ورود سازمان‌ها", "/business"]);
  const [cats, setCats] = useState<[string, string][]>([]);
  useEffect(() => {
    let cancelled = false;
    categoriesApi.list()
      .then((items: Category[]) => !cancelled && setCats(items.filter(i => i.product_count > 0).sort((a, b) => b.product_count - a.product_count).slice(0, 5).map((i): [string, string] => [i.name, `/category/${i.slug}`])))
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return (
    <footer className="mt-10 bg-mm-deep text-white md:mt-12">
      <div className="border-b border-white/10 bg-mm-navy">
        <ul className="mx-auto grid w-full max-w-[1360px] grid-cols-2 gap-x-4 gap-y-5 px-4 py-6 md:px-10 lg:grid-cols-4" aria-label="تعهدهای شصت‌آنلاین">
          {TRUST.map(([Icon, t, d, href]) => (
            <li key={t}><Link href={href} className="flex items-center gap-3 rounded-lg p-1 hover:bg-white/5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-honey"><Icon className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0"><b className="block text-sm font-black text-white">{t}</b><span className="mt-0.5 block text-xs leading-5 text-white/65">{d}</span></span>
            </Link></li>))}
        </ul>
      </div>
      <div className="mx-auto grid w-full max-w-[1360px] gap-10 px-4 py-12 sm:grid-cols-2 md:px-10 md:py-14 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
        <div>
          <Link href="/" className="inline-flex items-center gap-3">
            <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-white p-1"><Image src="/brand/60online-app-icon.png" alt="" width={512} height={512} className="h-full w-auto" /></span>
            <b className="text-xl font-extrabold text-white">شصت‌آنلاین</b>
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-7 text-white/70">مگامارکت خرید روزانه‌ی خانه؛ خرید از فروشندگان و غرفه‌های تأییدشده با قیمت تأییدشده‌ی فروشنده یا استعلام قیمت.</p>
          <p className="mt-2 max-w-xs text-xs leading-6 text-white/60">{BRAND_FA} ({BRAND_FA_WORD}) برند {LEGAL_NAME} ({COMPANY_ABBR}).</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/60club" className="inline-flex min-h-11 items-center rounded-lg bg-white/10 px-4 text-sm font-bold text-white hover:bg-white/15">باشگاه ۶۰کلاب</Link>
            <Link href="/contact" className="inline-flex min-h-11 items-center rounded-lg bg-white/10 px-4 text-sm font-bold text-white hover:bg-white/15">تماس با ما</Link>
          </div>
        </div>
        {cats.length > 0 && <Col title="دسته‌بندی‌های پرطرفدار" items={cats} />}
        <Col title="خدمات" items={links} />
        <Col title="خرید سازمانی" items={B2B} />
        <Col title="راهنما و قوانین" items={HELP} />
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex w-full max-w-[1360px] items-center justify-between gap-4 px-4 py-4 text-xs text-white/60 md:px-10 md:pl-44">
          <span>© ۱۴۰۵ شصت‌آنلاین — {LEGAL_NAME} — همه‌ی حقوق محفوظ است.</span>
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 font-bold text-white/80 hover:bg-white/10 hover:text-white"><ArrowUp className="h-4 w-4" aria-hidden />بازگشت به بالا</button>
        </div>
      </div>
    </footer>
  );
}
