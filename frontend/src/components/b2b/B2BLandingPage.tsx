import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Building2, CheckCircle2, Phone } from "lucide-react";
import type { B2BLanding } from "@/lib/b2b-landings";
import { BRAND_FA, ORG_ID, PHONE_E164, PHONE_FA, SITE_URL, breadcrumbJsonLd, ldJson } from "@/lib/org-identity";

// Server-rendered organizational landing page (task seo-strong, 2026-12-13). One H1; text in the first HTML.
export function b2bMetadata(p: B2BLanding): Metadata {
  return {
    title: { absolute: `${p.title} | ${BRAND_FA}` },
    description: p.description,
    alternates: { canonical: p.path },
    openGraph: { title: p.title, description: p.description, url: SITE_URL + p.path, locale: "fa_IR", type: "website", siteName: BRAND_FA },
  };
}

export function B2BLandingPage({ p }: { p: B2BLanding }) {
  const url = SITE_URL + p.path;
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([["خانه", "/"], ["خرید سازمانی", "/business"], [p.h1, p.path]]),
      { "@type": "Service", "@id": url + "#service", name: p.title, description: p.description, url, serviceType: p.title,
        provider: { "@id": ORG_ID }, areaServed: { "@type": "Country", name: "Iran" }, audience: { "@type": "BusinessAudience" } },
      { "@type": "FAQPage", mainEntity: p.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
    ],
  };
  return (
    <div dir="rtl" className="bg-warm-cream">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(ld) }} />
      <section className="border-b border-warm-beige bg-warm-beige">
        <div className="mx-auto w-full max-w-[1060px] px-4 py-8 md:px-8 md:py-12">
          <nav aria-label="مسیر صفحه" className="text-xs text-mm-muted">
            <Link href="/" className="hover:text-mm-navy">خانه</Link> / <Link href="/business" className="hover:text-mm-navy">خرید سازمانی</Link>
          </nav>
          <h1 className="mt-4 text-2xl font-black leading-[1.6] text-mm-navy md:text-[32px]">{p.h1}</h1>
          <p className="mt-3 max-w-3xl text-sm leading-8 text-mm-muted md:text-[15px]">{p.lead}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/business/register" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-cta px-5 text-sm font-bold text-white hover:opacity-90">
              <Building2 className="h-4 w-4" aria-hidden />ثبت‌نام سازمان
            </Link>
            <a href={`tel:${PHONE_E164}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-5 text-sm font-bold text-mm-navy ring-1 ring-warm-beige hover:ring-petrol/40">
              <Phone className="h-4 w-4" aria-hidden />تماس با فروش سازمانی: <span dir="ltr">{PHONE_FA}</span>
            </a>
          </div>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-[1060px] flex-col gap-8 px-4 py-8 md:px-8 md:py-12">
        {p.sections.map((s) => (
          <section key={s.h2} className="rounded-2xl border border-warm-beige bg-white p-5 md:p-7">
            <h2 className="text-lg font-black text-mm-navy md:text-xl">{s.h2}</h2>
            <p className="mt-2 text-sm leading-8 text-mm-muted md:text-[15px]">{s.body}</p>
          </section>
        ))}

        <section aria-labelledby="b2b-steps">
          <h2 id="b2b-steps" className="text-lg font-black text-mm-navy md:text-xl">مراحل خرید سازمانی</h2>
          <ol className="mt-4 grid gap-3 sm:grid-cols-2">
            {p.steps.map((t, i) => (
              <li key={t} className="flex gap-3 rounded-xl border border-warm-beige bg-white p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warm-sand text-sm font-black text-mm-navy">{(i + 1).toLocaleString("fa-IR")}</span>
                <span className="text-sm leading-7 text-mm-text">{t}</span>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="b2b-faq">
          <h2 id="b2b-faq" className="text-lg font-black text-mm-navy md:text-xl">پرسش‌های رایج</h2>
          <div className="mt-4 space-y-3">
            {p.faq.map(([q, a]) => (
              <div key={q} className="rounded-xl border border-warm-beige bg-white p-4">
                <h3 className="flex items-start gap-2 text-[15px] font-black text-mm-text"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-petrol" aria-hidden />{q}</h3>
                <p className="mt-1 text-sm leading-7 text-mm-muted">{a}</p>
              </div>
            ))}
          </div>
        </section>

        <nav aria-labelledby="b2b-links">
          <h2 id="b2b-links" className="text-lg font-black text-mm-navy md:text-xl">صفحه‌های مرتبط</h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {p.links.map(([label, href]) => (
              <li key={href}>
                <Link href={href} className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-white px-4 text-sm font-bold text-mm-navy ring-1 ring-warm-beige hover:ring-petrol/40">
                  {label}<ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
