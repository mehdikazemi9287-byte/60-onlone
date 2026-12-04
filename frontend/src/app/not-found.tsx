import Link from "next/link";

// Persian 404 for every missing URL. Next.js keeps the real 404 status and adds noindex itself.
export const metadata = { title: "صفحه پیدا نشد" };

export default function NotFound() {
  return (
    <div className="internal-page container-page max-w-2xl py-16 text-center md:py-24">
      <p className="mb-2 text-5xl font-black text-mm-navy dark:text-white">۴۰۴</p>
      <h1 className="mb-3 text-xl font-black text-neutral-900 dark:text-white md:text-2xl">این صفحه پیدا نشد</h1>
      <p className="mb-8 text-sm leading-7 text-neutral-500 md:text-base">
        نشانی اشتباه است یا این صفحه دیگر وجود ندارد. از صفحهٔ اصلی یا جستجو کالای موردنظرت را پیدا کن.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/" className="rounded-xl bg-honey px-6 py-3 font-black text-mm-navy transition hover:bg-honey-hover">صفحهٔ اصلی</Link>
        <Link href="/search" className="rounded-xl px-6 py-3 font-bold text-mm-navy ring-1 ring-neutral-300 transition hover:bg-neutral-50 dark:text-white dark:ring-white/20 dark:hover:bg-white/10">جستجوی کالا</Link>
        <Link href="/category/nuts-local" className="rounded-xl px-6 py-3 font-bold text-mm-navy ring-1 ring-neutral-300 transition hover:bg-neutral-50 dark:text-white dark:ring-white/20 dark:hover:bg-white/10">آجیل و خشکبار</Link>
      </div>
    </div>
  );
}
