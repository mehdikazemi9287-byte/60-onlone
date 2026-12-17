# گزارش seo-strong — سئوی قوی ۶۰آنلاین (۱۴۰۵/۰۹/۲۲ — 2026-12-13)

شاخه: `feat/seo-strong` از `origin/main`. بدون migration، بدون تغییر بک‌اند، بدون deploy.

## تغییرها
- `frontend/src/lib/org-identity.ts` (جدید): نام حقوقی «شرکت پشتیبانی و بازرگانی ایرانیان کارنامه آزما نوین (سهامی خاص)»، برند ۶۰آنلاین، تلفن +989120519135، جمله‌ی جایگاه «تأمین‌کننده‌ی سازمانی با شبکه‌ی تأمین‌کنندگان بزرگ کشور» (ادعای «بزرگ‌ترین» نیامد).
- `app/layout.tsx`: JSON-LD سراسری از Organization ساده به **OnlineStore** با `name=۶۰آنلاین`، `legalName`، `alternateName=[ایرانیان کارنامه آزما نوین, ICAN, شصت‌آنلاین, 60online]`، `telephone`، `contactPoint`.
- صفحه‌های فرود سازمانی جدید (سمت سرور، یک H1، canonical، title/description با هر دو نام، BreadcrumbList + Service + FAQPage، لینک داخلی با متن توصیفی):
  - `/business/supply` — تأمین کالای سازمانی
  - `/business/staff-basket` — سبد کالای پرسنل / بن کارمندی
  - `/business/corporate-gifts` — هدایای مناسبتی سازمانی (یلدا، نوروز) → لینک به `/yalda`، `/packs/catalogs`، `/pack-builder`
  - «خرید عمده برای مراسم و نذری»: صفحه‌ی تکراری ساخته نشد؛ همان `/bulk` تقویت شد (title «خرید عمده برای مراسم و نذری | ۶۰آنلاین»، description با نام شرکت، لینک به سه صفحه‌ی بالا).
  - محتوا فقط از قابلیت‌های موجود سایت (پیش‌فاکتور رسمی، قیمت قراردادی پس از ورود، اعتبار سازمانی پس از قرارداد، تحویل چندمقصدی)؛ بدون آمار و بدون قیمت سازمانی. «کسر از حقوق» و «اکسل نشانی کارکنان» صریحاً «هنوز فعال نشده» نوشته شد.
- `/about` (جدید، کوتاه و واقعی): هر دو نام + ICAN + تلفن، AboutPage + BreadcrumbList.
- صفحه‌ی اول (به دستور صریح مالک برای همین تغییر): یک پاراگراف متن سمت سرور زیر H1 موجود با نام حقوقی و لینک به چهار صفحه‌ی سازمانی. چیدمان دیگری عوض نشد.
- فوتر: خط «۶۰آنلاین (شصت‌آنلاین) برند … (ICAN)»، نام حقوقی در کپی‌رایت، ستون جدید «خرید سازمانی» (۵ لینک) و «درباره‌ی ما» در ستون راهنما.
- `/business` و `/business/guide`: description با نام شرکت؛ `/business` لینک به سه صفحه‌ی فرود.
- `sitemap.ts`: سه صفحه‌ی فرود + `/about` اضافه شد.

## تست‌ها
- `npx tsc --noEmit -p .` — PASS
- `eslint` روی همه‌ی فایل‌های تغییرکرده — PASS (بدون خطا)
- رندر واقعی با `next dev` (بدون بک‌اند) و curl — PASS: `/about`، `/business/supply`، `/business/staff-basket`، `/business/corporate-gifts`، `/bulk`، `/business`، `/business/guide`: وضعیت 200، دقیقاً یک H1، canonical درست، title یکتا، بدون noindex، JSON-LD قابل parse. `/business/nope` → 404 واقعی + noindex. sitemap.xml شامل چهار نشانی جدید؛ robots.txt گوگل را نمی‌بندد و sitemap را معرفی می‌کند. صفحه‌ی اول: یک H1 و نام حقوقی در متن.
- `next build` — NOT_RUN (طبق دستور). تست بک‌اند — NOT_RUN (بک‌اند تغییر نکرد).

## وضعیت پایه‌ی سئو (بازبینی)
آماده‌ی ایندکس (متن سمت سرور، canonical، title/description، یک H1):
`/`، `/category/[slug]` (Breadcrumb + ItemList)، `/products/[id]` (Product فقط با قیمت واقعی، Breadcrumb، 404 واقعی)، `/packs/[slug]` (Breadcrumb + ItemList)، `/packs/catalogs`، `/business`، `/business/guide`، `/business/register`، `/business/supply`، `/business/staff-basket`، `/business/corporate-gifts`، `/bulk`، `/about`، `/careers`، `/assistant`، `/shipping-calculator`، `/shops/[slug]`، صفحه‌های راهنما/قانونی پس از انتشار متن رسمی در CMS.

خصوصی و درست noindex/disallow: حساب، سبد، پرداخت، ادمین، `/org` و `/organization` (پنل سازمان)، `/benefits`، `/supplier`، `/crm`.
- نکته: `/org` در این مخزن **پنل داخلی سازمان** است، نه صفحه‌ی عمومی؛ پس عمداً در sitemap نیامد (هم‌راستا با قانون noindex پنل سازمان). صفحه‌های عمومی سازمانی همان `/business*` هستند.

## مانده (کار بعدی کد)
1. صفحه‌های با داده‌ی سمت کاربر (متن اصلی بعد از JS می‌آید): `/category` (فهرست)، `/stores`، `/brands`، `/shops`، `/network`، `/sell` (۳ تگ H1 شرطی)، `/yalda`؛ `/pack-builder` (H1 داخل جزء کلاینت — **بخش محافظت‌شده**، بدون دستور مالک دست نخورد).
2. `/network/[province]`: استان ناموجود 200 می‌دهد (soft 404) و در sitemap نیست.
3. صفحه‌ی اختصاصی «نوروز» وجود ندارد؛ فعلاً از صفحه‌ی هدایای مناسبتی به pack-builder لینک می‌شود.
4. سرعت ۳ صفحه‌ی کند و لینک‌های شکسته روی سایت زنده بعد از deploy باید اندازه‌گیری شوند (اینجا بک‌اند/سایت زنده در دسترس نبود).

## کار مالک
1. **کد تأیید Search Console**: در Search Console روش «HTML tag» را بزنید و فقط مقدار content را بدهید تا روی سرور در `.env` فرانت با نام `NEXT_PUBLIC_GSC_VERIFICATION` گذاشته و build شود؛ متا تگ خودکار ساخته می‌شود (جایش از قبل در `lib/seo.ts` و `app/layout.tsx` آماده است).
2. ارسال `https://60online.ir/sitemap.xml` در Search Console پس از deploy.
3. تأیید merge و deploy این PR.
4. اگر آمار قابل‌اثبات (تعداد سازمان‌ها/تأمین‌کنندگان) دارید بدهید تا با منبع در صفحه‌ها بیاید؛ تا آن موقع ادعای «بزرگ‌ترین» استفاده نمی‌شود.
5. نشانی دفتر و نماد اعتماد (اینماد) برای structured data و فوتر — هنوز داده‌ی رسمی نداریم.
