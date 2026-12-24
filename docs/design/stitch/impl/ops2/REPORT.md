# گزارش موج ۲ استیچ — تأمین‌کننده، مدیریت، غرفه و مرجوعی (ops2) — ۲۰۲۶-۱۱-۳۰

شاخه: `feat/stitch-w2-ops2-2026-11-30` (پایه `5bd5f4f`). فقط کد منبع؛ هیچ استقرار، سرور یا داده‌ای تغییر نکرد. Backend دست نخورد.

## نگاشت طرح ← صفحه
| طرح | مسیر | فایل‌ها | وضعیت |
|---|---|---|---|
| 71/72 پنل تأمین‌کننده | `/supplier` | `components/SupplierPanel.tsx` | ✅ منوی کناری (افقی در موبایل)، هیرو با وضعیت حساب، ۴ کارت شاخص، سفارش‌ها، RFQ، کالاها و قیمت، تسویه. همان APIها و اقدام‌ها |
| 67 تسویه (سمت تأمین‌کننده) | `/supplier` بخش «گردش مالی» | همان | ✅ از `/supplier/payables/summary` |
| 67 تسویه (سمت مدیر) | `/admin/settlements` | `components/admin/AdminSettlements.tsx` | ✅ + کارت‌های خلاصه از `/admin/suppliers/:id/payables/summary`؛ روال دونفره و ثبت شمارهٔ پیگیری بدون تغییر |
| 86 مرکز فرماندهی | `/admin` | `components/admin/AdminDashboard.tsx` | ✅ همان `/admin/dashboard`؛ صف رسیدگی به‌صورت جدول |
| 68 دفتر کل/خزانه | `/admin/reports` | `components/stitch/ops/AdminLedger.tsx` | 🟡 فقط `/admin/reports/overview` (وضعیت سفارش‌ها، درخواست سازمانی، جمع مبلغ اسناد به تفکیک ارز) |
| 93 غرفه/برند | `/shops/[slug]` | `app/shops/[slug]/page.tsx`، `components/stitch/shop/ShopBooth.tsx` | ✅ رندر سمت سرور |
| 77 مرجوعی | `/orders/[order_number]`، `/help/returns` | `components/OrderReturns.tsx`، `app/help/returns/page.tsx`، `HelpShell.tsx` (پراپ اختیاری `extra`) | ✅ همان API مرجوعی؛ روند واقعی وضعیت‌ها در راهنما |
| 78 امتیاز و نظر | صفحهٔ کالا | — | ⬜ پنهان ماند: Backend هیچ API نظر/امتیاز مشتری ندارد |

اجزای مشترک تازه: `components/stitch/ops/OpsUi.tsx` (هیرو، کارت شاخص، بخش، «به‌زودی»، جدول). رنگ‌ها از کلاس‌هایی است که حالت تاریک `globals.css` پوشش می‌دهد.

## بخش‌های پنهان یا «به‌زودی» (API ندارد؛ هیچ عدد نمونه نمایش داده نمی‌شود)
- 86: تفکیک فروش هاب استانی/نمودار ساعتی، غرفه‌داران برتر.
- 68: دفتر کل دوطرفه، تطبیق بانکی، مالیات/مودیان تجمیعی، اقساط وندایپی.
- 67: صورتحساب مودیان برای هر تسویه؛ «واریز فوری» تأمین‌کننده.
- 77: انتخاب شیوهٔ بازگشت وجه و زمان جمع‌آوری.
- 93: آمار رضایت/سفارش/زمان بارگیری، دنبال‌کردن غرفه، پیش‌فاکتور، تصویر کالا (API غرفه تصویر نمی‌دهد ← آیکون خنثی). `rating_x10` امتیاز داخلی مدیر است، نه نظر مشتری ← نمایش داده نمی‌شود.

## قیمت و سئو در `/shops/[slug]`
- قیمت فقط از `GET /api/v1/shops/:slug`؛ کوئری Backend (`seller_shop_service.public_shop`) پیشنهادها را به کانال **retail** محدود می‌کند، پس قیمت سازمانی/عمده نشت نمی‌کند. «بیشتر» هم از همین endpoint عمومی است.
- H1 واحد، معرفی و صفحهٔ اول کالاها در HTML سرور؛ title/description/canonical از `layout.tsx` (بدون تغییر)؛ JSON-LD نوع `Store` فقط با فیلدهای موجود؛ غرفهٔ ناموجود ← `notFound()` (۴۰۴ واقعی).

## QA
| بررسی | نتیجه |
|---|---|
| `npx tsc --noEmit -p .` (frontend) | PASS |
| `next build` با mock فونت | PASS (خروجی ۰؛ `/shops/[slug]` = ƒ داینامیک سرور) |
| `node --test tests/admin-closure.test.cjs` | PASS (۲۷/۲۷) |
| `git diff --check` | PASS |
| تست Backend | NOT_RUN (Backend تغییر نکرد) |
| بررسی بصری/اجرای واقعی با داده (مرورگر) | NOT_RUN — Backend/سرویس اجرا نشد |
