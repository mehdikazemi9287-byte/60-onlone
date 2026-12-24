import type { Metadata } from "next";
import Link from "next/link";
import {
  BRAND_EN, BRAND_FA, BRAND_FA_WORD, COMPANY_ABBR, COMPANY_SHORT, LEGAL_NAME, PHONE_E164, PHONE_FA, POSITIONING, SITE_URL,
  breadcrumbJsonLd, ldJson,
} from "@/lib/org-identity";

// /about — short, factual «درباره‌ی ما» (owner instruction 2026-12-13): both names as server-rendered text. No statistics.
const TITLE = `درباره‌ی ${BRAND_FA} و ${COMPANY_SHORT}`;
const DESCRIPTION = `${BRAND_FA} (${BRAND_FA_WORD}) برند فروشگاهی ${LEGAL_NAME} است؛ فروشگاه اینترنتی خرید خانه و ${POSITIONING}.`;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/about" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: SITE_URL + "/about", locale: "fa_IR", type: "website", siteName: BRAND_FA },
};

const LINKS: [string, string][] = [
  ["تأمین کالای سازمانی", "/business/supply"],
  ["سبد کالای پرسنل و بن کارمندی", "/business/staff-basket"],
  ["هدایای مناسبتی سازمانی", "/business/corporate-gifts"],
  ["خرید عمده برای مراسم و نذری", "/bulk"],
  ["همه‌ی دسته‌بندی‌های کالا", "/category"],
  ["تماس با ما", "/contact"],
];

export default function AboutPage() {
  const ld = { "@context": "https://schema.org", "@graph": [
    breadcrumbJsonLd([["خانه", "/"], ["درباره‌ی ما", "/about"]]),
    { "@type": "AboutPage", url: SITE_URL + "/about", name: TITLE, about: { "@id": SITE_URL + "/#org" } },
  ] };
  return (
    <div dir="rtl" className="bg-warm-cream">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(ld) }} />
      <article className="mx-auto w-full max-w-[860px] px-4 py-10 md:px-8 md:py-14">
        <h1 className="text-2xl font-black leading-[1.6] text-mm-navy md:text-[32px]">{TITLE}</h1>
        <p className="mt-4 text-sm leading-8 text-mm-text md:text-[15px]">
          {BRAND_FA} ({BRAND_FA_WORD}، {BRAND_EN}) برند فروشگاهی <b>{LEGAL_NAME}</b> ({COMPANY_ABBR}) است.
          در {BRAND_FA} کالاهای مصرفی خانه را از فروشندگان و غرفه‌های تأییدشده می‌خرید و قیمت هر کالا فقط از پیشنهاد تأییدشده‌ی فروشنده نمایش داده می‌شود.
        </p>
        <h2 className="mt-8 text-lg font-black text-mm-navy md:text-xl">{POSITIONING}</h2>
        <p className="mt-2 text-sm leading-8 text-mm-muted md:text-[15px]">
          {COMPANY_SHORT} برای شرکت‌ها، اداره‌ها و نهادها خرید سازمانی را در یک پنل فراهم می‌کند: استعلام و پیش‌فاکتور رسمی، قیمت قراردادی برای اعضای مجاز،
          سبد کالای پرسنل، هدایای مناسبتی، اعتبار سازمانی پس از قرارداد و تحویل یک‌جا یا چندمقصدی.
        </p>
        <h2 className="mt-8 text-lg font-black text-mm-navy md:text-xl">ارتباط با ما</h2>
        <p className="mt-2 text-sm leading-8 text-mm-muted md:text-[15px]">
          تلفن: <a href={`tel:${PHONE_E164}`} className="font-bold text-mm-navy" dir="ltr">{PHONE_FA}</a>
        </p>
        <nav aria-label="صفحه‌های مرتبط" className="mt-8 flex flex-wrap gap-2">
          {LINKS.map(([label, href]) => (
            <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-full bg-white px-4 text-[13px] font-bold text-mm-navy ring-1 ring-warm-beige hover:ring-petrol/40">{label}</Link>
          ))}
        </nav>
      </article>
    </div>
  );
}
