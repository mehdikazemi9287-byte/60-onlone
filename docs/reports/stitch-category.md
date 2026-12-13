# Stitch _16 — دسته‌بندی کالاها (feat/stitch-category, 2026-12-13)

## فایل‌ها
- جدید: `frontend/src/components/stitch/category/CategoryBrowser.tsx` (ظاهر Stitch _16)
- تغییر: `frontend/src/app/category/page.tsx` — فقط import از CategoryIndex به CategoryBrowser؛ متادیتا/canonical دست‌نخورده.
- حفظ‌شده (حذف نشده): `frontend/src/components/catalog/CategoryIndex.tsx`
- `/category/[slug]` تغییر نکرد: از قبل با `stitch/search/SearchCatalog` (Stitch 74/75) و فیلتر/مرتب‌سازی واقعی API رندر می‌شود؛ H1، canonical، JSON-LD همان است.

## داده
- واقعی (API taxonomy): نام دسته‌ها، تعداد کالا، زیرشاخه‌ها و زیرزیرشاخه‌ها، `image_url` دسته (اگر نبود آیکن دسته، نه عکس ساختگی).
- حذف‌شده از نمونه‌ی استیچ (داده‌ی واقعی ندارد): «جشنواره یلدا»، «ارسال ۶۰دقیقه‌ای و تضمین اصالت»، اعداد نمونه.
- بنر پک‌ها به `/packs` (مسیر موجود) با متن عمومی؛ «همه‌ی کالاها» به `/search`.
- هیچ فیلتر/مرتب‌سازی جدیدی اضافه نشد.

## بررسی
- `npx tsc --noEmit -p .` = PASS (بدون خطا)
- `npx next lint --file` (دو فایل) = PASS
- next build / بررسی بصری با API زنده = NOT_RUN (طبق دستور؛ API در دسترس نبود)

## ایده‌ها برای مالک
1. پرکردن `image_url` برای همه‌ی دسته‌ها در پنل تا کارت‌ها عکس واقعی داشته باشند.
2. توضیح کوتاه هر دسته در API (برای زیر عنوان دسته و متای سئو).
3. پک‌های مرتبط با هر دسته (اگر API بدهد) در پنل دسته.
4. ماندن دسته‌ی انتخاب‌شده در URL (`?c=`) برای اشتراک‌گذاری.
5. صفحه‌ی ثابت `/products` یا ریدایرکت 301 به `/search`.
