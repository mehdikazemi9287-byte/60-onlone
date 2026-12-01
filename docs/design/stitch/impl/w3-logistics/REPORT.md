# گزارش موج ۳ استیچ — لجستیک، اسناد چاپی A4 و مودیان (۹ آذر ۱۴۰۵ / 2026-11-30)

- شاخه: `feat/stitch-w3-logistics-2026-11-30` (از `release/2026-11-30-w2`)، HEAD پایه: `26008aa`
- migration: **0091** (فقط افزودنی؛ دو جدول تازه) + همتای PostgreSQL
- هیچ استقرار، دسترسی به سرور، ادغام یا حذف فایلی انجام نشد. migration روی هیچ سروری اجرا نشده است.

## ۱. API های تازه (backend)
| API | دسترسی | توضیح |
|---|---|---|
| `GET /api/v1/admin/logistics/shipments?status&provider&q` | admin + نقش کارکنان `logistics` | فهرست مرسوله‌ها (سفارش، حامل، مقصد، فروشنده، تعداد صورت‌جلسه) |
| `GET /api/v1/admin/logistics/shipments/<id>/document` | admin + `logistics` | دادهٔ حوالهٔ خروج/برگهٔ راننده: مرسوله و برچسب ذخیره‌شده، اقلام سفارش تأمین، SKU، GTIN و وزن از `product_logistics_specs`، رویدادهای رهگیری، صورت‌جلسه‌ها. بدون قیمت تمام‌شده/کمیسیون |
| `GET /api/v1/supplier/shipments/<id>/document` | فقط تأمین‌کنندهٔ صاحب مرسوله (دیگران ← ۴۰۴) | همان سند |
| `POST /api/v1/admin/logistics/shipments/<id>/discrepancies` | admin + `logistics`؛ `Idempotency-Key` الزامی، مقایسهٔ هش درخواست | صورت‌جلسهٔ مغایرت؛ تعداد سفارش و بهای واحد را سرور از ردیف سفارش تأمین می‌خواند؛ ارقام فارسی نرمال می‌شوند؛ ثبت در `audit_logs` |
| `GET /api/v1/admin/logistics/discrepancies[/<id>]`، `POST …/<id>/resolve` | admin + `logistics` | فهرست، جزئیات، ثبت تصمیم و بستن پرونده (audit) |
| `GET /api/v1/admin/logistics/analytics?from&to&provider` | admin + `logistics` | OTIF، تحویل به‌موقع، ارسال به‌موقع از انبار، نرخ مغایرت، ناموفق/مرجوع، میانگین روز تحویل، مرسولهٔ باز دیرکرد، روند هفتگی، تفکیک حامل، علت‌های مغایرت، ارزش کسری/آسیب — فقط از ردیف‌های واقعی؛ بدون داده ← `null` («—») |

تغییرات کوچک در API موجود:
- `POST /api/v1/shipping/quote` (عمومی): فیلد `source` (`live`/`tariff`) برای برچسب «برآورد»؛ هزینهٔ داخلی همچنان برنمی‌گردد. سقف ۱۰۰۰ بسته در هر استعلام (پیش‌تر `quantity` بی‌سقف بود و این endpoint عمومی است).
- `GET /api/v1/me/proformas/<number>`: فیلد `organization_details` (نام حقوقی، شناسهٔ ملی، کد اقتصادی، نشانی) فقط برای سازمانِ همان پیش‌فاکتورِ مالک؛ پیش‌فاکتور شخصی ← `null`.
- `app/core/staff_access.py`: پیشوند `/api/v1/admin/logistics` برای نقش `logistics`.

Migration 0091: `logistics_discrepancy_reports` (شمارهٔ `DIS-000001`، open/resolved، کلید تکرار یکتا + هش) و `logistics_discrepancy_lines` (ارجاع به `fulfillment_order_items`، تعداد سفارش/تحویل/آسیب، بهای واحد فروش، علت none/shortage/damaged/wrong_item/overage).

