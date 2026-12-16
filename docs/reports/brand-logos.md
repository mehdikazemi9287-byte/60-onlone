# brand-logos — لوگوی رسمی برندها (2026-12-13)
PR #106 (pack-images) پیش از این درخواست merge شده بود، پس این کار روی شاخه‌ی جدید `feat/brand-logos` و با migration شماره‌ی بعدی (0098) انجام شد.
- Migration افزایشی 0098 (SQLite + PG): جدول `brand_logos(brand_name PK, logo_url, updated_by, updated_at)`. برند در سیستم فقط رشته است (master_products.brand). ردیف حذف نمی‌شود؛ پاک‌کردن = NULL + audit `brand_logo.updated`.
- فقط رسانه‌ی تأییدشده (public) کتابخانه (`media_ref.public_media_url`) و فقط برند واقعی موجود در `/storefront/brands`. آرشیو رسانه‌ی در حال استفاده به‌عنوان لوگو مسدود است.
- API: `GET/PUT /api/v1/admin/catalog/brand-logos`؛ `/storefront/brands` فیلد `logo_url` دارد.
- ادمین: صفحه‌ی `/admin/brand-logos` «لوگوی برندها» (فهرست برندهای واقعی + انتخاب از کتابخانه رسانه؛ بارگذاری در /admin/media) و پیوند در منوی ادمین.
- فرانت: `BrandTile` ترتیب: lib/brand-logos → logo_url → عکس کالا → حرف اول. `HomeIranian` (به دستور مالک) فقط برندهای دارای لوگو را نشان می‌دهد و حداقل لازم برای نمایش بخش از ۴ به ۱ کاهش یافت (فعلاً فقط «طبیعت» لوگوی ثابت دارد).
## تست‌ها
- PASS: tests.test_brand_logos (جدید)، test_pack_category_images، test_admin_taxonomy، test_admin_console_media، test_pg_migration_parity → 22 OK.
- PASS: tsc --noEmit؛ eslint فایل‌های تغییرکرده exit=0 (۳ warning قدیمی).
- NOT_RUN: PostgreSQL واقعی، next build، QA مرورگر.
## مانده برای مالک
لوگوهای رسمی تواضع، کاله، آریا، گلستان، سوربن، هاتی کارا، شمس، به صبا، اکثی باید از منبع رسمی در /admin/media بارگذاری و تأیید و سپس در «لوگوی برندها» وصل شوند؛ لوگوی ساختگی ممنوع است. تا آن زمان صفحه‌ی اول فقط «طبیعت» را نشان می‌دهد.
