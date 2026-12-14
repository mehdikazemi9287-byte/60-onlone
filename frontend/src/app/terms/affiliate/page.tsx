import { legalMetadata } from "@/components/content/LegalCmsPage";
import { HelpCmsPage } from "@/components/stitch/club-help/HelpShell";
import Link from "next/link";
import { LEGAL_COMING_SOON, legalPage } from "@/lib/legal-pages";

// Text comes from the CMS page listed in lib/legal-pages.ts; nothing is hard-coded here.
export const dynamic = "force-dynamic";
export function generateMetadata() {
  return legalMetadata("/terms/affiliate");
}
export default function AffiliateTermsPage() {
  const p = legalPage("/terms/affiliate");
  return <HelpCmsPage active="affiliate" cmsSlug={p.cmsSlug} title={p.title} message={LEGAL_COMING_SOON}
    extra={<p className="rounded-xl bg-[#F7F9FB] p-5 text-sm leading-7 text-mm-muted ring-1 ring-[#E3E8EE]">مراحل واقعی شروع همکاری، ثبت کمیسیون و واریز را در <Link href="/careers#affiliate" className="font-bold text-mm-navy underline">راهنمای بازاریاب‌ها</Link> ببینید.</p>} />;
}
