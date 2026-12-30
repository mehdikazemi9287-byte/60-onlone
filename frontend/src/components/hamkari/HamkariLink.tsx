import Link from "next/link";
/** One line on /sell, /careers and /network for a visitor who opened the wrong door. */
export default function HamkariLink() {
  return (
    <p dir="rtl" className="container-page pb-8 text-center text-sm text-neutral-600">
      مطمئن نیستید کدام راه مال شماست؟{" "}
      <Link href="/hamkari" className="inline-flex min-h-11 items-center font-bold text-neutral-900 underline underline-offset-4">راه‌های همکاری با ۶۰آنلاین</Link>
    </p>
  );
}
