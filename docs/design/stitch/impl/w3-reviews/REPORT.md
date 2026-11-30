# گزارش موج ۳ استیچ — امتیاز و نظر خریداران (reviews) — ۲۰۲۶-۱۱-۳۰

شاخه: `feat/stitch-w3-reviews-2026-11-30` (پایه `26008aa` = `release/2026-11-30-w2`). مهاجرت: **0087**.
هیچ استقرار، دسترسی به سرور یا دادهٔ واقعی‌ای در کار نبود. فقط کد منبع و تست.

## خلاصه
طرح ۷۸ («ثبت نظر و تجربه خرید») حالا Backend واقعی دارد: جدول نظر، قاعدهٔ «فقط خریدار تحویل‌گرفته»، صف بررسی مدیر با ثبت در لاگ ممیزی، و نمایش عمومی فقط نظرهای تأییدشده با میانگین و نمودار توزیع.

## Backend
| بخش | فایل |
|---|---|
| مهاجرت افزایشی (فقط یک جدول + دو ایندکس) | `backend/migrations/0087_product_reviews.sql` + همزاد PostgreSQL `backend/migrations_postgresql/0087_product_reviews.sql` (با `scripts/sqlite_to_pg_migration.py`) |
| سرویس | `backend/app/services/product_review_service.py` |
| API | `backend/app/api/v1/reviews.py` (ثبت در `app/main.py`) |
| تست | `backend/tests/test_w3_reviews.py` (۹ تست) |

جدول `product_reviews`: کالا، کاربر، ردیف سفارش مبنا (`order_item_id`)، امتیاز ۱ تا ۵، عنوان، متن، وضعیت `pending/approved/rejected`، دلیل رد، مدیر بررسی‌کننده، زمان بررسی، `edit_count`، زمان ایجاد/ویرایش؛ `UNIQUE(user_id, product_id)`.

### APIها
| مسیر | دسترسی | کار |
|---|---|---|
| `GET /api/v1/products/<slug>/reviews?page&page_size&sort` | عمومی | فقط نظرهای تأییدشده؛ نویسنده = نام کوچک + حرف اول نام خانوادگی (اگر نام رقم یا @ داشت ← «خریدار»)؛ بدون شناسه کاربر/سفارش/ایمیل/تلفن؛ صفحه‌بندی (حداکثر ۵۰)؛ `summary` = تعداد، میانگین (گرد به یک رقم با حساب صحیح)، هیستوگرام ۱ تا ۵ فقط از تأییدشده‌ها. کالای نامعتبر ← ۴۰۴ |
| `GET /api/v1/me/reviews` | واردشده | نظرهای من با وضعیت و دلیل رد |
| `GET /api/v1/me/reviews/reviewable?order_number=` | واردشده | ردیف‌های **تحویل‌شدهٔ** سفارش‌های خود کاربر، یکی برای هر کالا |
| `GET /api/v1/me/reviews/<product_id>` | واردشده | واجد شرایط بودن + نظر فعلی |
| `PUT /api/v1/me/reviews/<product_id>` | واردشده | ثبت/ویرایش؛ هر تغییر ← `pending`؛ ارسال تکراری یکسان بدون تغییر (۲۰۰، `changed:false`) |
| `GET /api/v1/admin/reviews?status=` | فقط `admin` (+`assert_admin`) | صف بررسی با شمارش هر وضعیت |
| `POST /api/v1/admin/reviews/<id>/moderate` | فقط `admin` | `approve`/`reject` (رد با دلیل ۳ تا ۳۰۰ نویسه)؛ مدیر باید `edit_count` دیده‌شده را بفرستد؛ اگر مشتری در این فاصله ویرایش کرده باشد ← ۴۰۹ `review_changed` (متن دیده‌نشده هرگز تأیید نمی‌شود) |

