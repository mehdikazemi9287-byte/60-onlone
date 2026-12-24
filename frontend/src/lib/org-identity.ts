// Legal identity and brand names of 60Online (owner instruction 2026-12-13, task seo-strong).
// Used by structured data, the footer, /about and the organizational landing pages. Facts only — no statistics.
export const SITE_URL = "https://60online.ir";
export const BRAND_FA = "۶۰آنلاین";
export const BRAND_FA_WORD = "شصت‌آنلاین";
export const BRAND_EN = "60online";
export const LEGAL_NAME = "شرکت پشتیبانی و بازرگانی ایرانیان کارنامه آزما نوین (سهامی خاص)";
export const COMPANY_SHORT = "ایرانیان کارنامه آزما نوین";
export const COMPANY_ABBR = "ICAN";
export const PHONE_E164 = "+989120519135";
export const PHONE_FA = "۰۹۱۲۰۵۱۹۱۳۵";
/** Positioning sentence approved by the owner; no «largest» claim without provable figures. */
export const POSITIONING = "تأمین‌کننده‌ی سازمانی با شبکه‌ی تأمین‌کنندگان بزرگ کشور";

export const ORG_ID = SITE_URL + "/#org";

/** Organization / OnlineStore node for the site-wide JSON-LD graph. */
export function organizationJsonLd() {
  return {
    "@type": "OnlineStore",
    "@id": ORG_ID,
    name: BRAND_FA,
    legalName: LEGAL_NAME,
    alternateName: [COMPANY_SHORT, COMPANY_ABBR, BRAND_FA_WORD, BRAND_EN],
    url: SITE_URL,
    logo: SITE_URL + "/brand/icon-512.png",
    telephone: PHONE_E164,
    description: `${BRAND_FA} (${BRAND_FA_WORD})، فروشگاه اینترنتی و ${POSITIONING}؛ برند ${LEGAL_NAME}.`,
    areaServed: { "@type": "Country", name: "Iran" },
    contactPoint: [{ "@type": "ContactPoint", telephone: PHONE_E164, contactType: "sales", areaServed: "IR", availableLanguage: ["fa"] }],
  };
}

/** BreadcrumbList from [name, path] pairs (path relative to the site root). */
export function breadcrumbJsonLd(items: [string, string][]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE_URL + path })),
  };
}

/** Safe <script type="application/ld+json"> body. */
export function ldJson(data: unknown) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
