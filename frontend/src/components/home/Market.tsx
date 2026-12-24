import Image from "next/image";
import {RetryHome} from "./AddRetail";
import Link from "next/link";
import { ChevronLeft, Flame, Search } from "lucide-react";
import { categoryIcon } from "@/components/layout/categoryIcon";
import type { publicHome } from "@/lib/public-home";
import { Hero, Track, BoxRail } from "./HomeStitchExact";

export function Market({
  initial,
}: {
  initial: Awaited<ReturnType<typeof publicHome>>;
}) {
  const { cats, deals, rails, logos, slides, failed } = initial;
  const colors = [
    "bg-[#f9ebd9]",
    "bg-[#dcf1ef]",
    "bg-[#fbe6e3]",
    "bg-[#e2ecfa]",
  ];
  return (
    <div
      dir="rtl"
      className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-5 text-st-navy sm:px-6 lg:px-8"
    >
      <Hero slides={slides} />
      {!!cats.length && (
        <nav
          aria-label="دسته‌های کالا"
          className="flex justify-between gap-4 overflow-x-auto py-1"
        >
          {cats.slice(0, 10).map((c, i) => {
            const Icon = categoryIcon(c.slug, c.name);
            return (
              <Link
                key={c.slug}
                href={"/category/" + encodeURIComponent(c.slug)}
                className="flex w-24 shrink-0 flex-col items-center gap-2 text-center text-sm font-semibold"
              >
                <span
                  className={
                    "grid h-16 w-16 place-content-center rounded-full " +
                    colors[i % 4]
                  }
                >
                  <Icon size={28} />
                </span>
                {c.name}
              </Link>
            );
          })}
        </nav>
      )}
      {!!deals.length && (
        <section
          id="amazing-deals"
          className="flex flex-col gap-4 rounded-2xl bg-st-navy p-4 md:flex-row md:items-center"
        >
          <h2 className="flex items-center gap-2 text-xl font-black text-white md:flex-col">
            <Flame className="text-st-orange" />
            شگفت‌انگیزها
          </h2>
          <Track items={deals} cols={6} arrows deal />
        </section>
      )}
      {!!cats.length && (
        <section
          className="grid grid-cols-2 gap-3 md:grid-cols-4"
          aria-label="خرید از دسته‌ها"
        >
          {cats.slice(0, 4).map((c, i) => {
            const Icon = categoryIcon(c.slug, c.name);
            return (
              <Link
                key={c.slug}
                href={"/category/" + encodeURIComponent(c.slug)}
                className={
                  "flex min-h-32 flex-col items-start justify-between gap-3 overflow-hidden rounded-2xl p-4 " +
                  colors[i]
                }
              >
                {c.image_url ? (
                  <Image unoptimized width={320} height={96}
                    className="h-24 w-full rounded-lg object-cover"
                    alt=""
                    src={c.image_url}
                  />
                ) : (
                  <Icon size={40} strokeWidth={1.4} />
                )}
                <span className="flex w-full items-center justify-between font-black">
                  {c.name}
                  <ChevronLeft size={18} />
                </span>
              </Link>
            );
          })}
        </section>
      )}
      {rails.map(({ c, items }) => (
        <BoxRail
          key={c.slug}
          id={"row-" + c.id}
          title={c.name}
          href={"/category/" + encodeURIComponent(c.slug)}
          items={items}
          cols={6}
        />
      ))}
      {failed ? (
        <div role="alert" className="rounded-2xl border p-5 text-center">
          دریافت بخشی از فروشگاه انجام نشد.{" "}
          <RetryHome/>
        </div>
      ) : (
        !rails.length &&
        !deals.length && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border bg-white p-5 text-sm"
          >
            <Search size={20} />
            در حال حاضر پیشنهادی برای نمایش نداریم.{" "}
            <Link href="/search" className="font-bold text-st-blue">
              جستجوی کالا ←
            </Link>
          </div>
        )
      )}
      {!!logos.length && (
        <section className="rounded-2xl border bg-white p-5">
          <h2 className="text-lg font-bold">برندها</h2>
          <div className="mt-3 flex gap-6 overflow-x-auto">
            {logos.map((b) => (
              <Link
                className="shrink-0"
                key={b.name}
                href={"/search?brand=" + encodeURIComponent(b.name)}
              >
                <Image unoptimized width={112} height={64}
                  alt={b.name}
                  src={b.src}
                  className="h-16 w-28 object-contain"
                />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
