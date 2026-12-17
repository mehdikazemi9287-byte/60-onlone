# بازبینی پایه سئو — ۲۶ آذر ۱۴۰۵
مبنا `bbe02ce` (main پاک)، Next dev و API واقعی روی SQLite محلی schema 0099؛ بدون اتصال به تولید. گزارش قبلی SEO-BASELINE و seo-strong مبنای مقایسه کد است.

- robots و sitemap در HTTP 200: PASS؛ مسیرهای خصوصی نمونه `/cart` و `/search` noindex و cart خارج sitemap؛ `/careers` در sitemap. `/network`، `/sell` و `/yalda` در sitemap قبلی نبودند؛ افزوده شدند.
- دو مسیر شبکهٔ استان و زنجیره ناموجود قبلاً صرفاً خطای کلاینت داشتند؛ lookup عمومی API اکنون قبل از رندر سمت سرور و فقط برای HTTP 404 به notFound می‌رسد؛ خطای API دیگر 404 تلقی نمی‌شود. canonical و metadata بر نام و slug واقعی API تکیه دارند.
- PASS در نسخه اصلاحی: HTTP 404 + noindex برای استان و زنجیره ناموجود و URL ناشناخته؛ HTTP 200 برای `/network/tehran` با canonical تهران. sitemap XML شامل هر سه مسیر اضافه‌شده.
- نمونه HTML اولیه ۱۲ صفحه عمومی (خانه، دسته، برند، فروشگاه، غرفه، شبکه، فروش، یلدا، استخدام، سازمان، پک‌ساز و استان تهران): عنوان، توضیح و canonical مجزا، JSON-LD موجود، هیچ img فاقد ویژگی alt نبود. ۱۱ صفحه یک H1؛ استان تهران ابتدا صفر H1 (محتوا کلاینتی)، ماندهٔ تبدیل SSR بدون تغییر UI.
- PASS: `tsc --noEmit` و `git diff --check`. NOT_RUN: build تولید، بررسی crawler واقعی، محتوای H1/alt پس از hydration تمام مسیرهای پویا، اعتبارسنجی rich results، داده واقعی و تمام URLهای sitemap. noindex صفحات حقوقی منتشرنشده و قیمت خارج محدوده فروش عمداً دست نخورده است.
- هیچ فایل مشترک/محافظت‌شده تغییر نکرد. QA در محیط آزمایشی؛ merge/deploy انجام نشده است.
