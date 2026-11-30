import Link from 'next/link';
import {ClipboardList,PackageCheck,RotateCcw,Truck,Wallet} from 'lucide-react';
import {HelpCmsPage} from '@/components/stitch/club-help/HelpShell';
import {publishedContent,contentMetadata} from '@/lib/published-content';
import {SupportEntry} from '@/components/stitch/support/SupportEntry';
export async function generateMetadata(){return contentMetadata(await publishedContent('help-returns'),'شرایط بازگشت کالا','/help/returns','شرایط و روند ثبت درخواست بازگشت کالا در شصت‌آنلاین و پیگیری بازپرداخت از صفحهٔ سفارش.')}
// Stitch 77 (help side): the official policy text stays CMS-only (no invented terms). The block below only
// describes how the in-app return request works — the real status sequence of order_return_requests
// (requested → approved → received → refund_pending → refunded) — and links to the order page where it is filed.
const STEPS=[[ClipboardList,'ثبت درخواست','از صفحهٔ جزئیات سفارش، اقلام و علت مرجوعی را ثبت کنید.'],[PackageCheck,'بررسی و تأیید','درخواست توسط پشتیبانی بررسی و تأیید یا رد می‌شود.'],[Truck,'دریافت کالا','پس از تأیید، دریافت کالای مرجوعی ثبت می‌شود.'],[Wallet,'بازپرداخت','مبلغ و شمارهٔ مرجع بازپرداخت در همان سفارش نمایش داده می‌شود.']] as const;
function ReturnFlow(){return <section aria-labelledby="return-flow" className="rounded-2xl bg-white p-5 shadow-[0_1px_6px_rgba(17,24,39,0.06)] ring-1 ring-[#E3E8EE] md:p-7">
  <h2 id="return-flow" className="flex items-center gap-2 text-lg font-black text-mm-text"><RotateCcw className="h-5 w-5 text-mm-blue" aria-hidden/>روند ثبت درخواست مرجوعی در سامانه</h2>
  <p className="mt-1 text-sm leading-7 text-mm-muted">شرایط و مهلت‌ها همان متن رسمی بالای این صفحه است؛ مراحل زیر فقط نحوهٔ پیگیری درخواست را نشان می‌دهد.</p>
  <ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{STEPS.map(([Icon,t,d],i)=><li key={t} className="rounded-xl bg-[#F7F9FB] p-4 ring-1 ring-[#E3E8EE]">
    <span className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-mm-navy text-sm font-bold text-white">{(i+1).toLocaleString('fa-IR')}</span><Icon className="h-5 w-5 text-mm-blue" aria-hidden/></span>
    <h3 className="mt-3 text-sm font-black text-mm-text">{t}</h3><p className="mt-1 text-xs leading-6 text-mm-muted">{d}</p></li>)}</ol>
  <Link href="/orders" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-mm-navy px-5 text-sm font-bold text-white">رفتن به سفارش‌های من</Link>
</section>}
export default function Page(){return <HelpCmsPage active="returns" cmsSlug="help-returns" title="شرایط بازگشت کالا" message="سیاست رسمی بازگشت کالا هنوز از سوی 60Online منتشر نشده است. تا زمان انتشار، این صفحه هیچ شرطی را به‌صورت ساختگی اعلام نمی‌کند." extra={<><ReturnFlow/><SupportEntry/></>}/>}
