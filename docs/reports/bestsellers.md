# bestsellers — پرفروش‌ترین‌ها، ریدایرکت /products، جای نماد اینماد (2026-12-13)

شاخه: `feat/bestsellers` (پایه: origin/main a3a2ea3). وضعیت: کدنویسی + آزمون انجام شد؛ ادغام و استقرار انجام **نشده**.

## تغییرها
- **Backend** `backend/app/services/storefront_service.py`: `GET /api/v1/storefront/products?sort=bestselling`.
  مرتب‌سازی بر اساس جمع `order_items.quantity` فقط در سفارش‌های با وضعیت `paid`, `fulfilling`, `delivered`
  (`pending`، `cancelled`، `refunded` حساب نمی‌شوند). کالاهای بدون فروش حذف نمی‌شوند و بعد از فروش‌رفته‌ها به ترتیب
  ویترینی می‌آیند. پاسخ فقط یک فیلد تجمیعی `items_with_sales` (تعداد کارت‌های دارای فروش) دارد؛ عدد فروش هر کالا افشا نمی‌شود.
  **بدون migration.**
- **Frontend**
  - `HomeIranian.tsx`: ردیف «کالاهای منتخب» وقتی دست‌کم ۴ کالای خرده‌فروشی تصویردار فروش واقعی داشته باشند «پرفروش‌ترین‌ها»
    می‌شود (لینک `/search?sort=bestselling`) و فقط کالاهای فروش‌رفته را نشان می‌دهد؛ در غیر این صورت یا خطای API همان «کالاهای منتخب».
    (صفحهٔ اصلی محافظت‌شده است؛ این تغییر طبق دستور صریح مالک/ناظر.)
  - `SiteHeader.tsx`: هر سه لینک «پرفروش‌ترین‌ها» → `/search?sort=bestselling`.
  - `SearchCatalog.tsx` (صفحهٔ /search): گزینهٔ مرتب‌سازی «پرفروش‌ترین»؛ sort از URL مستقیم به API می‌رود.
  - `next.config.mjs`: ریدایرکت 301 از `/products` به `/search` (صفحهٔ `/products/[id]` دست نخورده).
  - `TrustBadges.tsx` (جدید) در نوار پایین `SiteFooter.tsx`: نماد رسمی اینماد (`trustseal.enamad.ir/?id=…&Code=…`) فقط وقتی
    `NEXT_PUBLIC_ENAMAD_ID` و `NEXT_PUBLIC_ENAMAD_CODE` (یا `NEXT_PUBLIC_ENAMAD_HTML`) تنظیم شده باشد؛ بدون مقدار هیچ چیز.
    از HTML فقط id و Code خوانده می‌شود و HTML خام تزریق نمی‌شود.

## آزمون‌ها
- PASS `cd backend && python -m unittest tests.test_storefront_bestselling tests.test_price_privacy tests.test_launch_policy tests.test_phase6_review_fixes tests.test_phase6_catalog_schema tests.test_org_price_privacy tests.test_product_management_e2e` → 52 tests OK.
  تست جدید: ترتیب فروش واقعی، نادیده‌گرفتن pending/cancelled/refunded، حذف‌نشدن کالای بی‌فروش، نبود عدد فروش در پاسخ، رد sort نامعتبر.
- PASS `npx tsc --noEmit -p .` (exit 0). PASS `next lint` روی فایل‌های تغییرکرده (exit 0؛ فقط هشدارهای قبلی).
- NOT_RUN: کل suite بک‌اند، next build، آزمون زنده روی سرور (استقرار نشده).

## تصمیم/اقدام مالک
- دو مقدار از پنل اینماد: **شناسه (id)** و **کد (Code)** نماد → `NEXT_PUBLIC_ENAMAD_ID` و `NEXT_PUBLIC_ENAMAD_CODE` در env فرانت،
  سپس build دوباره (متغیرهای NEXT_PUBLIC هنگام build جاسازی می‌شوند).
- آستانهٔ نمایش «پرفروش‌ترین‌ها» در صفحهٔ اصلی: ۴ کالا (قابل تغییر: `BEST_MIN`).
