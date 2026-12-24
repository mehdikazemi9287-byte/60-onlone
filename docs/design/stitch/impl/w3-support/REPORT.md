# گزارش موج ۳ استیچ — پشتیبانی و تیکت (support) — ۲۰۲۶-۱۱-۳۰
شاخه `feat/stitch-w3-support-2026-11-30` (پایه `26008aa`، سر `d9d0b01`). مهاجرت **0088**. هیچ استقرار یا تغییر دادهٔ واقعی انجام نشد.
(این گزارش را ناظر از روی گزارش عامل ثبت کرد، چون ابزار به عامل اجازهٔ نوشتن آن را نداد.)

## Backend
- `migrations/0088_support_tickets.sql` (+ نسخهٔ PostgreSQL): جدول‌های `support_tickets` و `support_ticket_messages`، فقط افزایشی؛ پیام‌ها با تریگر فقط‌افزودنی.
- `services/support_ticket_service.py`، `api/v1/support_tickets.py`؛ قاعدهٔ `/api/v1/admin/support` برای نقش `support` در `core/staff_access.py`؛ تست‌ها در `tests/test_w3_support.py`.
- مشتری: `GET /support/meta`، `GET/POST /support/tickets`، `GET /support/tickets/:id`، `POST …/messages`، `POST …/close` — فقط تیکت خود (دیگران ۴۰۴)؛ Idempotency-Key + هش؛ محدودیت به‌ازای کاربر (۵ تیکت/ساعت، ۱۰ تیکت باز، ۲۰ پیام/۱۰ دقیقه)؛ طول موضوع ۳–۱۵۰ و متن ۲–۴۰۰۰؛ ارقام فارسی شمارهٔ سفارش/تیکت/جستجو به لاتین؛ سفارش پیوست‌شده فقط سفارش خود کاربر و فقط شماره/وضعیت/شخصی‌یا‌سازمانی (هیچ مبلغی، تا قیمت سازمانی نشت نکند).
- کارکنان: `GET /admin/support/tickets` (صافی وضعیت/اولویت/دسته/کارشناس/جستجو + شمارش واقعی)، `GET /admin/support/agents`، `GET/POST …/:id` و `messages|assign|priority|close|reopen`؛ همه ممیزی‌شده و با بررسی دوبارهٔ دسترسی در تراکنش.
- وضعیت: open → waiting_customer ⇄ waiting_support → closed؛ تیکت بسته پیام مشتری نمی‌گیرد و کارشناس می‌تواند بازگشایی کند.
- اعلان فقط درون‌برنامه‌ای (`user_notifications`)؛ پیامکی ارسال یا ثبت نمی‌شود. پیام‌ها فقط متنی‌اند، چون سازوکار امن بارگذاری فایل وجود ندارد.

## Frontend
- `/support` (`SupportHome.tsx`)، `/support/[id]` (`SupportConversation.tsx`، به‌روزرسانی هر ۱۵ ثانیه، `notFound()` برای شناسهٔ نامعتبر)، `/admin/support` (`AdminSupport.tsx` با `OpsUi`)؛ اجزای مشترک در `SupportBits.tsx` و `lib/support.ts`.
- ورودی‌ها: کاشی در `/account`؛ کارت `SupportEntry` با پراپ `extra` در `/help/*` و `/contact`؛ آیتم منوی مدیریت. هدر و فوتر بدون تغییر.
- همهٔ صفحه‌های `/support*` و `/admin/support` با `noindex`.

## پنهان یا «به‌زودی» (Backend ندارد)
نام، عکس و وضعیت آنلاین کارشناس؛ «۳ کارشناس حاضر»؛ میانگین زمان پاسخ؛ درصدهای پاسخ‌دهی و رضایت؛ نشان SLA؛ وضعیت سامانه؛ تلفن و ساعات کاری (ارجاع به `/contact`)؛ پاسخ‌های پیشنهادی هوشمند؛ بارگذاری فایل («به‌زودی»)؛ کد پیگیری پیامکی؛ «۴۲ مقاله»؛ ویجت‌های پیش‌فاکتور و لجستیک؛ تیک خوانده‌شدن پیام.

## QA (اجرای عامل)
| بررسی | نتیجه |
|---|---|
| `pytest tests/test_w3_support.py` | PASS ۱۲/۱۲ |
| همراه `test_pg_migration_parity`، `test_p0_batch2_security`، `test_account_contexts` | PASS ۴۹/۴۹ |
| کل مجموعهٔ Backend | NOT_RUN کامل (طولانی؛ حدود ۳۰٪ بدون خطا) |
| `tsc --noEmit` | PASS |
| `next build` با mock موقت فونت | PASS |
| `node --test tests/admin-closure.test.cjs` | PASS ۲۷/۲۷ |
| تصویرها ۱۴۴۰ و ۳۹۰ با دادهٔ ساختگی محلی در `/tmp` (کامیت نشده) | انجام شد — همین پوشه |
| کلیک واقعی روی فرم در مرورگر | NOT_RUN (پوشش با تست API) |
| مهاجرت روی PostgreSQL واقعی | NOT_RUN |

## باقی‌مانده
- پراکسی Next (`app/api/v1/[...path]/route.ts`) درخواست غیر GET را رد می‌کند؛ روی سرور باید تأیید شود `/api` مستقیم به Flask می‌رسد (در غیر این صورت ثبت تیکت کار نمی‌کند).
- پیوست فایل، گفتگوی هم‌زمان، حضور کارشناس، SLA و نظرسنجی رضایت هنوز Backend ندارند.
- یک جدول قدیمی‌تر `customer_requests` با نوع `support` هم وجود دارد و جدا از تیکت‌های تازه است؛ یکی‌سازی بعداً.
