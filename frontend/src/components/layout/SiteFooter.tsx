"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { categories as categoriesApi } from "@/lib/api";
import type { Category } from "@/lib/types";
import { useModeAccess } from "@/lib/shopping-mode";
import { TrustBadges } from "./TrustBadges";
import { ArrowUp, PackageCheck, ShieldCheck, Smartphone, Truck, Undo2 } from "lucide-react";

// Stitch _5/_9 footer (2026-12-13), visual rewrite of Footer.tsx (kept untouched). Four link columns
// (۶۰آنلاین / راهنمای خرید / همکاری با ما / پشتیبانی), an app strip and the real-commitments strip.
// Trust badges: only the official e-Namad seal, via <TrustBadges/> and only when the owner sets NEXT_PUBLIC_ENAMAD_*
// (no value → nothing). اتحادیه / ساماندهی and Android/iOS store buttons are NOT shown: no official data/app in the repo. The app strip offers the real PWA (manifest + install prompt).
// D-2026-11-29-2: one access-dependent organization entry (پنل سازمان / مزایای پرسنل / ورود سازمان‌ها).
const ABOUT: [string, string][] = [
  ["باشگاه ۶۰کلاب", "/60club"],
  ["شبکهٔ فروشگاه‌ها", "/stores"],
  ["غرفه‌ها", "/shops"],
  ["وامبی: مقایسهٔ قیمت", "/vambi"],
  ["پک‌ها", "/pack-builder"],
  ["قوانین و مقررات", "/terms"],
];
const GUIDE: [string, string][] = [
  ["راهنمای خرید", "/help/buying"],
  ["پیش‌فاکتورها", "/me/proformas"],
  ["پیگیری سفارش", "/orders"],
  ["بازگشت کالا", "/help/returns"],
];
const WORK: [string, string][] = [
  ["استخدام", "/careers"],
  ["فروشنده شوید", "/sell"],
  ["پورتال تأمین‌کننده", "/supplier"],
];
const SUPPORT: [string, string][] = [
  ["پرسش‌های متداول", "/help/faq"],
  ["تماس با ما", "/contact"],
  ["حریم خصوصی", "/privacy"],
];

// Only commitments the platform actually implements (moved from the homepage 2026-11-30).
const TRUST: [typeof Truck, string, string, string][] = [
  [ShieldCheck, "قیمت تأییدشده", "قیمت فقط از پیشنهاد تأییدشده‌ی فروشنده", "/help/buying"],
  [Undo2, "۷ روز حق انصراف", "طبق قانون تجارت الکترونیکی", "/help/returns"],
  [Truck, "پیگیری سفارش", "وضعیت ارسال هر سفارش را ببینید", "/orders"],
  [PackageCheck, "پیش‌فاکتور رسمی", "پیش از پرداخت، از سبد خرید خود", "/me/proformas"],
];

function Col({ title, items }: { title: string; items: [string, string][] }) {
  return (
    <div>
      <h3 className="mb-4 text-sm font-bold text-[#F2C14E]">{title}</h3>
      <ul className="space-y-3">
        {items.map(([label, href]) => (
          <li key={href + label}><Link href={href} className="text-sm text-white/80 transition hover:text-white">{label}</Link></li>
        ))}
      </ul>
    </div>
  );
}

