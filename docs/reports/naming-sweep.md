# Naming sweep: «سبد» → «پک» (قبل از تأیید مشتری)

تاریخ: 2026-12-13 — شاخه `feat/naming-sweep` (از origin/main)

## قاعده
قبل از تأیید مشتری «پک» (پک آماده / پک‌های آماده / پکت رو خودت بچین)؛ بعد از تأیید و «سبد خرید» (cart) همان «سبد».

## تغییرات
- ۶۲ فایل frontend/src + ۵ فایل backend/app، حدود ۲۸۵ خط متن نمایشی (عنوان، توضیح سئو، دکمه، پیام خطا، breadcrumb JSON-LD).
- صفحه‌های گزارش‌شده‌ی مالک: `/yalda` (metadata + YaldaCatalog)، صفحه‌ی اول (`app/page.tsx`, `HomeSections`)، `/business` (+ guide, BusinessHero, BusinessApplication)، `/careers`.
- بک‌اند (فقط متن پیام خطا، بدون تغییر منطق/کد خطا): `pack_service.py`, `cart_service.py` (پیام‌های پک)، `commerce_ops_service.py`, `pack_catalog_archive_service.py`, `staff_group_order_service.py` (فقط پیام‌های «سبد آماده»)، `bulk_order_service.py` (source_fa)، `api/v1/saved_pack_drafts.py`, `pack_builder_service.py` (basket_quote)، `pack_shipping_service.py`.
- `lib/procurement/unit-label.ts`: واحد «پک» حالا «پک آماده» نمایش داده می‌شود؛ تست `frontend/tests/procurement-unit-label.test.mjs` هم‌راستا شد.
- فهرست کامل فایل‌ها: `git diff --name-only origin/main...feat/naming-sweep`.

## عمداً دست‌نخورده
1. **داده‌ی دیتابیس (تصمیم با مالک):** migration `backend/migrations/0096_pack_display_text.sql` قبلاً عنوان پک‌ها را از «پک …» به «سبد آماده …» تغییر داده و متن قبلی را در جدول `pack_display_text_history` نگه داشته است. نام‌های فعلی در `backend/app/services/pack_catalog.py` (seed): سبد آماده نوروز، سبد آماده شب یلدا، سبد آماده پذیرایی سازمانی، سبد آماده تجهیزات میز کار، سبد آماده پروتئین خانواده، سبد آماده صبحانه، سبد آماده عمده آشپزخانه و کترینگ، سبد آماده سفارشی سازمانی، سبد آماده روزمره خانواده، سبد آماده اقتصادی کوچک، سبد آماده ممتاز خانواده، سبد آماده دورهمی و دمنوش، سبد آماده جشن و مهمانی، سبد آماده آجیل سلامت، سبد آماده کباب و مهمانی، سبد آماده غذای دریایی، سبد آماده لوازم خانه نو، سبد آماده دانشجویی و دورکاری، سبد آماده تجهیز دفتر کوچک؛ و همچنین سبد معیشتی اقتصادی دو نفره، سبد معیشتی استاندارد چهار نفره، سبد معیشتی کامل پنج نفره، سبد ماه رمضان. نام کالاهای «کادویی سبد …» (کالای واقعی) و دسته‌ی «سبد هدیه» (`catalog_structure_service.py`) هم داده‌اند. برگرداندن با یک migration جدید از روی `pack_display_text_history` ممکن است — نیاز به تأیید مالک. تا آن موقع، نام پک‌ها روی /yalda و صفحه‌ی پک‌ها هنوز «سبد آماده …» نشان داده می‌شود.
2. **متن آزاد که به API فرستاده می‌شود** (طبق دستور): `PackViews.tsx:120`, `PackBuilderStitch.tsx:102`, `PackBuilderInteractive.tsx:104` (subject/message استعلام)، `PackOrgRequest.tsx:110` (description)، `lib/procurement/draft.ts:222` (منبع در payload).
3. **کلیدواژه‌های تشخیص ورودی کاربر:** regexها و فهرست‌ها در `lib/assistant.ts`, `lib/procurement/copilot.ts`, `packs/pack-intent.ts`, `AssistantClient.tsx:30` (کاربر ممکن است «سبد» تایپ کند).
4. **سبد پس از تأیید / cart:** cart، checkout، پیش‌فاکتور، «افزودن به سبد»، سبد پرسنلی، سبد گروهی (GroupOrder / StaffAllocationCard / staff_group_order_service)، `cashier_service`, `credit_rules`, `proforma_service`, «تأیید پک و افزودن به سبد».
5. **اصطلاح عمومی «سبد خانوار»** در صفحه‌ی اول (`HomeSections.tsx:243, 310` — کالاهای تکی، نه پک) و «سبد و مزایای پرسنل» در `OrgPortalLanding.tsx` — پک نیستند؛ اگر مالک بخواهد تغییر می‌کنند.
6. کلیدها، slugها، مسیرها (`/pack-builder`, `/packs`)، کدهای خطا و migrationها دست نخوردند.

## بررسی
- `npx tsc --noEmit -p .` = PASS
- `npx next lint --file <فایل‌های تغییرکرده>` = PASS (فقط هشدارهای قبلی `no-img-element`)
- `node --test tests/procurement-unit-label.test.mjs` = PASS
- `py_compile` فایل‌های بک‌اند = PASS
- next build / deploy اجرا نشد (طبق دستور). بعد از deploy باید روی سایت زنده دوباره /yalda، /، /business، /careers چک شود.
