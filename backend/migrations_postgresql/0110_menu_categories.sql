-- The owner's Digikala-style menu (2026-12-20: every category is listed now, «به‌زودی» until it has goods).
-- Adds missing categories only: nothing existing is renamed, moved or removed. A row is skipped if its slug exists.
INSERT INTO categories (name_fa, slug, parent_id, sort_order, level, seed_source, admin_managed)
SELECT n.name_fa, n.slug, NULL, n.sort_order, 'department', 'menu20261223', 1
FROM (
    SELECT 'ابزارآلات و تجهیزات' AS name_fa, 'dept-tools' AS slug, 900 AS sort_order
    UNION ALL SELECT 'سلامت و پزشکی' AS name_fa, 'dept-medical' AS slug, 901 AS sort_order
    UNION ALL SELECT 'پت‌شاپ' AS name_fa, 'dept-pet' AS slug, 902 AS sort_order
    UNION ALL SELECT 'طلا و نقره' AS name_fa, 'dept-gold' AS slug, 903 AS sort_order
) n
WHERE NOT EXISTS (SELECT 1 FROM categories c WHERE c.slug = n.slug);

INSERT INTO categories (name_fa, slug, parent_id, sort_order, level, seed_source, admin_managed)
SELECT n.name_fa, n.slug, p.id, n.sort_order, CASE WHEN p.level = 'department' THEN 'category' ELSE 'subcategory' END, 'menu20261223', 1
FROM (
    SELECT 'ترشی و شور' AS name_fa, 'supermarket--pickles' AS slug, 'supermarket' AS parent, 900 AS sort_order
    UNION ALL SELECT 'قهوه' AS name_fa, 'supermarket--coffee' AS slug, 'supermarket' AS parent, 901 AS sort_order
    UNION ALL SELECT 'میوه و سبزیجات' AS name_fa, 'fresh-dairy-frozen--produce' AS slug, 'fresh-dairy-frozen' AS parent, 902 AS sort_order
    UNION ALL SELECT 'مواد غذایی ارگانیک' AS name_fa, 'dept-local--organic' AS slug, 'dept-local' AS parent, 903 AS sort_order
    UNION ALL SELECT 'صبحانه محلی' AS name_fa, 'dept-local--breakfast' AS slug, 'dept-local' AS parent, 904 AS sort_order
    UNION ALL SELECT 'کیک و شیرینی خانگی' AS name_fa, 'dept-local--homemade-sweets' AS slug, 'dept-local' AS parent, 905 AS sort_order
    UNION ALL SELECT 'لبنیات سنتی' AS name_fa, 'dept-local--dairy' AS slug, 'dept-local' AS parent, 906 AS sort_order
    UNION ALL SELECT 'ترشیجات خانگی' AS name_fa, 'dept-local--pickles' AS slug, 'dept-local' AS parent, 907 AS sort_order
    UNION ALL SELECT 'عطاری' AS name_fa, 'dept-local--attari' AS slug, 'dept-local' AS parent, 908 AS sort_order
    UNION ALL SELECT 'دکوراتیو سنتی' AS name_fa, 'dept-local--decor' AS slug, 'dept-local' AS parent, 909 AS sort_order
    UNION ALL SELECT 'زیورآلات دست‌ساز' AS name_fa, 'dept-local--jewelry' AS slug, 'dept-local' AS parent, 910 AS sort_order
    UNION ALL SELECT 'پوشاک بومی' AS name_fa, 'dept-local--clothing' AS slug, 'dept-local' AS parent, 911 AS sort_order
    UNION ALL SELECT 'قالی و قالیچه' AS name_fa, 'dept-local--rugs' AS slug, 'dept-local' AS parent, 912 AS sort_order
    UNION ALL SELECT 'ظروف سنتی' AS name_fa, 'dept-local--dishes' AS slug, 'dept-local' AS parent, 913 AS sort_order
    UNION ALL SELECT 'گیمینگ' AS name_fa, 'mobile--gaming' AS slug, 'mobile' AS parent, 914 AS sort_order
    UNION ALL SELECT '5G' AS name_fa, 'mobile--5g' AS slug, 'mobile' AS parent, 915 AS sort_order
    UNION ALL SELECT 'دکمه‌ای' AS name_fa, 'mobile--feature-phone' AS slug, 'mobile' AS parent, 916 AS sort_order
    UNION ALL SELECT 'مناسب عکاسی' AS name_fa, 'mobile--camera' AS slug, 'mobile' AS parent, 917 AS sort_order
    UNION ALL SELECT 'میان‌رده' AS name_fa, 'mobile--mid-range' AS slug, 'mobile' AS parent, 918 AS sort_order
    UNION ALL SELECT 'اقتصادی' AS name_fa, 'mobile--budget' AS slug, 'mobile' AS parent, 919 AS sort_order
    UNION ALL SELECT 'شارژر' AS name_fa, 'mobile--charger' AS slug, 'mobile' AS parent, 920 AS sort_order
    UNION ALL SELECT 'قاب' AS name_fa, 'mobile--case' AS slug, 'mobile' AS parent, 921 AS sort_order
    UNION ALL SELECT 'گلس' AS name_fa, 'mobile--glass' AS slug, 'mobile' AS parent, 922 AS sort_order
    UNION ALL SELECT 'پاوربانک' AS name_fa, 'mobile--powerbank' AS slug, 'mobile' AS parent, 923 AS sort_order
    UNION ALL SELECT 'هولدر' AS name_fa, 'mobile--holder' AS slug, 'mobile' AS parent, 924 AS sort_order
    UNION ALL SELECT 'کابل' AS name_fa, 'mobile--cable' AS slug, 'mobile' AS parent, 925 AS sort_order
    UNION ALL SELECT 'گیمینگ' AS name_fa, 'laptop--gaming' AS slug, 'laptop' AS parent, 926 AS sort_order
    UNION ALL SELECT 'دانشجویی و اداری' AS name_fa, 'laptop--office' AS slug, 'laptop' AS parent, 927 AS sort_order
    UNION ALL SELECT 'مهندسی و طراحی' AS name_fa, 'laptop--pro' AS slug, 'laptop' AS parent, 928 AS sort_order
    UNION ALL SELECT 'کول‌پد' AS name_fa, 'laptop--coolpad' AS slug, 'laptop' AS parent, 929 AS sort_order
    UNION ALL SELECT 'کیف' AS name_fa, 'laptop--bag' AS slug, 'laptop' AS parent, 930 AS sort_order
    UNION ALL SELECT 'شارژر' AS name_fa, 'laptop--charger' AS slug, 'laptop' AS parent, 931 AS sort_order
    UNION ALL SELECT 'ماوس' AS name_fa, 'laptop--mouse' AS slug, 'laptop' AS parent, 932 AS sort_order
    UNION ALL SELECT 'هدفون و هدست' AS name_fa, 'dept-digital--headphone' AS slug, 'dept-digital' AS parent, 933 AS sort_order
    UNION ALL SELECT 'ساعت و مچ‌بند هوشمند' AS name_fa, 'dept-digital--wearable' AS slug, 'dept-digital' AS parent, 934 AS sort_order
    UNION ALL SELECT 'پرینتر و ماشین اداری' AS name_fa, 'dept-digital--printer' AS slug, 'dept-digital' AS parent, 935 AS sort_order
    UNION ALL SELECT 'تلفن' AS name_fa, 'dept-digital--telephone' AS slug, 'dept-digital' AS parent, 936 AS sort_order
    UNION ALL SELECT 'قطعات کامپیوتر' AS name_fa, 'dept-digital--pc-parts' AS slug, 'dept-digital' AS parent, 937 AS sort_order
    UNION ALL SELECT 'کیبورد' AS name_fa, 'dept-digital--keyboard' AS slug, 'dept-digital' AS parent, 938 AS sort_order
    UNION ALL SELECT 'ماوس' AS name_fa, 'dept-digital--mouse' AS slug, 'dept-digital' AS parent, 939 AS sort_order
    UNION ALL SELECT 'کنسول بازی' AS name_fa, 'dept-digital--console' AS slug, 'dept-digital' AS parent, 940 AS sort_order
    UNION ALL SELECT 'خانه هوشمند' AS name_fa, 'dept-digital--smart-home' AS slug, 'dept-digital' AS parent, 941 AS sort_order
    UNION ALL SELECT 'جهیزیه' AS name_fa, 'small-appliances--dowry' AS slug, 'small-appliances' AS parent, 942 AS sort_order
    UNION ALL SELECT 'سرمایش و گرمایش' AS name_fa, 'small-appliances--hvac' AS slug, 'small-appliances' AS parent, 943 AS sort_order
    UNION ALL SELECT 'لباسشویی' AS name_fa, 'small-appliances--washing-machine' AS slug, 'small-appliances' AS parent, 944 AS sort_order
    UNION ALL SELECT 'ظرفشویی' AS name_fa, 'small-appliances--dishwasher' AS slug, 'small-appliances' AS parent, 945 AS sort_order
    UNION ALL SELECT 'جاروبرقی' AS name_fa, 'small-appliances--vacuum' AS slug, 'small-appliances' AS parent, 946 AS sort_order
    UNION ALL SELECT 'یخچال' AS name_fa, 'small-appliances--refrigerator' AS slug, 'small-appliances' AS parent, 947 AS sort_order
    UNION ALL SELECT 'تلویزیون' AS name_fa, 'small-appliances--tv' AS slug, 'small-appliances' AS parent, 948 AS sort_order
    UNION ALL SELECT 'صوتی و تصویری' AS name_fa, 'small-appliances--audio-video' AS slug, 'small-appliances' AS parent, 949 AS sort_order
    UNION ALL SELECT 'لوازم پخت‌وپز' AS name_fa, 'small-appliances--cooking' AS slug, 'small-appliances' AS parent, 950 AS sort_order
    UNION ALL SELECT 'اتو' AS name_fa, 'small-appliances--iron' AS slug, 'small-appliances' AS parent, 951 AS sort_order
    UNION ALL SELECT 'نوشیدنی‌ساز' AS name_fa, 'small-appliances--drink-maker' AS slug, 'small-appliances' AS parent, 952 AS sort_order
    UNION ALL SELECT 'چرخ خیاطی' AS name_fa, 'small-appliances--sewing' AS slug, 'small-appliances' AS parent, 953 AS sort_order
    UNION ALL SELECT 'خردکن و غذاساز' AS name_fa, 'small-appliances--food-processor' AS slug, 'small-appliances' AS parent, 954 AS sort_order
    UNION ALL SELECT 'تصفیه آب' AS name_fa, 'small-appliances--water-purifier' AS slug, 'small-appliances' AS parent, 955 AS sort_order
    UNION ALL SELECT 'توکار' AS name_fa, 'small-appliances--built-in' AS slug, 'small-appliances' AS parent, 956 AS sort_order
    UNION ALL SELECT 'ظروف پخت‌وپز' AS name_fa, 'home-kitchen--cookware' AS slug, 'home-kitchen' AS parent, 957 AS sort_order
    UNION ALL SELECT 'ابزار آشپزی' AS name_fa, 'home-kitchen--utensils' AS slug, 'home-kitchen' AS parent, 958 AS sort_order
    UNION ALL SELECT 'چای و قهوه' AS name_fa, 'home-kitchen--tea-coffee' AS slug, 'home-kitchen' AS parent, 959 AS sort_order
    UNION ALL SELECT 'سرو و پذیرایی' AS name_fa, 'home-kitchen--serveware' AS slug, 'home-kitchen' AS parent, 960 AS sort_order
    UNION ALL SELECT 'مبل' AS name_fa, 'home-kitchen--sofa' AS slug, 'home-kitchen' AS parent, 961 AS sort_order
    UNION ALL SELECT 'قاب و تابلو' AS name_fa, 'home-kitchen--frames' AS slug, 'home-kitchen' AS parent, 962 AS sort_order
    UNION ALL SELECT 'کوسن و رومیزی' AS name_fa, 'home-kitchen--cushions' AS slug, 'home-kitchen' AS parent, 963 AS sort_order
    UNION ALL SELECT 'فرش و گلیم' AS name_fa, 'home-kitchen--carpet' AS slug, 'home-kitchen' AS parent, 964 AS sort_order
    UNION ALL SELECT 'کفپوش و موکت' AS name_fa, 'home-kitchen--flooring' AS slug, 'home-kitchen' AS parent, 965 AS sort_order
    UNION ALL SELECT 'نور و روشنایی' AS name_fa, 'home-kitchen--lighting' AS slug, 'home-kitchen' AS parent, 966 AS sort_order
    UNION ALL SELECT 'گل و گیاه' AS name_fa, 'home-kitchen--plants' AS slug, 'home-kitchen' AS parent, 967 AS sort_order
    UNION ALL SELECT 'کالای خواب' AS name_fa, 'home-kitchen--bedding' AS slug, 'home-kitchen' AS parent, 968 AS sort_order
    UNION ALL SELECT 'حمام و سرویس بهداشتی' AS name_fa, 'home-kitchen--bathroom' AS slug, 'home-kitchen' AS parent, 969 AS sort_order
    UNION ALL SELECT 'مراقبت پوست' AS name_fa, 'beauty-health--skin-care' AS slug, 'beauty-health' AS parent, 970 AS sort_order
    UNION ALL SELECT 'آرایش صورت' AS name_fa, 'beauty-health--face' AS slug, 'beauty-health' AS parent, 971 AS sort_order
    UNION ALL SELECT 'آرایش چشم' AS name_fa, 'beauty-health--eye' AS slug, 'beauty-health' AS parent, 972 AS sort_order
    UNION ALL SELECT 'آرایش لب' AS name_fa, 'beauty-health--lip' AS slug, 'beauty-health' AS parent, 973 AS sort_order
    UNION ALL SELECT 'مراقبت مو' AS name_fa, 'beauty-health--shampoo' AS slug, 'beauty-health' AS parent, 974 AS sort_order
    UNION ALL SELECT 'شوینده بدن' AS name_fa, 'beauty-health--body-wash' AS slug, 'beauty-health' AS parent, 975 AS sort_order
    UNION ALL SELECT 'عطر' AS name_fa, 'beauty-health--perfume' AS slug, 'beauty-health' AS parent, 976 AS sort_order
    UNION ALL SELECT 'لباس مردانه' AS name_fa, 'fashion--men-clothing' AS slug, 'fashion' AS parent, 977 AS sort_order
    UNION ALL SELECT 'کفش مردانه' AS name_fa, 'fashion--men-shoes' AS slug, 'fashion' AS parent, 978 AS sort_order
    UNION ALL SELECT 'کیف و اکسسوری مردانه' AS name_fa, 'fashion--men-accessories' AS slug, 'fashion' AS parent, 979 AS sort_order
    UNION ALL SELECT 'لباس زنانه' AS name_fa, 'fashion--women-clothing' AS slug, 'fashion' AS parent, 980 AS sort_order
    UNION ALL SELECT 'کفش زنانه' AS name_fa, 'fashion--women-shoes' AS slug, 'fashion' AS parent, 981 AS sort_order
    UNION ALL SELECT 'کیف و اکسسوری زنانه' AS name_fa, 'fashion--women-accessories' AS slug, 'fashion' AS parent, 982 AS sort_order
    UNION ALL SELECT 'لباس بچگانه' AS name_fa, 'fashion--kids-clothing' AS slug, 'fashion' AS parent, 983 AS sort_order
    UNION ALL SELECT 'کفش بچگانه' AS name_fa, 'fashion--kids-shoes' AS slug, 'fashion' AS parent, 984 AS sort_order
    UNION ALL SELECT 'ساعت' AS name_fa, 'fashion--watch' AS slug, 'fashion' AS parent, 985 AS sort_order
    UNION ALL SELECT 'عینک' AS name_fa, 'fashion--eyewear' AS slug, 'fashion' AS parent, 986 AS sort_order
    UNION ALL SELECT 'موتورسیکلت' AS name_fa, 'auto-tools--motorcycle' AS slug, 'auto-tools' AS parent, 987 AS sort_order
    UNION ALL SELECT 'لوازم مصرفی خودرو' AS name_fa, 'auto-tools--consumables' AS slug, 'auto-tools' AS parent, 988 AS sort_order
    UNION ALL SELECT 'لوازم یدکی' AS name_fa, 'auto-tools--spare-parts' AS slug, 'auto-tools' AS parent, 989 AS sort_order
    UNION ALL SELECT 'صوتی و تصویری خودرو' AS name_fa, 'auto-tools--audio' AS slug, 'auto-tools' AS parent, 990 AS sort_order
    UNION ALL SELECT 'لوازم جانبی خودرو' AS name_fa, 'auto-tools--accessories' AS slug, 'auto-tools' AS parent, 991 AS sort_order
    UNION ALL SELECT 'ابزار برقی' AS name_fa, 'dept-tools--power-tools' AS slug, 'dept-tools' AS parent, 992 AS sort_order
    UNION ALL SELECT 'ابزار غیر برقی' AS name_fa, 'dept-tools--hand-tools' AS slug, 'dept-tools' AS parent, 993 AS sort_order
    UNION ALL SELECT 'لوازم الکتریکی' AS name_fa, 'dept-tools--electrical' AS slug, 'dept-tools' AS parent, 994 AS sort_order
    UNION ALL SELECT 'باغبانی' AS name_fa, 'dept-tools--garden' AS slug, 'dept-tools' AS parent, 995 AS sort_order
    UNION ALL SELECT 'ایمنی' AS name_fa, 'dept-tools--safety' AS slug, 'dept-tools' AS parent, 996 AS sort_order
    UNION ALL SELECT 'امنیتی' AS name_fa, 'dept-tools--security' AS slug, 'dept-tools' AS parent, 997 AS sort_order
    UNION ALL SELECT 'مخزن آب' AS name_fa, 'dept-tools--water-tank' AS slug, 'dept-tools' AS parent, 998 AS sort_order
    UNION ALL SELECT 'شیرآلات' AS name_fa, 'dept-tools--faucets' AS slug, 'dept-tools' AS parent, 999 AS sort_order
    UNION ALL SELECT 'کتاب و مجله' AS name_fa, 'books-stationery--books' AS slug, 'books-stationery' AS parent, 1000 AS sort_order
    UNION ALL SELECT 'کتاب صوتی' AS name_fa, 'books-stationery--audiobooks' AS slug, 'books-stationery' AS parent, 1001 AS sort_order
    UNION ALL SELECT 'محتوای آموزشی' AS name_fa, 'books-stationery--education' AS slug, 'books-stationery' AS parent, 1002 AS sort_order
    UNION ALL SELECT 'نرم‌افزار' AS name_fa, 'books-stationery--software' AS slug, 'books-stationery' AS parent, 1003 AS sort_order
    UNION ALL SELECT 'آلات موسیقی' AS name_fa, 'books-stationery--music' AS slug, 'books-stationery' AS parent, 1004 AS sort_order
    UNION ALL SELECT 'کوهنوردی و کمپینگ' AS name_fa, 'sports-camping--camping' AS slug, 'sports-camping' AS parent, 1005 AS sort_order
    UNION ALL SELECT 'بدنسازی' AS name_fa, 'sports-camping--fitness' AS slug, 'sports-camping' AS parent, 1006 AS sort_order
    UNION ALL SELECT 'ورزش آبی' AS name_fa, 'sports-camping--water-sports' AS slug, 'sports-camping' AS parent, 1007 AS sort_order
    UNION ALL SELECT 'رزمی' AS name_fa, 'sports-camping--martial-arts' AS slug, 'sports-camping' AS parent, 1008 AS sort_order
    UNION ALL SELECT 'دوچرخه' AS name_fa, 'sports-camping--bicycle' AS slug, 'sports-camping' AS parent, 1009 AS sort_order
    UNION ALL SELECT 'اسکوتر' AS name_fa, 'sports-camping--scooter' AS slug, 'sports-camping' AS parent, 1010 AS sort_order
    UNION ALL SELECT 'تجهیزات سفر' AS name_fa, 'sports-camping--travel' AS slug, 'sports-camping' AS parent, 1011 AS sort_order
    UNION ALL SELECT 'پوشاک و کفش ورزشی' AS name_fa, 'sports-camping--sportswear' AS slug, 'sports-camping' AS parent, 1012 AS sort_order
    UNION ALL SELECT 'اسباب‌بازی' AS name_fa, 'mother-child-toys--toys' AS slug, 'mother-child-toys' AS parent, 1013 AS sort_order
    UNION ALL SELECT 'بهداشت کودک' AS name_fa, 'mother-child-toys--baby-care' AS slug, 'mother-child-toys' AS parent, 1014 AS sort_order
    UNION ALL SELECT 'سیسمونی' AS name_fa, 'mother-child-toys--nursery' AS slug, 'mother-child-toys' AS parent, 1015 AS sort_order
    UNION ALL SELECT 'تجهیزات پزشکی' AS name_fa, 'dept-medical--equipment' AS slug, 'dept-medical' AS parent, 1016 AS sort_order
    UNION ALL SELECT 'تجهیزات تنفسی' AS name_fa, 'dept-medical--respiratory' AS slug, 'dept-medical' AS parent, 1017 AS sort_order
    UNION ALL SELECT 'مکمل غذایی' AS name_fa, 'dept-medical--supplements' AS slug, 'dept-medical' AS parent, 1018 AS sort_order
    UNION ALL SELECT 'گربه' AS name_fa, 'dept-pet--cat' AS slug, 'dept-pet' AS parent, 1019 AS sort_order
    UNION ALL SELECT 'سگ' AS name_fa, 'dept-pet--dog' AS slug, 'dept-pet' AS parent, 1020 AS sort_order
    UNION ALL SELECT 'آبزیان' AS name_fa, 'dept-pet--fish' AS slug, 'dept-pet' AS parent, 1021 AS sort_order
    UNION ALL SELECT 'پرندگان' AS name_fa, 'dept-pet--bird' AS slug, 'dept-pet' AS parent, 1022 AS sort_order
    UNION ALL SELECT 'طلا' AS name_fa, 'dept-gold--gold' AS slug, 'dept-gold' AS parent, 1023 AS sort_order
    UNION ALL SELECT 'نقره' AS name_fa, 'dept-gold--silver' AS slug, 'dept-gold' AS parent, 1024 AS sort_order
    UNION ALL SELECT 'کارت هدیه' AS name_fa, 'gift-seasonal--gift-card' AS slug, 'gift-seasonal' AS parent, 1025 AS sort_order
) n JOIN categories p ON p.slug = n.parent
WHERE NOT EXISTS (SELECT 1 FROM categories c WHERE c.slug = n.slug);
