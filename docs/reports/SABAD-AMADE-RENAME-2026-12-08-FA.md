# گزارش تغییر نام «پک» ← «سبد آماده» — ۲۰۲۶-۱۲-۰۸

مبنا: تصمیم مالک D-2026-12-08-3 (`docs/decisions/2026-12-08-owner-decisions.md`).
شاخه: `feat/sabad-amade-rename-2026-12-08` (از main در `aee838a`). ادغام و انتشار انجام **نشده** است.

## انجام شد
- همه‌ی متن‌های قابل دیدن کاربر در `frontend/src` و پیام‌های خطای فارسی API در `backend/app` از «پک» به «سبد آماده» تغییر کرد. واژه‌ها از طرح‌های استیچِ تأییدشده آمده‌اند:
  - «پک» / «پک آماده» ← «سبد آماده»؛ «پک‌ها» ← «سبدهای آماده»؛ «پک‌های یلدا» ← «سبدهای آماده‌ی یلدا».
  - «پک‌ساز» و «پک خودت را بساز» ← «سبدت رو خودت بچین». در جمله‌های رسمی: «سبدتان را خودتان بچینید».
  - «پک اقتصادی/معیشتی/خیریه/…» ← «سبد آماده‌ی اقتصادی/معیشتی/خیریه/…» (با کسره‌ی اضافه و نیم‌فاصله).
- این بخش‌ها هم تغییر کرد: عنوان و توضیح متای صفحه‌ها (`/pack-builder`، `/yalda`، `/packs/catalogs`، `/business`، صفحه‌ی اصلی، layout)، نام‌های JSON-LD (breadcrumb و ItemList)، متن جایگزین و aria-label، جای‌نماها (placeholder)، منوی پنل مدیریت، پیام‌های دستیار خرید، مزایای کارکنان، سفارش گروهی، کاتالوگ ورق‌زدنی و متن /careers.
- بعد از جایگزینی، دستور زبان تک‌تک جمله‌ها خوانده و درست شد. نمونه‌ها: «ترکیب این سبد آماده ثابت است»، «کالای تکراری در سبد آماده مجاز نیست»، «به بخش «سبدت رو خودت بچین» سپرده شود».
- صفحه‌ی اصلی و پک‌ساز فقط تغییر متن داشتند. چیدمان، ساختار، کلاس‌ها و منطق دست نخورده است. قاعده‌های نمایش قیمت سازمانی هم دست نخورده است.
- **بدون تغییر ماند:** مسیرها (`/pack-builder`، `/packs/...`)، نام فایل‌ها، شناسه‌های کد، نام فیلدهای API و مقدارهای enum.

## شمارش
| | پیش از تغییر | پس از تغییر |
|---|---|---|
| تعداد «پک» در `frontend/src` و `backend/app` (همه‌ی پسوندها) | ۴۰۳ بار در ۳۳۶ خط | ۴۴ بار در ۴۰ خط |

## وارسی (واقعاً اجرا شد)
| بررسی | نتیجه |
|---|---|
| `npx tsc --noEmit -p .` (frontend) | PASS (خروجی ۰) |
| `npx next build` | PASS (خروجی ۰؛ همه‌ی صفحه‌ها ساخته شد) |
| `python -m pytest -q` روی ۱۶ فایل تست مرتبط با پک، سفارش گروهی، کاتالوگ و commerce | PASS: ۱۷۷ قبول، ۳ رد شده (skip) |
| `git diff --check` | PASS |
| کل مجموعه‌ی تست بک‌اند | NOT_RUN (فقط تست‌های مرتبط اجرا شد) |
| بررسی سایت زنده | NOT_RUN (هنوز ادغام و منتشر نشده است) |

هیچ تستی متن قدیمی را بررسی نمی‌کرد. «پک آزمایشی» در تست‌ها و `e2e/fixture_stitch_customer.py` داده‌ی ساختگیِ تست است و تغییر نکرد.