export function SiteFooter() {
  const access = useModeAccess();
  const work = [...WORK];
  if (!access.loading) work.push(access.org ? ["پنل سازمان", "/org"] : access.staff ? ["مزایای پرسنل", "/benefits"] : ["ورود سازمان‌ها", "/business"]);
  const [cats, setCats] = useState<[string, string][]>([]);
  useEffect(() => {
    let cancelled = false;
    categoriesApi.list()
      .then((items: Category[]) => !cancelled && setCats(items.filter(i => i.product_count > 0).sort((a, b) => b.product_count - a.product_count).slice(0, 6).map((i): [string, string] => [i.name, `/category/${i.slug}`])))
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return (
    <footer className="mt-10 bg-[#0A2735] text-white md:mt-12">
      <div className="border-b border-white/10 bg-[#004E72]/40">
        <ul className="mx-auto grid w-full max-w-[1280px] grid-cols-2 gap-x-4 gap-y-5 px-4 py-6 sm:px-6 lg:px-8 lg:grid-cols-4" aria-label="تعهدهای شصت‌آنلاین">
          {TRUST.map(([Icon, t, d, href]) => (
            <li key={t}><Link href={href} className="flex items-center gap-3 rounded-lg p-1 hover:bg-white/5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#F2C14E]"><Icon className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0"><b className="block text-sm font-black text-white">{t}</b><span className="mt-0.5 block text-xs leading-5 text-white/65">{d}</span></span>
            </Link></li>))}
        </ul>
      </div>

      <div className="mx-auto w-full max-w-[1280px] px-4 py-10 sm:px-6 lg:px-8 md:py-12">
        {/* app strip: the real installable web app (PWA); no fake store buttons */}
        <div className="mb-10 flex flex-col gap-3 rounded-2xl bg-[#004E72] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white p-1"><Image src="/brand/60online-app-icon.png" alt="" width={512} height={512} className="h-full w-auto" /></span>
            <span><b className="block text-base font-black">اپلیکیشن ۶۰آنلاین</b><span className="mt-0.5 block text-xs leading-5 text-white/75">نسخهٔ وب‌اپ: در مرورگر گوشی گزینهٔ «افزودن به صفحهٔ اصلی» را بزنید.</span></span>
          </span>
          <span className="inline-flex min-h-11 items-center gap-2 self-start rounded-full bg-white px-4 text-sm font-bold text-[#0A2735] sm:self-auto"><Smartphone className="h-4 w-4" aria-hidden />اندروید و iOS، بدون دانلود</span>
        </div>

        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
          <div>
            <Link href="/" className="inline-flex items-center gap-3">
              <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-white p-1"><Image src="/brand/60online-app-icon.png" alt="" width={512} height={512} className="h-full w-auto" /></span>
              <b className="text-xl font-extrabold text-white">شصت‌آنلاین</b>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-7 text-white/70">مگامارکت خرید روزانه‌ی خانه؛ خرید از فروشندگان و غرفه‌های تأییدشده با قیمت تأییدشده‌ی فروشنده یا استعلام قیمت.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/60club" className="inline-flex min-h-11 items-center rounded-full bg-white/10 px-4 text-sm font-bold text-white hover:bg-white/15">باشگاه ۶۰کلاب</Link>
              <Link href="/contact" className="inline-flex min-h-11 items-center rounded-full bg-[#FF6D41] px-4 text-sm font-bold text-white hover:brightness-95">تماس با ما</Link>
            </div>
          </div>
          <Col title="۶۰آنلاین" items={ABOUT} />
          <Col title="راهنمای خرید" items={GUIDE} />
          <Col title="همکاری با ما" items={work} />
          <Col title="پشتیبانی" items={SUPPORT} />
        </div>

        {cats.length > 0 && <div className="mt-10 border-t border-white/10 pt-6">
          <h3 className="mb-3 text-sm font-bold text-[#F2C14E]">دسته‌بندی‌های پرطرفدار</h3>
          <ul className="flex flex-wrap gap-2">{cats.map(([label, href]) => <li key={href}><Link href={href} className="inline-flex min-h-9 items-center rounded-full bg-white/10 px-3 text-xs font-medium text-white/85 hover:bg-white/15 hover:text-white">{label}</Link></li>)}</ul>
        </div>}
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-4 py-4 text-xs text-white/60 sm:px-6 lg:px-8 md:pl-44">
          <TrustBadges />
          <span>© ۱۴۰۵ شصت‌آنلاین، متعلق به شرکت پشتیبانی و بازرگانی ایرانیان کارنامه آزما نوین (ICAN، سهامی خاص) — همه‌ی حقوق محفوظ است.</span>
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 font-bold text-white/80 hover:bg-white/10 hover:text-white"><ArrowUp className="h-4 w-4" aria-hidden />بازگشت به بالا</button>
        </div>
      </div>
    </footer>
  );
}
