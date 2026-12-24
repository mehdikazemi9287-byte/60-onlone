# موج ۳ — بخش seo — گزارش (2026-11-30)

- شاخه: `feat/stitch-w3-seo-2026-11-30` (از `release/2026-11-30-w2`)، HEAD پیش از کار: `26008aa`.
- مایگریشن: ندارد. بک‌اند: تغییر نکرد.
- گزارش فارسی آمادگی سئو برای مالک: `docs/launch/SEO-READINESS-2026-11-30-FA.md`.

## ۱. دامنهٔ A — پایهٔ سئو
| مورد | فایل‌ها |
|---|---|
| فهرست کالای `/category/[slug]` سمت سرور (صفحهٔ اول بدون فیلتر، مهمان = قیمت خرده) + ItemList؛ عنوان «خرید …»، توضیح، OG؛ fallback بدون H1 دوم | `app/category/[slug]/page.tsx`، `components/stitch/search/SearchCatalog.tsx` (prop `initial`؛ مهمان درخواست تکراری نمی‌زند؛ کاربر واردشده فهرست را بی‌اسکلتون نگه می‌دارد و دوباره می‌گیرد چون بک‌اند برای خریدار عمده نتیجهٔ دیگری می‌دهد)، `lib/server-catalog.ts` |
| `/category` سمت سرور + متادیتا/canonical | `app/category/page.tsx`، `components/catalog/CategoryIndex.tsx` (همان کد قبلی با `initialTree`) |
| `/packs/[slug]`: ۴۰۴ واقعی، متن سمت سرور، BreadcrumbList + ItemList | `app/packs/[slug]/page.tsx`، `components/packs/PackViews.tsx` (prop `initial`) |
| قالب عنوان «… \| شصت‌آنلاین» و حذف برند تکراری؛ Organization.logo؛ تگ Search Console از `NEXT_PUBLIC_GSC_VERIFICATION` | `app/layout.tsx`، `lib/seo.ts`، عنوان صفحه‌های عمومی/شخصی |
| noindex صفحه‌های خصوصی | `(personal)/layout.tsx`؛ `layout.tsx` تازهٔ بی‌ظاهر در `cart`، `checkout`، `login`، `register`، `join`، `sso`؛ `forgot-password`؛ سفارش‌های `business`/`benefits` |
| robots: مسیرهای خصوصی بیشتر | `app/robots.ts` |
| sitemap: canonical قوانین، راهنما فقط پس از انتشار، `/stores`، `/business`، حذف کالاهای `coming_soon` | `app/sitemap.ts` |
| ۳۰۱: `/terms`، `/privacy`، `/packs` | `next.config.mjs` (فایل صفحه‌ها حذف نشد) |
| CMS منتشرنشده = noindex + توضیح کوتاه اختصاصی | `lib/published-content.ts`، `app/help/*`، `components/content/LegalCmsPage.tsx` |
| توضیح متای کوتاه (کالا، غرفه، دستیار، سازمانی، غرفه‌ها)؛ canonical پک‌ساز و `/sell` | همان صفحه‌ها (`metaDescription`) |
| سرعت: یک درخواست بک‌اند برای متا + بدنه (React `cache`) | `serverTaxonomy`، `serverCategories`، `serverStorefrontProduct`، `serverPack`، `serverShop`، `publishedContent` |
| پیوند ورود، `/sell` و فرم سازمانی به نشانی canonical قوانین | فقط href در `app/login/page.tsx`، `app/sell/page.tsx`، `app/business/BusinessApplication.tsx` |

خانه: دست نخورد. پک‌ساز: فقط canonical در متادیتا. Header/Footer/globals.css/tailwind دست نخوردند.

