// «برندهای سفارشی»: brands 60online buys to order (owner 2026-12-25). To add a brand, add ONE row here
// (and its logo under public/brands/order/). Nothing else is needed: its page and the list pick it up.
//
// * This is NOT the official-brand list (/brands, brand-logos.ts) and claims no agency or contract.
// * Logos: shown to identify the brand, by owner order 2026-12-25; small copies taken from the brand's public listing.
//   Replace with the brand's own file when received. logo: null → first letter of the name. Never draw a logo.
// * goods: kinds of goods only. No price, stock, company data or claims.
export type OrderBrandGroup = keyof typeof ORDER_BRAND_GROUPS;
export type OrderBrand = { name: string; latin: string; group: OrderBrandGroup; goods: string[]; logo: string | null };

export const ORDER_BRAND_GROUPS = { food: "خوراکی و نوشیدنی", care: "بهداشتی و یک‌بارمصرف", home: "خانه و جهیزیه", style: "پوشاک، چرم و آرایشی" } as const;

export const ORDER_BRANDS: OrderBrand[] = [
  { name: "تک نان", latin: "Tak Nan", group: "food", goods: ["نان تست", "نان همبرگر", "نان لواش", "آرد"], logo: "/brands/order/taknan.webp" },
  { name: "نان رضوی", latin: "Nane Razavi", group: "food", goods: ["نان", "شیرینی", "تنقلات"], logo: "/brands/order/nane-razavi.webp" },
  { name: "گلها", latin: "Golha", group: "food", goods: ["ادویه", "حبوبات", "تخمه", "کنسرو"], logo: "/brands/order/golha.webp" },
  { name: "گلستان", latin: "Golestan", group: "food", goods: ["چای", "برنج", "ادویه", "دمنوش", "حبوبات", "قند و شکر"], logo: "/brands/order/golestan.webp" },
  { name: "طبیعت", latin: "Tabiat", group: "food", goods: ["حبوبات", "چای", "کنسرو", "ادویه"], logo: "/brands/logos/tabiat.svg" },
  { name: "آدلی", latin: "Adli", group: "food", goods: ["آرد", "کنسرو", "غذای آماده"], logo: "/brands/order/adli.webp" },
  { name: "آیدا", latin: "Aida", group: "food", goods: ["آرد", "کنسرو", "غذای آماده"], logo: "/brands/order/aida.webp" },
  { name: "دلفین", latin: "Dolphin", group: "food", goods: ["کنسرو", "برنج", "حبوبات", "روغن"], logo: "/brands/order/dolphin.webp" },
  { name: "چای شهرزاد", latin: "Shahrzad Tea", group: "food", goods: ["چای", "نوشیدنی گرم"], logo: "/brands/order/shahrzad-tea.webp" },
  { name: "اگما", latin: "Agma", group: "food", goods: ["نوشیدنی انرژی‌زا"], logo: null },
  { name: "کامور", latin: "Kamvar", group: "food", goods: ["آبنبات بدون قند", "پولکی", "بیسکویت", "شکلات"], logo: "/brands/order/kamvar.webp" },
  { name: "دلسا", latin: "Delsa", group: "food", goods: ["کوکی", "کیک", "شیرینی"], logo: "/brands/order/delsa.webp" },
  { name: "آشوری", latin: "Ashouri", group: "food", goods: ["شیرینی", "تنقلات"], logo: "/brands/order/ashouri.webp" },
  { name: "پپتینا", latin: "Peptina", group: "food", goods: ["آرد", "مواد غذایی"], logo: "/brands/order/peptina.webp" },
  { name: "هپی لایف", latin: "Happy Life", group: "food", goods: ["نوشیدنی"], logo: "/brands/order/happy-life.webp" },
  { name: "هایپ", latin: "Hype", group: "food", goods: ["نوشیدنی انرژی‌زا"], logo: "/brands/order/hype.webp" },
  { name: "اشی‌مشی", latin: "Ashi Mashi", group: "food", goods: ["تنقلات", "نوشیدنی"], logo: "/brands/order/ashi-mashi.webp" },
  { name: "ایزی پیک", latin: "Easypick", group: "care", goods: ["محصولات سلولزی", "محصولات بهداشتی"], logo: "/brands/order/easypick-official.webp" },
  { name: "ایزی لند", latin: "Easyland", group: "care", goods: ["محصولات سلولزی", "محصولات بهداشتی"], logo: "/brands/order/easyland.webp" },
  { name: "نوویتکس", latin: "Novitex", group: "care", goods: ["شوینده", "پاک‌کننده", "مایع دستشویی"], logo: "/brands/order/novitex.webp" },
  { name: "دکتر ژیلا", latin: "Doctor Jila", group: "care", goods: ["بهداشتی", "مراقبت پوست و مو"], logo: "/brands/order/doctor-jila.webp" },
  { name: "ایروکس", latin: "Irox", group: "care", goods: ["مراقبت پوست و مو"], logo: "/brands/order/irox.webp" },
  { name: "بس", latin: "Bath", group: "care", goods: ["شوینده", "پاک‌کننده"], logo: "/brands/order/bath.webp" },
  { name: "پوتکو", latin: "Potko", group: "care", goods: ["ژیلت و تیغ", "بهداشت شخصی"], logo: "/brands/order/potko.webp" },
  { name: "میخک", latin: "Mikhak", group: "care", goods: ["ظروف یک‌بارمصرف", "نایلون و پلاستیک"], logo: "/brands/order/mikhak.webp" },
  { name: "پارس خزر", latin: "Pars Khazar", group: "home", goods: ["پلوپز", "آبمیوه‌گیری", "لوازم برقی آشپزخانه"], logo: "/brands/order/pars-khazar.webp" },
  { name: "تابان گرمسار", latin: "Taban Garmsar", group: "home", goods: ["فلاسک", "لوازم خانه و آشپزخانه"], logo: "/brands/order/taban-garmsar.webp" },
  { name: "مارشال", latin: "Marshall", group: "home", goods: ["لوازم خانگی بزرگ"], logo: "/brands/order/marshall.webp" },
  { name: "درسا", latin: "Dorsa", group: "home", goods: ["اجاق گاز", "لوازم خانگی بزرگ"], logo: "/brands/order/dorsa.webp" },
  { name: "سانترا", latin: "Suntra", group: "home", goods: ["هود", "لوازم خانگی بزرگ"], logo: "/brands/order/suntra.webp" },
  { name: "کاخلر", latin: "Kahler", group: "home", goods: ["لوازم خانگی", "ظروف آشپزخانه"], logo: "/brands/order/kahler.webp" },
  { name: "کوثر", latin: "Kosar", group: "home", goods: ["ظروف آشپزخانه"], logo: "/brands/order/kosar.webp" },
  { name: "چینی خزر", latin: "Khazar Porcelain", group: "home", goods: ["ظروف چینی", "سرویس غذاخوری"], logo: "/brands/order/khazar-porcelain.webp" },
  { name: "ایران رعنا", latin: "Iran Rana", group: "home", goods: ["ظروف آشپزخانه"], logo: "/brands/order/iran-rana.webp" },
  { name: "هرمد", latin: "Hermodr", group: "home", goods: ["روتختی", "کالای خواب"], logo: "/brands/order/hermodr.webp" },
  { name: "تشک رویال", latin: "Royal", group: "home", goods: ["تشک", "کالای خواب"], logo: "/brands/order/royal.webp" },
  { name: "جنرال فیت", latin: "General Fit", group: "home", goods: ["لوازم خانه و آشپزخانه"], logo: "/brands/order/generalfit.webp" },
  { name: "زاگرس", latin: "Zagros", group: "style", goods: ["پوشاک", "کیف", "کفش"], logo: "/brands/order/zagros.webp" },
  { name: "چرم وحید", latin: "Vahid Leather", group: "style", goods: ["چرم", "کیف", "کفش"], logo: "/brands/order/charm-vahid.webp" },
  { name: "چرم کاکتوس", latin: "Cactus Leather", group: "style", goods: ["کیف چرم", "کفش چرم"], logo: "/brands/order/cactus-leather.webp" },
  { name: "چرم کارن", latin: "Karen Leather", group: "style", goods: ["کیف چرم", "کفش چرم"], logo: "/brands/order/karen-leather.webp" },
  { name: "اوک شاین", latin: "Oveq Shine", group: "style", goods: ["لوازم آرایشی", "مراقبت پوست و مو"], logo: "/brands/order/oveq-shine.webp" },
  { name: "جی", latin: "Jey", group: "style", goods: ["لوازم آرایشی", "مراقبت پوست و مو"], logo: "/brands/order/jey.webp" },
];

export const brandKey = (s: string) => s.replace(/[\u200c\s]+/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک").trim().toLowerCase();
export const orderBrand = (name: string): OrderBrand | null => ORDER_BRANDS.find((b) => brandKey(b.name) === brandKey(name)) ?? null;
