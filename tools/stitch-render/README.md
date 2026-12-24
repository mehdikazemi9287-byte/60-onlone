# stitch-render — رندر آفلاین طرح‌های استیچ

طرح‌های استیچ (`docs/design/stitch/screens/*.html`) به Tailwind از CDN و فونت گوگل وابسته‌اند که در محیط بسته باز نمی‌شوند. این ابزار همان تنظیمات Tailwind داخل هر طرح را با Tailwind محلی می‌سازد، فونت وزیرمتن و آیکون‌های Material را محلی می‌کند و با Chrome بی‌سر عکس می‌گیرد.

```bash
cd tools/stitch-render && npm install        # یک بار
node render.mjs ../../docs/design/stitch/screens/74-personal-search-category-desktop.html /tmp/74.png 1440 3000
node render.mjs ../../docs/design/stitch/screens/75-personal-search-category-mobile.html /tmp/75.png 390 2400
```
- دسکتاپ: عرض ۱۴۴۰؛ موبایل: عرض ۳۹۰.
- عکس‌های داخل طرح (از `lh3.googleusercontent.com`) آفلاین بارگذاری نمی‌شوند و جایشان خالی است.
- رندر همهٔ طرح‌ها: `docs/design/stitch/renders/`.
