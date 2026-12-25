import type { Metadata } from "next";
import Link from "next/link";
import {publicHome} from "@/lib/public-home";
import { homeShelves } from "@/lib/home-shelves";
import { ShopHome, ShopBrands } from "@/components/home/ShopHome";
import { toPersianNum } from "@/lib/utils";
import { BRAND_FA, LEGAL_NAME } from "@/lib/org-identity";

// Homepage (Stitch 65/66, rebuilt 2026-11-30 on the owner's instruction). Server component: real catalog data is
// fetched here (no session → personal prices only) so product names, prices and links are in the first HTML for
// search engines; the client component takes over for the cart, mode and photo-quality gate.
// Render per request. Only anonymous data loaders share results.
export const revalidate = 0;

const TITLE = "شصت‌آنلاین | فروشگاه اینترنتی خرید روزانه‌ی خانه";
const DESCRIPTION = "خرید اینترنتی کالاهای مصرفی خانه از فروشندگان و غرفه‌های تأییدشده در شصت‌آنلاین؛ قیمت تأییدشده‌ی فروشنده و باشگاه مشتریان ۶۰کلاب.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: ["خرید اینترنتی", "فروشگاه اینترنتی", "خرید روزانه", "شصت‌آنلاین", "60Online"],
  alternates: { canonical: "https://60online.ir/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "https://60online.ir/", locale: "fa_IR", type: "website", siteName: "شصت‌آنلاین" },
};

export default async function HomePage() {
  const [initial, data] = await Promise.all([publicHome(), homeShelves()]);
  const topCats = (initial.cats ?? []).slice().sort((a, b) => b.product_count - a.product_count).slice(0, 10);
  return (
    <>
      <ShopHome initial={initial} data={data} />
      <ShopBrands brands={data.brands} />
      {/* Server-rendered intro: the page's single H1 and plain-text description of the store. */}
      <section className="bg-mm-bg" aria-labelledby="home-h1" dir="rtl">
        <div className="mx-auto w-full max-w-[1280px] px-4 pb-8 sm:px-6 md:pb-12 lg:px-8">
          <div className="rounded-xl bg-white p-5 ring-1 ring-[#E9EDF2] md:p-8">
            <h1 id="home-h1" className="text-lg font-black text-mm-text md:text-2xl">شصت‌آنلاین؛ فروشگاه اینترنتی خرید روزانه‌ی خانه</h1>
            <p className="mt-3 max-w-4xl text-sm leading-8 text-mm-muted md:text-[15px]">
              در شصت‌آنلاین کالاهای مصرفی خانه را از فروشندگان و غرفه‌های تأییدشده بخرید. قیمت هر کالا فقط از پیشنهاد تأییدشده‌ی فروشنده نمایش داده می‌شود
              و برای کالاهایی که قیمت روز ندارند می‌توانید استعلام قیمت بگیرید. سبدتان را خودتان بچینید، سفارش‌ها را پیگیری کنید
              و با هر خرید در باشگاه مشتریان ۶۰کلاب سکه‌ی ۶۰کوین جمع کنید.
            </p>
            {/* Both names as server text (owner instruction 2026-12-13, seo-strong). */}
            <p className="mt-2 max-w-4xl text-sm leading-8 text-mm-muted md:text-[15px]">
              {BRAND_FA} برند {LEGAL_NAME} است.
            </p>
            {topCats.length > 0 && <nav aria-label="دسته‌های پرکالا" className="mt-4 flex flex-wrap gap-2">
              {topCats.map((c) => <Link key={c.slug} href={`/category/${c.slug}`} className="inline-flex min-h-11 items-center rounded-full bg-[#F1F4F8] px-4 text-[13px] font-bold text-mm-navy hover:bg-[#E4EAF1]">
                خرید {c.name} <span className="mr-1 font-normal text-mm-muted">({toPersianNum(c.product_count)})</span></Link>)}
            </nav>}
          </div>
        </div>
      </section>
      <Link href="/org" className="mx-auto flex min-h-14 max-w-[1216px] items-center justify-between gap-3 rounded-xl bg-st-navy px-5 py-3 text-sm font-bold text-white">
       خرید سازمانی، عمده و پک <span className="text-st-yellow">ورود به بخش سازمانی ←</span>
      </Link>
    </>
  );
}