### قواعد
- «تحویل‌شده» = محمولهٔ آن ردیف (`fulfillment_orders.status='delivered'`) یا کل سفارش `delivered`؛ سفارش لغو/بازپرداخت‌شده واجد شرایط نیست.
- همهٔ خواندن‌ها با `user_id` کاربر جاری محدودند؛ نظر دیگران قابل‌دسترسی نیست.
- محدودیت سوءاستفاده: عنوان ≤ ۱۲۰، متن ۱۰ تا ۲۰۰۰ نویسه؛ لینک و شمارهٔ موبایل در متن رد می‌شود؛ حداکثر ۵ ثبت/ویرایش در ساعت و ۲۰ در روز برای هر کاربر (شمارش از لاگ ممیزی append-only) ← ۴۲۹. ارقام عربی به فارسی و ي/ك به ی/ک یکسان می‌شوند (حذف نمی‌شوند)؛ امتیاز «۴»/«٤» پذیرفته می‌شود.
- لاگ ممیزی: `product_review.submitted`، `product_review.approved`، `product_review.rejected` با IP.
- `products.rating_x10` (امتیاز داخلی مدیر) هیچ‌جا استفاده یا نمایش داده نمی‌شود.

## Frontend
| مسیر | طرح | فایل‌ها |
|---|---|---|
| `/products/[id]` بخش «نظرات خریداران» | ۷۸ (خلاصهٔ امتیاز + نمودار توزیع + فهرست + ورود به نوشتن) | `components/stitch/reviews/ProductReviews.tsx`، `ReviewBits.tsx`، `lib/reviews.ts`؛ `app/products/[id]/page.tsx` (رندر سمت سرور صفحهٔ اول نظرها + JSON-LD)؛ `ProductDetail.tsx` (فقط پراپ `reviews` و جای آن) |
| `/orders/[order_number]` کارت «نظر بدهید» | ۷۸ | `components/stitch/reviews/OrderReviewEntry.tsx` + یک خط در `components/stitch/account/OrderDetail.tsx`؛ فقط وقتی Backend ردیف تحویل‌شده گزارش دهد |
| `/orders/[order_number]/review` (تازه، noindex) | ۷۸ کامل: مسیر صفحه، نوار هیرو، ستون اقلام سفارش (انتخاب کالا، وضعیت نظر، تاریخ تحویل)، کارت «ضمانت صداقت بازخورد»، سربرگ «در حال نظردهی برای» با میانگین عمومی، امتیاز، متن، نمایش نام، دکمه‌ها | `app/(personal)/orders/[order_number]/review/page.tsx`، `components/stitch/reviews/OrderReviewForm.tsx` |
| `/admin/reviews` (تازه) | پنل بررسی با OpsUi | `app/admin/reviews/page.tsx`، `components/stitch/reviews/AdminReviews.tsx`؛ یک آیتم منو در `AdminShell.tsx` (فقط مدیر ارشد؛ برای نقش‌های کارکنان باز نشده) |

سئو صفحهٔ کالا: متن نظرها و خلاصه در HTML سرور؛ `aggregateRating` و `review` در JSON-LD **فقط وقتی حداقل یک نظر تأییدشده** هست و مستقیم از `summary` Backend. بدون نظر ← حالت خالی صادقانه («هنوز نظری منتشر نشده است») و بدون امتیاز. اگر Backend در دسترس نباشد، بخش همین را می‌گوید و مرورگر یک بار دوباره تلاش می‌کند. H1، title و canonical صفحه تغییر نکرد.

