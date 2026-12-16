# درگاه اینجاست و وامی‌پی — ۶۰آنلاین (2026-12-13)

شاخه: `feat/gateways-injast-vamipay` (پایه: origin/main 4c91c3b). وضعیت: **BLOCKED (قرارداد/مستند پذیرنده)** — کد آماده و پشت پرچم خاموش.

## یافته‌ی مستندات
با جست‌وجوی وب، هیچ مستند **رسمی و عمومی** API پذیرنده برای «اینجاست» (Injast) یا «وامی‌پی» (Vamipay) پیدا نشد
(نتایج فقط بلاگ زرین‌پال/رده و منابع غیررسمی بودند). پس طبق دستور، آداپتر روی رابط مشترک موجود ساخته شد و
نام فیلدهای واقعی پس از دریافت مستند قرارداد در `FIELD_MAPS` نگاشت می‌شود.

## تغییرها
- `backend/app/adapters/payment/external_credit.py`: دو ارائه‌دهنده‌ی جدید `injast` («پرداخت با اینجاست») و
  `vamipay` («پرداخت اقساطی با وامی‌پی») روی همان قرارداد ریدایرکتی موجود (init → ریدایرکت → callback →
  verify مبلغ دقیق سرور‌به‌سرور → سفارش؛ مغایرت/رد = cancel و بدون سفارش؛ refund از طریق `refund()`).
  پرچم جدا: `INJAST_ENABLED` / `VAMIPAY_ENABLED` (پیش‌فرض خاموش) + هر سه مقدار `*_API_BASE` (فقط https)،
  `*_MERCHANT_ID`، `*_API_KEY`. فهرست‌شدن در `EXTERNAL_CREDIT_PROVIDERS` به‌تنهایی روشنشان نمی‌کند.
- `backend/app/api/v1/orders.py`: در payment-options فقط وقتی پیکربندی کامل است نشان داده می‌شوند، با `modes: ["personal"]`.
- `backend/app/services/checkout_service.py`: در حالت غیرشخصی با کد `provider_not_in_mode` (422) رد می‌شوند.
- `frontend/src/app/checkout/page.tsx`: گزینه‌هایی که `modes` دارند فقط در همان حالت خرید نمایش داده می‌شوند.
- ثبت در دفتر کل (double-entry)، idempotency و ضد replay از مسیر موجود checkout استفاده می‌کنند (کد تازه‌ای لازم نشد).
- فایل‌های ونداپی و `gateway_refund_service.py` دست نخوردند.

## migration
هیچ. (main تا 0097 دارد؛ توجه: شاخه‌ی discount-codes هم 0097 ساخته که با 0097 main تداخل دارد — مربوط به این شاخه نیست.)

## تست‌ها
- `tests/test_injast_vamipay.py` (۷ تست، سرور ساختگی فقط در تست): PASS — پرچم خاموش/جدا، پیکربندی ناقص یا http،
  نمایش گزینه و برچسب، جریان کامل + تراز دفتر کل + replay + Idempotency-Key، رد، مغایرت مبلغ با cancel، رد حالت staff.
- تست‌های نزدیک (external_credit، checkout، vandapay): ۶۴ تست PASS.
- مجموعه‌ی کامل backend: NOT_RUN کامل — پس از ۲۵ دقیقه (بار هم‌زمان عامل‌های دیگر) به سقف زمان رسید؛ تا آن لحظه هیچ FAIL/ERROR ثبت نشد.
- فرانت: `tsc --noEmit` PASS، eslint روی checkout/page.tsx PASS.

## چیزهایی که مالک باید از اینجاست و وامی‌پی بگیرد (BLOCKED)
1. قرارداد پذیرندگی آنلاین + مستند API پذیرنده (نسخه‌ی رسمی).
2. نشانی API (محیط تست/sandbox و محیط اصلی، https).
3. شناسه‌ی پذیرنده (merchant id / terminal id).
4. کلید/توکن API و روش احراز هویت (Bearer، امضا، ...).
5. ثبت آدرس بازگشت: `https://<دامنه>/api/v1/payments/injast/callback` و `.../payments/vamipay/callback` (GET و POST پشتیبانی می‌شود).
6. نام فیلدها و وضعیت‌ها در پاسخ verify، API لغو/برگشت (cancel/refund)، کارمزد (وامی‌پی طبق سوابق ۱.۵٪)، سقف/کف مبلغ.
7. IP سرور برای whitelist در صورت نیاز.
پس از دریافت: نگاشت فیلدها در `FIELD_MAPS`، تست با sandbox، سپس روشن‌کردن پرچم با تأیید مالک.

## تصمیم‌های باز مالک
- آیا این دو فقط برای خرید شخصی بمانند؟ (فعلاً بله.)
- برگشت وجه خودکار از پنل مرجوعی: فعلاً فقط ونداپی؛ برای این دو بعد از مستند.
