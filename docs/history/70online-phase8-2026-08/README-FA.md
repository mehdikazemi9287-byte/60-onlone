# بایگانی «۷۰ آنلاین» فاز ۷ و ۸ (مرداد ۱۴۰۵ / اوت ۲۰۲۶) — چه بود و چه از آن برداشتیم

بررسی: ۸ آذر ۱۴۰۵ (2026-11-29). منبع: سه فایلی که مالک فرستاد:

| فایل | تاریخ فایل‌ها | محتوا | نتیجهٔ بررسی |
|---|---|---|---|
| `70onlinephase8FINALACCEPTED.zip` | ۱۷–۱۹ مرداد (8–9 اوت 2026) | کل مخزن «70online» فاز ۸ (سخت‌سازی تولید): بک‌اند Flask + مهاجرت ۰۰۰۱ تا ۰۰۲۲ + ۸۶ فایل تست + فرانت قدیمی + ۱۳ سند عملیاتی + CI | **کد آن کامل در مخزن فعلی هست** (هر سرویس، endpoint، تابع، تست و مهاجرتش در شاخهٔ فعلی موجود است و فعلی بسیار جلوتر است: مهاجرت ۰۰۸۶، ۱۸۳ فایل تست). **اسناد عملیاتی و CI آن در مخزن فعلی نبود** ← این پوشه |
| `60onlinephase7acceptedcandidate.zip` | ۱۶–۱۷ مرداد | همان پروژه در فاز ۷ (مهاجرت تا ۰۰۱۸) | زیرمجموعهٔ فاز ۸؛ چیز تازه‌ای ندارد |
| `60online_FINAL_FIXED.tar.gz` | ۲۰ مرداد | فرانت «نسخهٔ ۴» با ۱۲ صفحه + راهنمای استقرار | قدیمی‌تر و ضعیف‌تر از فرانت فعلی؛ عکس‌های `picsum` و دادهٔ نمونه داشت. فقط گزارش بازبینی‌اش بایگانی شد (`frontend-v4-REVIEW_REPORT_FA.md`). راهنمای استقرار آن (کپی فایل از مک با scp به سرور قدیمی `95.38.183.168`) **عمداً بایگانی نشد**: خلاف قاعدهٔ «هیچ چیز روی مک» است و سرور آن قدیمی است |

> این پوشه **تاریخچه** است، نه وضعیت فعلی. مسیرها و نام‌ها (`70online`، پورت‌ها، فایل‌های compose) مال آن زمان‌اند. پیش از اجرای هر دستور از این اسناد، با کد و سرور فعلی تطبیق دهید.

## آنچه به مخزن برگشت (فعال، نه فقط بایگانی)
1. **CI در گیت‌هاب** (`.github/workflows/ci.yml`) — مخزن فعلی هیچ CI نداشت. نسخهٔ تطبیق‌یافته: تست کامل بک‌اند، مهاجرت از دیتابیس خالی (کلید خارجی + سلامت + تکرارپذیری)، رد ارائه‌دهندهٔ پرداخت آزمایشی در production، نبود `utcnow()`، پین‌بودن وابستگی‌ها، typecheck و build فرانت، و گزارش امنیتی غیرمسدودکننده (pip-audit، gitleaks). فقط روی ماشین‌های گیت‌هاب اجرا می‌شود؛ به سرور دست نمی‌زند.
2. **رفع تست تاریخ‌وابستهٔ اقساط** (`test_agreement_payments_late_and_debt_sale`) که از آخر آبان شکسته بود؛ بدون رفع آن CI از روز اول قرمز می‌شد.

## اصل پذیرش مهمی که باید زنده بماند
> هیچ مشتری نباید برای سفارشی پول بدهد که سامانه هنوز برای تأمین آن برنامه‌ریزی و رزرو نکرده است.

در کد فعلی هنوز برقرار است: `FulfillmentUnavailableError` در `backend/app/services/checkout_service.py` پیش از هر تماس با درگاه.

