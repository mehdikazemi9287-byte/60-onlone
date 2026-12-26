import type { Metadata } from "next";
import Link from "next/link";
import { Building2 } from "lucide-react";
import {publicHome} from "@/lib/public-home";
import { homeShelves } from "@/lib/home-shelves";
import { ShopHome } from "@/components/home/ShopHome";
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
  return (
    <>
      <ShopHome initial={initial} data={data} />
      {/* Bottom of the page (owner 2026-12-26): no second category list here, the footer has the only one; the
          organization strip takes its place and wording from the approved Stitch home, right after the brands. */}
      <div dir="rtl" className="bg-white">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-8 px-4 pb-8 pt-2 sm:px-6 lg:px-8">
          <section aria-label="خرید سازمانی" className="flex flex-col items-start gap-4 rounded-st-lg bg-st-navy p-4 text-white sm:flex-row sm:items-center sm:justify-between md:px-8 md:py-6">
            <div className="flex items-center gap-3">
              <Building2 className="h-7 w-7 shrink-0 text-st-yellow" aria-hidden />
              <div><p className="text-st-h-md">خرید سازمانی دارید؟</p><p className="mt-1 text-st-body-sm text-white/80">خرید عمده، پک کارکنان و مراسم، با پیش‌فاکتور رسمی</p></div>
            </div>
            <Link href="/org" className="inline-flex min-h-11 items-center rounded-st border border-white px-6 text-st-label-lg text-white hover:bg-white hover:text-st-navy">ورود به درگاه سازمانی</Link>
          </section>
          {/* The page's single H1 and plain-text description of the store; both names stay as server text (owner 2026-12-13). */}
          <section aria-labelledby="home-h1">
            <h1 id="home-h1" className="text-st-title text-st-navy">شصت‌آنلاین؛ فروشگاه اینترنتی خرید روزانه‌ی خانه</h1>
            <p className="mt-2 text-st-body-sm leading-7 text-st-muted">
              از سوپرمارکت و آجیل تا موبایل، لوازم خانگی و نوشت‌افزار را یک‌جا پیدا کنید، سبدتان را بچینید و سفارش را تا تحویل پیگیری کنید. {BRAND_FA} برند {LEGAL_NAME} است.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
