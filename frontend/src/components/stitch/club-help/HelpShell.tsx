// Stitch 94 (legal / help / contact) shell for /help/*, /terms, /privacy, /terms/affiliate and /contact.
// Only layout changes: the text still comes from the same published CMS page (publishedContent) with the
// same fallback messages, and metadata stays in each route's generateMetadata. No phone numbers,
// addresses or legal text live here.
import Link from "next/link";
import { BadgeCheck, ChevronLeft, CircleHelp, FileText, Handshake, Mail, Scale, ShieldCheck, ShoppingBag, Undo2 } from "lucide-react";
import { publishedContent } from "@/lib/published-content";
import type { PageContent } from "@/lib/content-types";

export type HelpKey = "buying" | "faq" | "returns" | "terms" | "privacy" | "affiliate" | "contact";

const NAV: { key: HelpKey; href: string; label: string; icon: typeof Scale }[] = [
  { key: "terms", href: "/help/terms", label: "قوانین و شرایط استفاده", icon: Scale },
  { key: "privacy", href: "/help/privacy", label: "حریم خصوصی", icon: ShieldCheck },
  { key: "buying", href: "/help/buying", label: "راهنمای خرید", icon: ShoppingBag },
  { key: "returns", href: "/help/returns", label: "بازگشت کالا", icon: Undo2 },
  { key: "faq", href: "/help/faq", label: "سوالات متداول", icon: CircleHelp },
  { key: "affiliate", href: "/terms/affiliate", label: "همکاری در فروش", icon: Handshake },
  { key: "contact", href: "/contact", label: "تماس با ما", icon: Mail },
];