## تفاوت با استیچ ۷۸ و عناصر پنهان (API/مدل ندارد — هیچ عدد ساختگی نمایش داده نمی‌شود)
- پاداش «۵۰ سکه ۶۰coin» و «موجودی فعلی سکه»: پاداش نظر در Backend وجود ندارد ← حذف؛ جای آن توضیح واقعی بررسی کارشناس.
- چهار معیار جداگانه (کیفیت، بسته‌بندی، تطابق، ارزش خرید): مدل فقط یک امتیاز کلی ۱ تا ۵ دارد (طبق دامنهٔ کار) ← یک ردیف ستاره.
- برچسب‌های سریع نقاط قوت/ضعف: ندارد ← پنهان.
- بارگذاری عکس/ویدیو: API رسانهٔ مشتری ندارد ← پنهان.
- کلید «ثبت نظر به‌صورت ناشناس»: نام عمومی همیشه کوتاه است ← به‌جای کلید، توضیح ثابت «نمایش نام شما».
- «ذخیرهٔ پیش‌نویس» و «شیوهٔ ارسال»: ندارد ← پنهان (تاریخ تحویل واقعی از `delivered_at` نمایش داده می‌شود).
- رنگ هیرو: سرمه‌ای مگامارکت به‌جای آبی استیچ (زبان تصویری سایت).
- صفحهٔ کالای «خانواده»: نظرها برای همان SKU انتخاب‌شده (slug نهایی) است، نه جمع همهٔ گونه‌ها.

## QA
| بررسی | نتیجه |
|---|---|
| `cd backend && python3 -m pytest -q tests/test_w3_reviews.py` | PASS (۹/۹) |
| `pytest tests/test_app_wiring.py test_pg_migration_parity.py test_security.py test_consumer_rights.py test_health_build_sha.py test_p1_batch1.py test_catalog_api.py test_phase8_postgresql_migrations.py` | PASS (۸۸، ۱ skip) |
| کل مجموعهٔ تست Backend | NOT_RUN کامل — پس از حدود ۳۰ دقیقه فقط حدود ۱۳٪ اجرا شده بود (بدون هیچ شکست تا آن نقطه)؛ چون از ۱۰ دقیقه بیشتر بود متوقف شد |
| `cd frontend && npx tsc --noEmit -p .` | PASS |
| `npx next build` (با mock موقت فونت Google در /tmp؛ commit نشده) | PASS — `/admin/reviews` (○)، `/orders/[order_number]/review` (ƒ)، `/products/[id]` (ƒ) |
| `node --test tests/*.cjs` (frontend) | PASS (۲۷/۲۷) |
| `git diff --check` | PASS |
| بررسی بصری با داده | PASS محلی: Flask روی SQLite دورریختنی `/tmp` با کاربران/سفارش‌ها/نظرهای **ساختگی آزمایشی** («نمونه‌الف آزمایشی» و…، کالای seed با master آزمایشی)، `next start` روی ۳۱۰۰، اسکرین‌شات با Chrome headless از طریق CDP. هیچ‌کدام commit یا روی سرور نرفت. HTML سرور `aggregateRating` (۴٫۵ از ۲ نظر) را داشت |
| آزمون روی PostgreSQL واقعی | NOT_RUN (همزاد مهاجرت با تست parity بررسی شد) |

## اسکرین‌شات‌ها (همین پوشه؛ دادهٔ آزمایشی ساختگی)
- `product-reviews-desktop.png` / `product-reviews-mobile.png` — بخش نظرات صفحهٔ کالا (۲ نظر تأییدشده)
- `product-empty-desktop.png` — کالای بدون نظر تأییدشده (حالت خالی)
- `order-entry-desktop.png` / `order-entry-mobile.png` — کارت «نظر بدهید» در جزئیات سفارش تحویل‌شده
- `order-review-desktop.png` / `order-review-mobile.png` — صفحهٔ ۷۸
- `admin-reviews-desktop.png` / `admin-reviews-mobile.png` — صف بررسی مدیر

## باقی‌مانده / گام بعد
- اجرای کامل مجموعهٔ تست Backend روی سرور پروژه و اجرای مهاجرت 0087 (نیاز به تأیید مالک برای استقرار).
- اعلان به مشتری پس از تأیید/رد نظر — انجام نشد.
- اگر مالک بخواهد: پاداش ۶۰coin برای نظر تأییدشده، معیارهای چندگانه، برچسب‌ها و عکس مشتری — هرکدام API و تصمیم کسب‌وکاری لازم دارد.
- در صورت نیاز، باز کردن `/admin/reviews` برای نقش کارکنان «پشتیبانی» یا «محتوا» در `core/staff_access.py` (فعلاً فقط مدیر ارشد).
