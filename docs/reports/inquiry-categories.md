# کالای استعلامی برای موبایل و کالای دیجیتال (inquiry-categories) — ۲۰۲۶-۱۲-۱۳

دستور مالک: «موبایل و کالای دیجیتال فعلاً باید استعلامی باشد.»

## تغییرها
- `backend/app/services/inquiry_category_policy.py` (جدید): تنظیم `INQUIRY_ONLY_CATEGORY_SLUGS` (env یا Flask config).
  - تنظیم‌نشده = پیش‌فرض `dept-digital,digital,mobile,laptop,tablet` با همهٔ زیرشاخه‌ها (دستهٔ مؤثر = دستهٔ family، وگرنه products.category_id).
  - `off`/`none` = خاموش. فهرست slug = همان زیرشاخه‌ها. توکن نامعتبر نادیده؛ اگر هیچ توکن معتبری نماند پیش‌فرض اعمال می‌شود (به سمت استعلام، نه فروش باز).
- `sale_eligibility.eligible_offer_conn` برای کالای استعلامی `None` می‌دهد؛ `require_sale_eligible` خطای 409 با کد `inquiry_only` و پیام «این کالا استعلامی است؛ …» می‌دهد → افزودن به سبد، خواندن/پیش‌فاکتور checkout، پک، خرید دوره‌ای و API قدیمی کاتالوگ همه یکسان رد/بی‌قیمت می‌شوند.
- `storefront_service`: availability = `quote` (بی‌قیمت)، `list_price_map` قیمت فهرست نمی‌دهد، `offers_for` هیچ قیمتی (خرده، عمده، قراردادی، tiers، با مالیات) برای هیچ بیننده‌ای نمی‌دهد و `inquiry_only: true`؛ صفحهٔ کالا `cta=request_quote`، `sale_blocker=inquiry_only`. کارت: `purchasable=false`، `inquiry_only=true`، `price_minor/list_price_minor=null`.
- `org_order_service.assert_offer_sellable`: خرید سازمانی با قیمت فهرست (`check_price=True`) رد می‌شود (`inquiry_only`)؛ تبدیل پیش‌فاکتور برندهٔ استعلام (RFQ، `check_price=False`) و تبدیل پیش‌سفارش بیعانه‌دار مجاز می‌ماند (این خودِ مسیر استعلام است).
- `cashier_service`: دلیل `inquiry_only` در buy box/quote.
- فرانت: فقط برچسب فارسی `inquiry_only` در `SALE_BLOCKER_FA` (`frontend/src/lib/storefront.ts`). دکمهٔ «استعلام قیمت» موجود چون قیمت null است خودبه‌خود نمایش داده می‌شود. صفحهٔ اصلی و PackBuilder دست نخورد.
- دادهٔ DB هیچ تغییری نمی‌کند؛ با `off` یا حذف slug فروش فوراً برمی‌گردد. migration ندارد.

## پک‌ها
- قلم استعلامی در پک: `available=false`، بی‌قیمت.
- اگر قلم «الزامی» باشد: کل پک `quote_only` می‌شود، قیمت کل ندارد و افزودن پک به سبد با `pack_not_sellable` رد می‌شود (محافظه‌کارانه).
- اگر قلم «اختیاری» باشد: از جمع پک کنار می‌رود و هنگام افزودن پک به سبد اضافه نمی‌شود.

## تست‌ها
- `tests/test_inquiry_category_policy.py` (۵ تست جدید): PASS — پیش‌فرض/off/توکن بد؛ رد سبد با پیام فارسی؛ DB دست‌نخورده و off فروش را برمی‌گرداند؛ سطر قبلی سبد در checkout/quote رد می‌شود؛ storefront هیچ قیمتی نمی‌دهد (عمومی و staff).
- ۲۰ ماژول مرتبط (cart, catalog_api, storefront, pack_*, cashier, org_orders, checkout, recurring, vambi, launch, price_entitlement, sale_category): ۱۶۷ تست → PASS پس از افزودن `INQUIRY_ONLY_CATEGORY_SLUGS=off` به setUp دو کلاس قدیمی (`test_cart_api`, `test_catalog_api`) که fixture بذری‌شان لپ‌تاپ/دیجیتال است.
- کل suite: NOT_RUN کامل (بیش از ۱۰ دقیقه؛ timeout).
- فرانت: `tsc --noEmit` PASS، `eslint src/lib/storefront.ts` PASS.

## تصمیم‌های باز مالک
1. فید وامبی (`vambi_feed_service`) هنوز قیمت کالاهای دیجیتال را می‌دهد (این کار فقط storefront شصت‌آنلاین بود). آیا آنجا هم استعلامی شود؟
2. سبد مشتری‌ای که از قبل کالای دیجیتال دارد: خواندن سبد با 409 `inquiry_only` خطا می‌دهد (همان رفتار موجود قفل دسته‌ها)؛ مشتری باید آن قلم را حذف کند. اگر حذف خودکار/نمایش ملایم‌تر لازم است، کار جدا.
3. آیا فهرست پیش‌فرض دسته‌ها (dept-digital, digital, mobile, laptop, tablet) درست است یا «network» (شبکه) هم باید استعلامی باشد؟ (زیر dept-digital است، پس الان استعلامی است.)
