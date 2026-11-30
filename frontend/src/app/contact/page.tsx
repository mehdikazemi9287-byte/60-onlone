import { legalMetadata } from "@/components/content/LegalCmsPage";
import { HelpCmsPage } from "@/components/stitch/club-help/HelpShell";
import { LEGAL_COMING_SOON, legalPage } from "@/lib/legal-pages";
import {SupportEntry} from '@/components/stitch/support/SupportEntry';

// Text comes from the CMS page listed in lib/legal-pages.ts; nothing is hard-coded here.
export const dynamic = "force-dynamic";
export function generateMetadata() {
  return legalMetadata("/contact");
}
export default function ContactPage() {
  const p = legalPage("/contact");
  return <HelpCmsPage active="contact" cmsSlug={p.cmsSlug} title={p.title} message={LEGAL_COMING_SOON} extra={<SupportEntry />} />;
}
