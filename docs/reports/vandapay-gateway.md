# درگاه ونداپی روی ۶۰آنلاین — گزارش (۲۰۲۶-۱۲-۱۳)

شاخه: `feat/vandapay-gateway` (مبنا: origin/main `b2a5c57`). merge/deploy انجام نشده.

## وضعیت مسیر کامل پیش از این کار
| مرحله | وضعیت قبلی |
| --- | --- |
| انتخاب ونداپی در checkout (فقط وقتی env تنظیم است) | کامل |
| ساخت intent و ریدایرکت (مبلغ ریال، کلید تکرار ثابت، items) | کامل |
| بازگشت مرورگر + وب‌هوک امضادار (بازخوانی سرور‌به‌سرور، حذف تکراری) | کامل |
| ثبت در دفتر کل | **ناقص**: پول ونداپی در `1010` درگاه کارت قاطی می‌شد؛ پول آزمایشی هم همان‌جا |
| برگشت وجه مرجوعی از ونداپی | کامل در وضعیت، **بدون سند دفتر کل** |
| برگشت وجه لغو سفارش (`mark_refund_paid`) | همیشه از `1010` بستانکار می‌شد |
| برچسب «آزمایشی» در checkout | **نبود** |
| درگاه آزمایشی همیشگی برای مالک روی سایت | **نبود** (کلید تست روی production کلاً رد می‌شد) |

## تغییرها
- `ledger_service`: حساب‌های `1011` واسط ونداپی، `1012` واسط ونداپی آزمایشی، `4090` برگشت از فروش؛ `cash_clearing_account()` و `order_clearing_account()`.
- `checkout_service` و `org_order_service.finalize_paid`: سهم ونداپی به 1011/1012؛ درگاه‌های دیگر بدون تغییر روی 1010.
- `order_cancellation_service.mark_refund_paid`: بستانکار همان حساب واسط فروش.
- `gateway_refund_service`: سند `return-refund:<id>` (بدهکار 4090، بستانکار 1011/1012)، یک‌بار، هم مسیر مستقیم هم وب‌هوک.
- آداپتور: `VANDAPAY_TEST_USER_IDS` (فهرست مجاز) و حالت `sandbox_only` (کلید تست روی production): پرداخت آزمایشی تا آخر می‌رود، برگشت داده می‌شود، رزرو آزاد، **بدون سفارش و بدون سند**؛ audit `payment.vandapay_test_ok`؛ پیام «پرداخت آزمایشی ونداپی موفق بود…». سهم نقدی سازمانی در این حالت بسته است.
- `GET /checkout/payment-options`: `mode` و برچسب «(آزمایشی)»؛ با فهرست مجاز فقط به همان کاربران (توکن اختیاری).
- checkout: کاربر خارج از فهرست مجاز ← `payment_provider_unavailable`.
- فرانت `checkout/page.tsx`: نشان «آزمایشی»، ارسال توکن به payment-options، پیام `test_payment_ok`.

## Migration
ندارد. حساب‌های تازه با `ensure_accounts` (INSERT OR IGNORE) در اولین ثبت ساخته می‌شوند.

## آزمون‌ها
- `tests.test_vandapay` + `tests.test_vandapay_federated`: 65 — PASS (۶ آزمون تازه؛ یک assertion آزمون قدیمی برای برچسب آزمایشی به‌روز شد)
- checkout, external_credit, ledger, ledger_integer_boundary, payment_mode_reporting, split_payment, vat_shipping, w3_ledger, finance_exports/formats: 119 — PASS
- organizations, phase1_shops, phase3_org_orders, personal_wallet: 72 — PASS؛ p1_batch1 (لغو/بازپرداخت): 23 — PASS
- `npx tsc --noEmit` PASS؛ eslint فایل checkout PASS
- PostgreSQL migration tests: NOT_RUN (DATABASE_URL نیست؛ migration هم ندارد)
- کل suite: NOT_RUN

## متغیرهای محیطی (روی سرور، نه در مخزن)
| متغیر | چه کسی می‌دهد |
| --- | --- |
| `VANDAPAY_SECRET_KEY` (`sk_test_…` اکنون، بعداً `sk_live_…`) | پنل پذیرندهٔ سرور ونداپی |
| `VANDAPAY_WEBHOOK_SECRET` | پنل پذیرندهٔ ونداپی (پس از ثبت `https://<site>/api/v1/payments/vandapay/webhook`) |
| `VANDAPAY_API_BASE` | نشانی https سرور آزمایشی ونداپی (پیش‌فرض `https://api.vandapay.ir/api/v1`) |
| `VANDAPAY_TEST_USER_IDS` | شناسهٔ کاربری مالک روی ۶۰آنلاین |
| `PUBLIC_BASE_URL` | نشانی https سایت (احتمالاً موجود) |
| اختیاری: `VANDAPAY_ENABLED`، `VANDAPAY_CATEGORY_MAP`، `VANDAPAY_ORDER_CATEGORY`، `VANDAPAY_DEFAULT_ITEM_CATEGORY`، `VANDAPAY_ORG_CASH_ENABLED` | مالک |

## باز / نیازمند مالک
1. مخزن `vandapay` در این نشست دسترسی نداشت (BLOCKED)؛ قرارداد API از آداپتور و بردارهای امضای موجود گرفته شد. نشانی سرور آزمایشی ونداپی و کلید `sk_test_` لازم است.
2. حسابدار: سند مرجوعی ونداپی کل مبلغ را به 4090 می‌برد؛ اصلاح VAT/حمل مرجوعی تصمیم مالی است. مرجوعی‌های غیرونداپی هنوز سند دفتر کل ندارند (پیش از این هم نداشتند).
3. سفارش‌های قبلی ونداپی (اگر بوده) در 1010 مانده‌اند؛ چیزی جابه‌جا نشد.
4. فعال‌سازی روی سرور و deploy با تأیید مالک.