## «پک»هایی که عمداً ماند و دلیل
| جا | دلیل |
|---|---|
| `frontend/src/lib/procurement/copilot.ts` (عبارت‌های منظم، UNIT_WORDS، `unit: "پک"`)؛ `frontend/src/components/packs/pack-intent.ts`؛ `AssistantClient.tsx` خط‌های ۳۰ و ۷۴ | این‌ها متنی را که کاربر تایپ می‌کند تحلیل می‌کنند. کاربر ممکن است هنوز «پک» بنویسد، پس شناختن این واژه باید بماند. «سبد» هم در همین الگوها شناخته می‌شود. |
| فهرست واحدها `UNITS` در `lib/procurement/draft.ts` و `business/BusinessApplication.tsx` | «پک» در این‌جا واحد اندازه‌گیری است (مثل بسته و کارتن) و در درخواست‌ها ذخیره می‌شود. عوض کردن آن مقدار داده‌ی ذخیره‌شده را تغییر می‌دهد. **تصمیم با مالک.** |
| `backend/app/services/catalog_structure_service.py` («پروموپک») | نام یک کالا و کلیدواژه‌ی دسته‌بندی است، نه مفهوم پک. |
| کامنت‌های کد (Header، HomeSections، PackStudio، assistantAccount) | به کاربر نمایش داده نمی‌شوند. |
| `backend/app/services/pack_catalog.py` | عنوان‌های پک‌های پایه است و تابع `apply` آن‌ها را مستقیم در جدول `packs` می‌نویسد. پس داده‌ی پایگاه داده است (پایین را ببینید). |

## داده‌های پایگاه داده که «پک» دارند (migration داده نوشته نشد؛ تصمیم با مالک)
1. **عنوان پک‌ها (`packs.title_fa` و `purpose_fa`)** که از `backend/app/services/pack_catalog.py` می‌آیند: «پک نوروز»، «پک شب یلدا»، «پک پذیرایی سازمانی»، «پک تجهیزات میز کار»، «پک پروتئین خانواده»، «پک صبحانه»، «پک عمده آشپزخانه و کترینگ»، «پک سفارشی سازمانی»، «پک روزمره خانواده»، «پک اقتصادی کوچک»، «پک ممتاز خانواده»، «پک دورهمی و دمنوش»، «پک جشن و مهمانی»، «پک آجیل سلامت»، «پک کباب و مهمانی»، «پک غذای دریایی»، «پک لوازم خانه نو»، «پک دانشجویی و دورکاری»، «پک تجهیز دفتر کوچک»، و توضیح «ساخت پک اختصاصی سازمان». این‌ها همان «پک روزمره خانواده» و «پک اقتصادی کوچک» هستند که در صفحه‌ی اصلی زنده دیده می‌شوند.
   پیشنهاد: مالک تأیید کند و بعد عنوان‌ها از پنل «مدیریت سبدهای آماده» ویرایش شوند (مثلاً «سبد آماده‌ی روزمره‌ی خانواده»)، یا در یک کار جداگانه و تأییدشده هم `pack_catalog.py` و هم ردیف‌های پایگاه داده عوض شوند.
2. **دسته‌ها و ویژگی‌ها** (`backend/migrations/0065_catalog_taxonomy_seed.sql` و نسخه‌ی PostgreSQL آن): دسته‌های «هدیه و پک‌های مناسبتی»، «پک‌های مناسبتی»، «پک یلدا»، «پک نوروز»، «پک رمضان» و «پک هدیه سازمانی»؛ ویژگی‌های «تعداد اقلام پک» و «اقلام داخل پک»؛ و تم «اندازه پک». («تتراپک» نوع بسته‌بندی است و نباید عوض شود.)
3. **عنوان‌هایی که کاربران و مدیران خودشان ساخته‌اند** (پیش‌نویس‌های ذخیره‌شده، کاتالوگ‌های فصلی) ممکن است «پک» داشته باشند. این‌ها بررسی نشد، چون پایگاه داده‌ی production فقط‌خواندنی هم باز نشد.

## مانده
- تصمیم مالک درباره‌ی موارد بالا (عنوان پک‌ها، دسته‌ها، واحد «پک»).
- ادغام PR و انتشار روی سایت، با دستور مالک.
- بعد از انتشار: بررسی سایت زنده، صفحه به صفحه.
- در صفحه‌های سازمان و مزایا (`StaffBenefits.tsx`، `GroupOrder.tsx`، `Benefits.tsx`) فقط متن تغییر کرد. اگر شاخه‌ی هم‌زمانِ صفحه‌های سازمان همین فایل‌ها را عوض کرده باشد، ممکن است هنگام ادغام تداخل پیش بیاید.

## قدم بعد
۱. مالک PR را ببیند و تأیید کند.
۲. ادغام در main، سپس انتشار با دستور مالک.
۳. اگر مالک تأیید کرد، کار جداگانه برای تغییر عنوان پک‌ها و دسته‌ها در پایگاه داده.

