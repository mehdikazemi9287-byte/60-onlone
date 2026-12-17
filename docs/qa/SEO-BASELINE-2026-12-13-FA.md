# پایهٔ سئو صفحه‌های عمومی ۶۰آنلاین — کار ۶ (۲۲ آذر ۱۴۰۵)

روش: بررسی کد App Router (metadata / generateMetadata، canonical، noindex). صفحهٔ اصلی دست نخورد.

| صفحه | وضعیت |
|---|---|
| / ، /category، /category/[slug]، /products/[id]، /brands، /stores، /shops، /shops/[slug]، /pack-builder، /packs/[slug]، /packs/catalogs، /pages/[slug]، /bulk، /business، /business/guide، /business/register، /careers، /sell، /shipping-calculator، /assistant، /network | آماده (عنوان، توضیح، canonical) |
| /help/* ، /contact، /terms، /privacy، /terms/affiliate | آماده از نظر فنی؛ تا متن رسمی منتشر نشود noindex می‌ماند (طراحی فعلی) — **نیاز به مالک: متن حقوقی** |
| /yalda | این PR: canonical اضافه شد → آماده |
| /network/[province]، /network/chain/[slug] | این PR: عنوان، توضیح و canonical یکتا (قبلاً هیچ) → آماده |
| /business/catalog | این PR: noindex (کاتالوگ سازمانی؛ قیمت سازمانی عمومی نشود) |
| /join/[code] | این PR: noindex (لینک دعوت شخصی) |
| /cart، /checkout، /login، /register، /forgot-password، /offline، /benefits/*، /bulk/[code]، /search، /packs/compare | noindex از قبل — درست |
| /packs، /wallet | redirect — درست |
| /vambi | از قبل عنوان/توضیح دارد؛ canonical ندارد چون وامبی در حال جداشدن است (تصمیم مالک) — مانده |

مانده (بعداً، نیازمند اجرای سایت با داده): بررسی «دقیقاً یک H1» و alt تصویر روی HTML رندرشده، سرعت ۳ صفحهٔ کند، تگ Search Console (GSC_VERIFICATION در کد هست؛ مقدار واقعی با مالک).
