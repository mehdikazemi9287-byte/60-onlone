# بازآزمایی ثبت‌نام UI — دور دوم، ۲۶ آذر ۱۴۰۵
مبنا `ef29c7f`، main پاک. Next dev، Flask و SQLite مستقل، Chromium محلی؛ داده‌های آزمون برچسب‌دار، هیچ اتصال به تولید.
- آزمون مستقل روی main: POST ثبت‌نام HTTP 201 و token ساخته شد؛ خطای SyntaxError دور قبل بازتولید نشد.
- رگرسیون جدید `APP_ENV=test E2E_CHROMIUM_PATH=/tmp/chromium python e2e/register_ui.py`: موبایل و دسکتاپ ۲/۲ PASS؛ ثبت‌نام واقعی UI، HTTP 201، `/auth/me` HTTP 200 با ایمیل همان کاربر، بدون pageerror؛ بدون fallback ثبت‌نام API.
- مسیر Chromium در harness با env قابل‌تنظیم شد؛ پیش‌فرض حفظ شده است. هیچ کد کاربردی/محافظت‌شده تغییر نکرد. علت قطعی خطای گذرا مشخص نیست و ادعای رفع آن نمی‌شود؛ build و اجرای K در گزارش جداگانه.
