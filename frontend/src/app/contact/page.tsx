import { legalMetadata } from "@/components/content/LegalCmsPage";
import { HelpCmsPage } from "@/components/stitch/club-help/HelpShell";
import { legalPage } from "@/lib/legal-pages";
import {SupportEntry} from '@/components/stitch/support/SupportEntry';
import { LEGAL_OWNER_FA, ORG_SUPPORT_PHONE_FA, ORG_SUPPORT_PHONE_TEL } from "@/components/guides/StepGuide";

// Text comes from the CMS page listed in lib/legal-pages.ts; nothing is hard-coded here.
export const dynamic = "force-dynamic";
export function generateMetadata() {
  return legalMetadata("/contact");
}
export default function ContactPage() {
  const p = legalPage("/contact");
  return <HelpCmsPage active="contact" cmsSlug={p.cmsSlug} title={p.title} message="برای سفارش عمده و سازمانی با شمارهٔ زیر تماس بگیرید؛ برای پیگیری خرید یا پرسش‌های دیگر، از بخش پشتیبانی همین صفحه پیام بفرستید." extra={<>
    <section aria-labelledby="contact-org" className="rounded-xl bg-[#F7F9FB] p-5 text-sm leading-7 text-mm-muted ring-1 ring-[#E3E8EE]">
      <h2 id="contact-org" className="text-base font-black text-mm-text">پشتیبانی سفارش عمده و سازمانی</h2>
      <p className="mt-1">تلفن: <a href={ORG_SUPPORT_PHONE_TEL} dir="ltr" className="font-bold text-mm-navy underline">{ORG_SUPPORT_PHONE_FA}</a></p>
      <p className="mt-1">شصت‌آنلاین متعلق به {LEGAL_OWNER_FA} است.</p>
    </section>
    <SupportEntry />
  </>} />;
}