## ۲. دامنهٔ B — یافته‌های موج ۱
- (۳) `lib/types.ts`: وضعیت سفارش `pending|paid|fulfilling|delivered|cancelled|refunded` (CHECK در 0001/0024)؛ availability + `coming_soon`؛ `allocation` با `reference` و `category_slugs` (`quote_service`). پیامد: برچسب `fulfilling`/`refunded` در `Badge.tsx`، `lib/commerce.ts`، `lib/assistantAccount.ts`؛ حذف cast در `OrderDetail.tsx` و `SearchProductCard.tsx`؛ `lib/api.ts` هم‌راستا.
- (۴) Nunito در `VambiShell`: فایل Nunito در node_modules نیست → پشتهٔ فونت سیستمی گرد (`"Nunito", ui-rounded, …`)، بدون وابستگی تازه. **`next build` بدون mock فونت PASS.** تفاوت ظاهری فقط واژهٔ «VAMBı» صفحهٔ وامبی.
- (۱) پراکسی `/api/v1/[...path]`: `x-shopping-mode` از قبل (کامیت `5530c33`) فرستاده می‌شد؛ مستند شد. ایمنی فقط‌خواندنی بدون تغییر. روی سرور باید بررسی شود nginx مسیر `/api` را مستقیم به Flask می‌دهد.

## ۳. QA
| بررسی | نتیجه |
|---|---|
| `cd frontend && npx tsc --noEmit -p .` | PASS (پس از آخرین ویرایش کد) |
| `npx next build` بدون `NEXT_FONT_GOOGLE_MOCKED_RESPONSES` | PASS (exit 0، بدون اینترنت) |
| build با `NEXT_PUBLIC_GSC_VERIFICATION=QA-TEST-TOKEN-not-real` (dist جدا) | PASS — تگ در `/`، `/category/laptop`، `/help/faq`؛ build عادی بدون تگ |
| خزش HTML سرور، ۴۸ صفحه (`next start` + Flask محلی، SQLite موقت `/tmp/seo-qa`، `COMMERCE_TEST_MODE=1`) | PASS — هر صفحهٔ عمومی: ۱ H1، عنوان یکتا، توضیح ≤۱۶۰، canonical؛ ۰ تصویر بی‌alt؛ ۰ پیوند داخلی شکسته؛ JSON-LD معتبر |
| ۴۰۴ / ۳۰۱ | PASS — `/packs/x` ۴۰۴ (قبلاً ۲۰۰)؛ `/terms`، `/privacy`، `/packs` ۳۰۱ |
| HTML اول `/category/laptop` | PASS — پیوند کالاها در HTML سرور؛ مهمان در مرورگر فهرست را دوباره نمی‌گیرد؛ `?sort=name` طبق معمول در مرورگر |
| شمار درخواست بک‌اند (پراکسی شمارنده) | دسته: ۸→۵ در بار کامل؛ کالا ۲→۱؛ راهنما ۲→۱ |
| مقایسهٔ پیکسلی خانه قبل/بعد (۱۴۴۰ و ۳۹۰) | PASS — یکسان. `home-before-*.png`، `home-after-*.png` |
| مقایسهٔ پیکسلی `/category/laptop` و `/category` (۱۴۴۰ و ۳۹۰) | PASS — یکسان |
| کالا و `/help/faq` در ۱۴۴۰ | فقط دکمهٔ «نصب اپ» PWA (وابسته به زمان رویداد مرورگر، بی‌ربط به این تغییر) |
| تست‌های بک‌اند | NOT_RUN — بک‌اند تغییر نکرد |
| دادهٔ واقعی تولید | NOT_RUN — دسترسی نیست |
| کاربر واردشدهٔ عمده در دسته | NOT_RUN (منطق کد: مثل قبل دوباره می‌گیرد) |

دادهٔ آزمون: seed پروژه + اتصال آزمایشی ۱۴ کالا به master با `provenance='test'` فقط در `/tmp/seo-qa/db.sqlite`؛ اسکریپت‌ها در `/tmp/seo-qa-scripts` (کامیت نشد). عکس‌های کالا/دسته روی همین دادهٔ ساختگی‌اند.

## ۴. باقی‌مانده
بخش ۵ و ۶ `docs/launch/SEO-READINESS-2026-11-30-FA.md`: `/sell` سمت سرور، صفحه‌بندی دسته با پیوند، وامبی، فوتر، کد Search Console، انتشار متن‌های CMS.