## فایل‌های تغییرکرده (تعداد «پک» پیش و پس)
| فایل | پیش | پس |
|---|---|---|
| `backend/app/api/v1/saved_pack_drafts.py` | 10 | 0 |
| `backend/app/services/bulk_order_service.py` | 1 | 0 |
| `backend/app/services/cart_service.py` | 4 | 0 |
| `backend/app/services/commerce_ops_service.py` | 8 | 0 |
| `backend/app/services/pack_catalog_archive_service.py` | 5 | 0 |
| `backend/app/services/pack_service.py` | 12 | 0 |
| `backend/app/services/staff_group_order_service.py` | 3 | 0 |
| `frontend/src/app/(personal)/account/packs/page.tsx` | 1 | 0 |
| `frontend/src/app/admin/launch/page.tsx` | 1 | 0 |
| `frontend/src/app/admin/packs/catalogs/page.tsx` | 1 | 0 |
| `frontend/src/app/admin/packs/page.tsx` | 2 | 0 |
| `frontend/src/app/assistant/AssistantClient.tsx` | 17 | 2 |
| `frontend/src/app/assistant/page.tsx` | 5 | 0 |
| `frontend/src/app/business/page.tsx` | 4 | 0 |
| `frontend/src/app/careers/page.tsx` | 1 | 0 |
| `frontend/src/app/layout.tsx` | 1 | 0 |
| `frontend/src/app/pack-builder/page.tsx` | 3 | 0 |
| `frontend/src/app/packs/[slug]/page.tsx` | 2 | 0 |
| `frontend/src/app/packs/catalogs/page.tsx` | 14 | 0 |
| `frontend/src/app/packs/compare/page.tsx` | 1 | 0 |
| `frontend/src/app/page.tsx` | 4 | 0 |
| `frontend/src/app/yalda/page.tsx` | 2 | 0 |
| `frontend/src/components/AdminCatalog.tsx` | 1 | 0 |
| `frontend/src/components/admin/AdminShell.tsx` | 1 | 0 |
| `frontend/src/components/admin/CommerceAdmin.tsx` | 7 | 0 |
| `frontend/src/components/admin/ImageReview.tsx` | 1 | 0 |
| `frontend/src/components/catalog/CatalogBrowser.tsx` | 3 | 0 |
| `frontend/src/components/home/BusinessHero.tsx` | 2 | 0 |
| `frontend/src/components/home/HomeSections.tsx` | 13 | 5 |
| `frontend/src/components/home/PackBuilder.tsx` | 1 | 0 |
| `frontend/src/components/home/PackBuilderInteractive.tsx` | 28 | 0 |
| `frontend/src/components/home/PackOrgRequest.tsx` | 2 | 0 |
| `frontend/src/components/layout/Header.tsx` | 2 | 1 |
| `frontend/src/components/packs/BudgetBuilder.tsx` | 15 | 0 |
| `frontend/src/components/packs/PackCard.tsx` | 1 | 0 |
| `frontend/src/components/packs/PackCustomizeDialog.tsx` | 8 | 0 |
| `frontend/src/components/packs/PackGridCard.tsx` | 2 | 0 |
| `frontend/src/components/packs/PackStudio.tsx` | 30 | 2 |
| `frontend/src/components/packs/PackSummaryPanel.tsx` | 12 | 0 |
| `frontend/src/components/packs/PackViews.tsx` | 16 | 0 |
| `frontend/src/components/packs/ProcurementServices.tsx` | 7 | 0 |
| `frontend/src/components/packs/SavedPacks.tsx` | 17 | 0 |
| `frontend/src/components/packs/StudioHero.tsx` | 11 | 0 |
| `frontend/src/components/packs/YaldaCatalog.tsx` | 9 | 0 |
| `frontend/src/components/procurement/Benefits.tsx` | 7 | 0 |
| `frontend/src/components/procurement/ExecutiveBoard.tsx` | 1 | 0 |
| `frontend/src/components/procurement/OrderComposer.tsx` | 4 | 0 |
| `frontend/src/components/stitch/club-help/LoyaltyPages.tsx` | 1 | 0 |
| `frontend/src/components/stitch/orgcat/AdminPackCatalogs.tsx` | 9 | 0 |
| `frontend/src/components/stitch/orgcat/CatalogFlipbook.tsx` | 12 | 0 |
| `frontend/src/components/stitch/orgcat/GroupOrder.tsx` | 6 | 0 |
| `frontend/src/components/stitch/search/SearchCatalog.tsx` | 2 | 0 |
| `frontend/src/components/stitch/staff-benefits/StaffBenefits.tsx` | 25 | 0 |
| `frontend/src/lib/assistant.ts` | 5 | 0 |
| `frontend/src/lib/content-types.ts` | 1 | 0 |
| `frontend/src/lib/procurement/copilot.ts` | 7 | 6 |
| `frontend/src/lib/procurement/draft.ts` | 3 | 1 |
| `frontend/src/lib/server-catalog.ts` | 2 | 0 |