function DocBody({ content }: { content: PageContent }) {
  const blocks = content.blocks.filter((b) => b.enabled);
  return (
    <div className="flex flex-col gap-4">
      {blocks.map((b) => {
        const lead = b.type === "hero" || b.type === "banner";
        return (
          <section key={b.id} className={lead ? "rounded-xl bg-[#EEF4FB] p-5 md:p-6" : "rounded-xl bg-[#F7F9FB] p-5 ring-1 ring-[#E3E8EE] md:p-6"}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {b.image_url && <img src={b.image_url} alt={b.title} loading="lazy" className="mx-auto mb-5 block max-h-[350px] max-w-full rounded-xl object-contain" />}
            {b.title && (
              <h2 className="flex items-start gap-2 text-lg font-black leading-8 text-mm-text md:text-xl">
                {!lead && <FileText className="mt-1.5 h-5 w-5 shrink-0 text-mm-blue" aria-hidden />}{b.title}
              </h2>
            )}
            {b.body && <p className="mt-3 whitespace-pre-wrap text-[15px] leading-8 text-[#33434C] [overflow-wrap:anywhere]">{b.body}</p>}
            {b.link && (
              <Link href={b.link} className="mt-4 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-honey px-5 text-sm font-bold text-mm-deep hover:bg-honey-hover">
                {b.button_label || "ادامه"}<ChevronLeft className="h-4 w-4" aria-hidden />
              </Link>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Fetches the published CMS page `cmsSlug` and renders it in the Stitch 94 shell, or the same honest
 * "not published yet" message the route showed before. */
export async function HelpCmsPage({ active, cmsSlug, title, message, extra }: { active: HelpKey; cmsSlug: string; title: string; message: string; extra?: React.ReactNode }) {
  const d = await publishedContent(cmsSlug);
  const published = !!d && d.kind === "page";
  const current = NAV.find((n) => n.key === active)!;
  const Icon = current.icon;
  return (
    <div className="bg-mm-bg" dir="rtl">
      {/* Hero band */}
      <div className="bg-gradient-to-b from-[#EAF1F9] to-mm-bg">
        <div className="mx-auto w-full max-w-[1280px] px-4 pb-6 pt-8 sm:px-6 lg:px-8 md:pb-10 md:pt-12">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-mm-navy ring-1 ring-[#D7E2EE]">
            <BadgeCheck className="h-4 w-4 text-mm-blue" aria-hidden />مرکز راهنما، قوانین و ارتباط با شصت‌آنلاین
          </p>
          <p className="mt-4 max-w-2xl text-2xl font-black leading-[1.6] text-mm-deep md:text-[34px]">راهنمای خرید، ضوابط و راه‌های ارتباطی</p>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-mm-muted md:text-[15px]">متن رسمی هر بخش را شصت‌آنلاین منتشر می‌کند؛ از فهرست زیر بخش موردنظر را انتخاب کنید.</p>
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-[1280px] gap-6 px-4 pb-12 sm:px-6 lg:px-8 lg:grid-cols-[280px_1fr] lg:items-start">
        {/* Section nav: horizontal pills on mobile, sticky side list on desktop */}
        <nav aria-label="بخش‌های راهنما و قوانین" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:sticky lg:top-32 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:rounded-2xl lg:bg-white lg:p-3 lg:shadow-[0_1px_6px_rgba(17,24,39,0.06)] lg:ring-1 lg:ring-[#E3E8EE]">
          {NAV.map((n, i) => {
            const on = n.key === active;
            const NavIcon = n.icon;
            return (
              <Link key={n.key} href={n.href} aria-current={on ? "page" : undefined}
                className={"flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-bold transition lg:px-3 " + (on ? "order-first bg-mm-navy text-white lg:order-none" : "bg-white text-mm-navy ring-1 ring-[#E3E8EE] hover:ring-mm-navy lg:bg-transparent lg:ring-0 lg:hover:bg-[#F3F6FA]")}>
                <NavIcon className={"h-4 w-4 " + (on ? "text-honey" : "text-mm-blue")} aria-hidden />
                <span className="hidden tabular-nums lg:inline">{(i + 1).toLocaleString("fa-IR")}.</span>{n.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex min-w-0 flex-col gap-6">
          <article className="overflow-hidden rounded-2xl bg-white shadow-[0_1px_6px_rgba(17,24,39,0.06)] ring-1 ring-[#E3E8EE]">
            <header className="flex items-start gap-4 border-b border-[#E3E8EE] bg-[#F7F9FB] p-5 md:p-7">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-mm-navy text-honey"><Icon className="h-6 w-6" aria-hidden /></span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-mm-muted">{current.label}</p>
                <h1 className="mt-1 text-2xl font-black leading-[1.5] text-mm-text md:text-3xl">{published ? d!.content.title : title}</h1>
              </div>
            </header>
            <div className="p-4 md:p-7">
              {published ? (
                <DocBody content={d!.content} />
              ) : (
                <div className="rounded-xl border-t-4 border-t-honey bg-honey-tint/60 p-6 text-center md:p-10">
                  <p className="text-sm leading-8 text-[#33434C] md:text-[15px]">{message}</p>
                  <Link href="/" className="mt-5 inline-flex text-sm font-semibold text-mm-navy hover:text-[#8A6516]">بازگشت به صفحه اصلی</Link>
                </div>
              )}
            </div>
          </article>

          {extra}

          {active !== "contact" && (
            <aside className="flex flex-col gap-4 rounded-2xl bg-mm-deep p-5 text-white md:flex-row md:items-center md:justify-between md:p-6">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-honey"><Mail className="h-5 w-5" aria-hidden /></span>
                <div>
                  <p className="text-base font-black">پاسخ خود را پیدا نکردید؟</p>
                  <p className="mt-1 text-sm leading-7 text-white/75">راه‌های ارتباط رسمی با شصت‌آنلاین در صفحهٔ «تماس با ما» منتشر می‌شود.</p>
                </div>
              </div>
              <Link href="/contact" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-honey px-5 text-sm font-bold text-mm-deep hover:bg-honey-hover">
                تماس با ما<ChevronLeft className="h-4 w-4" aria-hidden />
              </Link>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
