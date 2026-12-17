# pack-images — عکس اختصاصی سبد آماده و دسته (2026-12-13)

شاخه: `feat/pack-images` (پایه: origin/main). merge/deploy انجام نشده.

## تغییرها
- **Migration افزایشی 0097** (`backend/migrations/0097_pack_category_images.sql` + همزاد PostgreSQL): ستون nullable `image_url` روی `packs` و `categories`. هیچ داده‌ای تغییر/حذف نمی‌شود.
  - نکته: برخلاف فرض دستور، جدول `categories` ستون عکس نداشت؛ `image_url` در `/storefront/taxonomy` از تصویر اولین کالای واقعی مشتق می‌شد (همچنان دست‌نخورده).
- **اعتبارسنجی** (`backend/app/services/media_ref.py`): مقدار فقط `/api/v1/media/<uuid>` از رسانه‌ی بارگذاری‌شده و **تأییدشده (public)** در کتابخانه‌ی رسانه؛ نشانی خارجی/ساختگی رد (422)، رسانه‌ی خصوصی رد (409)، خالی = پاک‌کردن و بازگشت به رفتار فعلی.
- **API پک**: `PUT/POST /admin/packs` فیلد `image_url` را می‌پذیرد؛ خروجی پک‌ها فیلد جدید `cover_image_url` دارد. `image_url` قبلی (تصویر اولین قلم) عمداً تغییر نکرد تا صفحه‌ی اصلی و سازنده‌ی پک (حوزه‌های محافظت‌شده) دست نخورند.
- **API دسته**: `PATCH /admin/catalog/categories/<id>` فیلد `image_url` را می‌پذیرد (با دلیل و audit موجود)؛ تغییر فقط-عکس هم نسخه را بالا می‌برد. taxonomy فیلد جدید `cover_image_url` دارد؛ امضای cache تاکسونومی اکنون تغییر دسته‌ها را هم می‌بیند.
- آرشیو رسانه‌ای که عکس پک/دسته است مسدود می‌شود (مثل کالا و CMS).
- **ادمین**: کامپوننت `MediaImagePicker` (انتخاب از تصاویر تأییدشده + لینک کتابخانه‌ی رسانه برای بارگذاری — همان سازوکار فرم کالای مستقیم) در ویرایشگر سبد آماده (`CommerceAdmin.tsx`) و ویرایش دسته (`AdminTaxonomy.tsx`؛ فقط برای دسته‌ی موجود).
- **فرانت**: `PackCard.tsx` (فایل PackReadyCard در main نبود) اگر `cover_image_url` باشد آن را نشان می‌دهد، وگرنه نوار عکس اقلام مثل قبل. `CategoryIndex.tsx` (صفحه‌ی /category) به‌جای آیکن، عکس اختصاصی را اگر باشد نشان می‌دهد. `packImages` و MegaMenu و صفحه‌ی اصلی تغییر نکردند.

## تست‌ها
- PASS: `python -m unittest tests.test_pack_category_images` (جدید، ۲ تست) + test_admin_taxonomy, test_admin_console_media, test_admin_media_identity, test_pack_builder_occasions, test_pack_display_text_migration, test_saved_pack_drafts → 47 OK.
- PASS: test_pg_migration_parity, test_p0_batch2_security, test_commerce*/test_marketplace*/test_pack*/test_storefront* → 34 OK.
- PASS: `npx tsc --noEmit -p .`؛ eslint فایل‌های تغییرکرده exit=0 (یک warning قدیمی در AdminTaxonomy).
- NOT_RUN: تست PostgreSQL واقعی (DATABASE_URL موجود نبود)، next build، QA مرورگر.

## تصمیم‌های باز مالک
1. شماره‌ی migration 0097 — اگر شاخه‌ی موازی دیگری هم 0097 بسازد، پیش از merge یکی باید شماره‌ی بعدی بگیرد.
2. آیا عکس اختصاصی پک در صفحه‌ی اصلی/سازنده‌ی پک هم نمایش داده شود؟ (حوزه‌ی محافظت‌شده؛ فعلاً خیر.)