## ۲. مسیرهای frontend (`frontend/src/components/stitch/logistics/`)
| طرح استیچ | مسیر | منبع داده |
|---|---|---|
| 36، 38 | `/admin/logistics` | analytics |
| 03 | `/admin/logistics/shipments/[id]/exit-permit`، `/supplier/shipments/[id]/exit-permit` | document |
| 01 | `/admin/logistics/shipments/[id]/driver-slip`، `/supplier/shipments/[id]/driver-slip` | document |
| 31 (پنل ثبت) | `/admin/logistics/shipments/[id]/discrepancy` | document + POST |
| 37، 34 | `/admin/logistics/discrepancies` | list |
| 31 (برگهٔ A4)، 38 (محتوای مودال) | `/admin/logistics/discrepancies/[id]` | get + resolve |
| — | `/admin/logistics/shipments`، `/supplier/shipments` | فهرست و پیوند اسناد |
| 10 | `/organization/supply-contracts/[id]/print` | `/me/recurring/{id}` + `/quote` + `/orgs/{org}/credit-contract` |
| 32 | `/me/proformas/[number]/contract` | `/me/proformas/{number}` |
| 53 | `/me/proformas/[number]/setad` | `/me/proformas/{number}` |
| 54 | `/shipping-calculator` (عمومی) | `POST /shipping/quote` |
| 13 | `/admin/moadian` (تکمیل) | `/admin/moadian/documents` |

- قاب A4 مشترک (`A4.tsx`): برگهٔ سفید روی صفحه + نسخهٔ چاپی به‌صورت فرزند مستقیم `body` با کلاس `print-doc` (قواعد چاپ موجود `globals.css` بقیهٔ صفحه را پنهان می‌کند)؛ `@page A4` و فشرده‌سازی فقط داخل همان نسخه. «ذخیرهٔ PDF» با چاپ مرورگر (شکل حروف فارسی درست). حوالهٔ خروج نمونه در یک برگ A4 جا می‌شود.
- لوگوی رسمی `/brand/60online-app-icon.png` روی همهٔ برگه‌ها.
- پیوندها: منوی مدیر «لجستیک و ارسال» (admin و نقش logistics)، «مرسوله‌ها و اسناد حمل» در پنل تأمین‌کننده، «قرارداد A4» در قراردادهای تأمین دوره‌ای، «پیش‌نویس قرارداد A4» و «برگهٔ استعلام ستاد» در صفحهٔ پیش‌فاکتور.
- مودیان (13): ردیف خلاصه (تعداد هر وضعیت + جمع مبلغ فهرست)، خروجی CSV، دانلود JSON صورتحساب، کادر الزامات قانونی. **هیچ ارسالی به سامانهٔ مودیان انجام نمی‌شود** (مانند قبل فقط ثبت دستی شمارهٔ پیگیری).

## ۳. تفاوت با استیچ و دلیل
- نام راننده، پلاک، انباردار، شمارهٔ پلمپ، کد انبار مقصد: فیلد ندارند ← **خط خالی برای تکمیل دستی** روی برگه؛ هیچ مقدار ساختگی.
- جدول راننده/خودرو (36) ← به تفکیک **شرکت حمل**.
- «خسارت پرداخت‌شده» ← «ارزش کسری و آسیب ثبت‌شده» به بهای فروش اقلام.
- پیش‌فاکتور تخفیف/مالیات ردیفی ندارد ← مالیات و جمع در سطح سند.
- برگهٔ ستاد (53): نشان ستاد و «جمهوری اسلامی ایران» عمداً حذف شد؛ سند صریحاً «صادرهٔ شصت‌آنلاین برای پیوست در ستاد» است؛ «شمارهٔ نیاز» خط خالی؛ QR اصالت و شناسهٔ ۲۲رقمی مودیان حذف (داده ندارد)؛ کد ثبت/اقتصادی شصت‌آنلاین در سامانه ثبت نیست ← خط خالی.
- مهر و امضا (10/32): فقط در حافظهٔ همان صفحه؛ به سرور نمی‌رود و ذخیره نمی‌شود.
- چک‌لیست راننده (01) فقط روی همان دستگاه.
- مبالغ برگه‌ها تومان (ریال ÷ ۱۰)؛ مودیان ریال.
- نمودار هفتگی بر پایهٔ هفتهٔ ISO میلادی.

