// Entry card to support tickets (Stitch 87), placed inside the content of /help/* and /contact pages.
// Server-rendered static copy and a link only; no numbers, phones or response times.
import Link from "next/link";
import { ChevronLeft, LifeBuoy } from "lucide-react";

export function SupportEntry() {
  return (
    <section aria-labelledby="support-entry" className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-[0_1px_6px_rgba(17,24,39,0.06)] ring-1 ring-[#E3E8EE] md:flex-row md:items-center md:justify-between md:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF1F9] text-mm-blue"><LifeBuoy className="h-5 w-5" aria-hidden /></span>
        <div>
          <h2 id="support-entry" className="text-base font-black text-mm-text">ثبت تیکت پشتیبانی</h2>
          <p className="mt-1 text-sm leading-7 text-mm-muted">برای پیگیری سفارش، پرداخت، ارسال یا مرجوعی، پس از ورود به حساب تیکت ثبت کنید و پاسخ کارشناس را در همان گفتگو ببینید.</p>
        </div>
      </div>
      <Link href="/support" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-mm-navy px-5 text-sm font-bold text-white hover:bg-mm-deep">
        پشتیبانی و تیکت‌ها<ChevronLeft className="h-4 w-4" aria-hidden />
      </Link>
    </section>
  );
}