## مقایسهٔ تضمین‌های فاز ۸ با امروز
| تضمین فاز ۸ | امروز | شاهد |
|---|---|---|
| رد پرداخت آزمایشی در production | ✅ برقرار | `scripts/ci/production_guard.py` (اجرا شد: PASS) |
| مهاجرت‌ها از صفر، بدون خطای کلید خارجی، تکرارپذیر | ✅ برقرار | `scripts/ci/migration_clean_room.py` ← ۷۸ مهاجرت، head=0086، PASS |
| رزرو پیش از پرداخت | ✅ برقرار | `checkout_service.py` |
| ابطال توکن JWT | ✅ | مهاجرت `0022_jwt_revocation.sql` |
| آمادگی PostgreSQL | ✅ مهاجرت‌های موازی | `backend/migrations_postgresql/` تا 0086 |
| پشتیبان‌گیری | 🟡 اسکریپت هست، دستورالعمل بازیابی آزموده‌شده نیست | `deploy/backup.sh`؛ مقایسه با `BACKUP_RESTORE_RUNBOOK.md` |
| CI خودکار | ❌ از بین رفته بود ← ✅ برگشت | `.github/workflows/ci.yml` |
| چک‌لیست انتشار، دستورالعمل حادثه، پایش | ❌ در مخزن فعلی نبود | اسناد این پوشه — باید برای سرور فعلی به‌روز شوند |
| محیط تولید | ❌ سرور زنده هنوز `environment=staging` | `/api/v1/health` در ۲۰۲۶-۱۱-۲۹ |

## «آیا از کل پروژه جدا شده‌ایم؟»
از نظر **کد**، نه: هر چهار جریان اصلی فاز ۱ تا ۸ — خرید شخصی؛ سازمان + اعتبار کارمند + پرداخت ترکیبی + دفترکل دوطرفه؛ تأمین از تأمین‌کننده با رزرو پیش از پرداخت؛ اتصال ERP/رابط‌ها — در کد فعلی هستند و تست دارند.
آنچه **کم‌رنگ شده بود** انضباط عملیاتی فاز ۸ است: CI، چک‌لیست انتشار، دستورالعمل حادثه و بازیابی، و رفتن واقعی به حالت production. این پوشه و CI برگشته همین را جبران می‌کند.

## کارهای پیشنهادی بعدی (به ترتیب)
1. تأیید مالک برای ادغام این شاخه ← CI روی همهٔ PRها (از جمله #31 و #32) اجرا می‌شود.
2. به‌روز کردن `RELEASE_CHECKLIST.md`، `BACKUP_RESTORE_RUNBOOK.md` و `INCIDENT_RESPONSE_RUNBOOK.md` برای سرور فعلی (`37.152.182.56` / `60online.ir`) و آزمون یک بازیابی واقعی روی stage (با تأیید مالک).
3. گذر از `staging` به `production` طبق `PRODUCTION_DEPLOYMENT.md` و چک‌لیست، پس از درگاه و پیامک.

## فهرست محتوا
- ریشه: `PHASE8_PLAN.md`، `PHASE8_AUDIT_EVIDENCE.md`، `PHASE7_AUDIT_EVIDENCE.md`، `AUDIT_EVIDENCE.md`، `README.md` (README آن زمان)، `PRODUCTION_DEPLOYMENT.md`، `RELEASE_CHECKLIST.md`، `BACKUP_RESTORE_RUNBOOK.md`، `INCIDENT_RESPONSE_RUNBOOK.md`، `OBSERVABILITY_RUNBOOK.md`، `SECURITY_HARDENING.md`، `DATABASE_PRODUCTION_READINESS.md`، `REAL_CONNECTOR_CERTIFICATION.md`.
- `docs/`: `CONNECTOR_SDK.md`، `FINANCE_AUTOMATION_FOUNDATION.md`، `EXCEPTION_OPERATIONS_FA.md`، `IMPORT_GUIDE_FA.md`، `PRODUCT_KNOWLEDGE_ADAPTER.md`، `DESIGN_SYSTEM.md`، `ECOSYSTEM_VISUAL_GOVERNANCE.md`، `UI_SCREEN_INVENTORY.md`، `UI_UX_AUDIT_EVIDENCE.md`، `PHASE6_FINAL_AUDIT_EVIDENCE.md`.
- `scripts/`: اسکریپت‌های e2e و smoke آن زمان (برای فرانت قدیمی؛ مرجع).
- `config/`: `ci-original.yml`، `docker-compose.production.yml`، `Makefile`، `.env.example` آن زمان (فقط مرجع؛ بدون راز).
- اسکرین‌شات‌ها بایگانی نشدند (حجم)؛ در خود فایل‌های zip هستند.