## ۴. بخش‌های بدون API
| بخش | نمایش | API لازم |
|---|---|---|
| تأیید نهایی و امضای گیرنده (01) | به‌زودی | ثبت تحویل (POD) |
| کد OTP تحویل (01) | به‌زودی | صدور کد تحویل |
| عکس بارنامهٔ امضاشده و بزرگ‌نمایی (31/34) | به‌زودی | ذخیرهٔ فایل ضمیمه |
| «ارسال به راننده/انباردار/بازرسی» (03/31) | پنهان | کارتابل/اعلان لجستیک |
| CSAT، هشدارهای هوشمند، راننده/خودرو (36) | به‌زودی | نظرسنجی تحویل، ثبت ناوگان |
| نوع خودرو، نوع تخلیه، اکسل نشانی‌ها، پارت‌بندی (54) | به‌زودی | ظرفیت ناوگان و برنامهٔ چندمقصدی |
| XML کارپوشه، «ارسال مجدد به مودیان» (13) | پنهان (JSON) | امضا و transport مودیان |
| گزارش PDF مدیریتی (36) | جایگزین CSV | — |

قیمت‌های محاسبه‌گر: تعرفه‌های migration 0060 نمونه‌اند؛ هر گزینهٔ `source=tariff` برچسب «برآورد — تعرفهٔ موقت سامانه» دارد.

## ۵. سئو (`/shipping-calculator`)
H1 و متن اصلی سمت سرور، title/description یکتا، canonical؛ بدون JSON-LD. به sitemap اضافه **نشد** (خارج از دامنه). بقیهٔ مسیرها `noindex`.

## ۶. QA
| فرمان | نتیجه |
|---|---|
| `pytest -q tests/test_w3_logistics.py` | PASS (۵) |
| `pytest tests/test_phase5c_logistics.py test_logistics.py test_phase7_logistics.py test_product_logistics.py test_org_reports_proforma.py test_p0_batch2_security.py test_p0_batch2_review.py test_app_wiring.py` | PASS (۱۰۴) |
| `pytest tests/test_pg_migration_parity.py tests/test_phase8_postgresql_migrations.py` | PASS (۲ پاس، ۱ skip بدون PostgreSQL) |
| کل مجموعهٔ backend (`pytest -q tests`) | PASS — ۲۰۳۵ پاس، ۵ skip، ۳۵ دقیقه |
| `npx tsc --noEmit -p .` | PASS |
| `npx next build` (با `NEXT_FONT_GOOGLE_MOCKED_RESPONSES` موقت در `/tmp` برای فونت Nunito؛ کامیت نشده) | PASS |
| اسکرین‌شات | Flask محلی روی SQLite دورریختنی `/tmp` با **دادهٔ آزمایشی** (`@example.com`، «test-product»، «سازمان آزمایشی QA») + `next start`؛ هیچ‌کدام کامیت نشده |

اسکرین‌شات‌ها در همین پوشه: `*-desktop.png` (۱۴۴۰)، `*-mobile.png` (۳۹۰)؛ برگه‌های چاپی واقعی A4 با `Page.printToPDF`: `*-print.pdf` و تصویرشان `*-print.png`:
admin-logistics، admin-shipments، exit-permit (+print)، driver-slip (+print)، discrepancy-new، discrepancies، discrepancy-report (+print)، supplier-shipments، supplier-exit-permit، supply-contract-print (+print)، proforma-contract (+print)، setad-inquiry (+print)، shipping-calculator، moadian.
محدودیت: پروکسی پیش‌نمایش Next فقط GET عبور می‌دهد، پس نتیجهٔ محاسبه‌گر (POST) در اسکرین‌شات نیست (با تست backend تأیید شده). فهرست مودیان در دادهٔ آزمایشی خالی است. در اسکرین‌شات‌های مدیر، نوار کناری AdminShell در Chrome بی‌سر گاهی بیرون از کادر می‌افتد (رفتار پوستهٔ موجود، تغییر داده نشد).

## ۷. باقی‌مانده
1. API ثبت تحویل (POD)، کد تحویل، ضمیمهٔ عکس بارنامه، ثبت ناوگان/راننده.
2. افزودن `/shipping-calculator` به sitemap و پیوند فوتر (نیازمند تأیید).
3. جایگزینی تعرفه‌های نمونه با نرخ رسمی از `/admin/carriers/tariffs`.
4. ثبت کد اقتصادی و شمارهٔ ثبت شصت‌آنلاین تا برگه‌های ستاد/قرارداد خودکار پر شوند.
5. اجرای migration 0091 روی سرور فقط پس از تأیید مالک.
