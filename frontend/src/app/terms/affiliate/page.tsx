import { legalMetadata } from "@/components/content/LegalCmsPage";
import { HelpCmsPage } from "@/components/stitch/club-help/HelpShell";
import { LEGAL_COMING_SOON, legalPage } from "@/lib/legal-pages";

// Text comes from the CMS page listed in lib/legal-pages.ts; nothing is hard-coded here.
export const dynamic = "force-dynamic";
export function generateMetadata() {
  return legalMetadata("/terms/affiliate");
}
export default function AffiliateTermsPage() {
  const p = legalPage("/terms/affiliate");
  return <HelpCmsPage active="affiliate" cmsSlug={p.cmsSlug} title={p.title} message={LEGAL_COMING_SOON} />;
}
