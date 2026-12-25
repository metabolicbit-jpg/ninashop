/* ============================================================
   نینا شاپ — Worker کلودفلر (api.banooi.ir)
   نسخهٔ ۱: سفارشِ مشتری در D1، وضعیتِ عمومی، اعلامِ پرداخت،
   و endpointsِ پنل (خواندن/به‌روزرسانی با توکنِ مدیر).
   قیمت‌گذاری سمتِ سرور است: اقلام با data/products.jsonِ سایت
   تطبیق داده می‌شوند، نه با اعدادِ مرورگرِ مشتری.
   ============================================================ */

const SITE_ORIGIN = 'https://banooi.ir';        // بعد از فعال‌شدنِ دامنه
const PAGES_ORIGIN = 'https://metabolicbit-jpg.github.io'; // تا مهاجرت، سایتِ فعلی
/* هدرِ Origin مرورگر هرگز مسیر ندارد؛ فقط «https://metabolicbit-jpg.github.io» است.
   (اشتباهِ قبلی: PAGES_ORIGIN + '/ninashop' هیچ‌وقت با Origin برابر نمی‌شد و
   پنلِ ادمین رویِ آدرسِ گیت‌هاب به خطایِ «اتصال به سرور برقرار نشد» می‌خورد.) */
const ALLOWED_ORIGINS = ['https://banooi.ir', 'https://www.banooi.ir', PAGES_ORIGIN, 'https://banooi.site.arianet.app'];
const ORDER_TTL_HOURS = 6;

/* کلیدهایِ محتوایِ منتشرشده (فاز ۲): پنل با PUT در D1 می‌نویسد، سایت از GET می‌خواند */
const CONTENT_KEYS = ['site', 'products', 'testimonials', 'posts', 'faq', 'categories', 'orders', 'expenses'];
/* کلیدهایِ عمومی: هر کسی می‌تواند بخواند. «expenses» فقط مدیر —
   دادهٔ مالیِ فروشگاه نباید از راهِ GET عمومی بیرون برود. */
const PUBLIC_CONTENT_KEYS = ['site', 'products', 'testimonials', 'posts', 'faq', 'categories', 'orders'];

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; /* بدونِ I,L,O,0,1 */

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.indexOf(origin) !== -1 ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '86400'
  };
}
function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cors(origin || ''), {
      /* بدونِ این هدر، پروکسی‌هایِ واسط (اپراتور، فیلترشکن) جوابِ GET را
         دقیقه‌ها تا نیم‌ساعت کش می‌کنند و ویرایشِ تازه به کاربر نمی‌رسد */
      'Cache-Control': 'no-store, must-revalidate'
    })
  });
}

/* ---------- کدِ سفارش و مبلغِ انگشت‌نگار (همان الگوریتمِ سایت) ---------- */
function newCode() {
  let rnd = '';
  for (let i = 0; i < 3; i++) rnd += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  const t = Date.now().toString(36).toUpperCase().slice(-4).replace(/[ILO01]/g, 'X');
  return 'N-' + rnd + t;
}
function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}
function uniqueOffset(code) { return 1 + (hash(code) % 97); }

/* ---------- رقم‌هایِ متنِ پیامکِ بانکی ----------
   ارقامِ فارسی/عربی/لاتین با جداکنندهٔ هزارگان؛ رقم‌هایِ کنارِ
   «تومان/ریال» اولویت دارند. اگر پیامک ریالی باشد، یک‌دهمِ رقم
   (ریال → تومان) هم امتحان می‌شود. */function smsAmounts(text) {
  const t = normDigits(text).replace(/[٬،]/g, ',');
  const prio = [], rest = [];
  const re = /\d{1,3}(?:,\d{3})+|\d{3,}/g;
  let m;
  while ((m = re.exec(t)) !== null) {
    const n = Number(m[0].replace(/,/g, ''));
    if (!(n >= 10000 && n <= 100000000)) continue;
    const ctx = t.slice(Math.max(0, m.index - 8), m.index + m[0].length + 10);
    if (/تومان|ریال|toman|rial/i.test(ctx)) { if (prio.indexOf(n) === -1) prio.push(n); }
    else if (rest.indexOf(n) === -1) rest.push(n);
  }
  const all = prio.concat(rest.filter(n => prio.indexOf(n) === -1));
  const tens = all.filter(n => n % 10 === 0 && n >= 100000).map(n => n / 10).filter(n => all.indexOf(n) === -1);
  return all.concat(tens);
}

/* ---------- تأییدِ پرداخت: وضعیت + کاهشِ یک‌بارهٔ موجودی ----------
   هم PATCHِ مدیر و هم پیامکِ بانکی از این راه می‌روند تا موجودی
   دقیقاً یک‌بار کم شود. پولِ واقعی آمده است، پس مهلتِ گذشته هم
   مانعِ تأیید نیست. */
async function markPaid(env, code, via) {
  const o = await env.DB.prepare('SELECT status, stock_done, items FROM orders WHERE code=?1').bind(code).first();
  if (!o) return null;
  if (o.status === 'paid' || o.status === 'shipped') return { status: o.status, stockDone: !!o.stock_done };
  const now = Date.now();
  const sets = ["status='paid'", 'paid_via=?2', 'paid_at=?3', 'updated_at=?4'];
  const vals = [code, via, now, now];
  let stockDone = o.stock_done;
  if (!o.stock_done) {
    stockDone = 1; sets.push('stock_done=1');
    let items = [];
    try { items = JSON.parse(o.items || '[]'); } catch (e) {}
    for (const it of items) {
      await env.DB.prepare('INSERT OR IGNORE INTO stock_ledger (product_id,order_code,qty,at) VALUES (?1,?2,?3,?4)')
        .bind(it.id, code, it.qty, now).run();
    }
  }
  await env.DB.prepare('UPDATE orders SET ' + sets.join(',') + ' WHERE code=?1').bind(...vals).run();
  return { status: 'paid', stockDone: !!stockDone };
}

/* ---------- پیکربندیِ سایت (کشِ ۵ دقیقه‌ای در حافظهٔ ایزوله) ---------- */
let cfgCache = { at: 0, data: null };
async function siteCfg(env) {
  if (cfgCache.data && Date.now() - cfgCache.at < 300000) return cfgCache.data;
  const res = await fetch(SITE_ORIGIN + '/data/site.json', { cf: { cacheTtl: 300 } })
    .catch(() => null);
  let data = null;
  if (res && res.ok) { try { data = await res.json(); } catch (e) {} }
  if (!data) data = { payments: { cardToCard: { shippingFee: 0 } } };
  cfgCache = { at: Date.now(), data: data };
  return data;
}

/* محصولات از فایلِ خودشان می‌آیند: data/products.json (فهرستِ ساده) */
let prodCache = { at: 0, list: null };
async function productsCfg(env) {
  if (prodCache.list && Date.now() - prodCache.at < 300000) return prodCache.list;
  const res = await fetch(SITE_ORIGIN + '/data/products.json', { cf: { cacheTtl: 300 } })
    .catch(() => null);
  let list = null;
  if (res && res.ok) { try { const d = await res.json(); if (Array.isArray(d)) list = d; } catch (e) {} }
  prodCache = { at: Date.now(), list: list || [] };
  return prodCache.list;
}

/* ---------- اعتبارسنجی ---------- */
function normDigits(s) {
  return String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
}
function validPhone(p) { return /^0\d{10}$/.test(normDigits(p)); }
function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '')); }

/* ---------- هزینهٔ پست بر اساس استان/شهر (v41) ----------
   نرخ‌ها در پنلِ مدیر (تبِ سایت) نگه‌داری می‌شوند و با data/site.json
   هم‌راه می‌شوند: site.shippingRates = { enabled, default, freeAbove,
   byProvince: {استان: تومان}, byCity: {شهر: تومان} }.
   سرور این را «مرجع» می‌داند: مبلغِ پستِ سفارش همیشه این‌جا حساب
   می‌شود، نه با عددِ مرورگرِ مشتری. شهر اگر در byCity بود بر
   استان مقدم است؛ سقفِ رایگان (freeAbove) بالاتر از همه. */
function normFa(s) {
  return String(s || '')
    .replace(/\u200c/g, ' ')
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}
function shippingCost(cfg, province, city, itemsTotal) {
  const pay = cfg && cfg.payments && cfg.payments.cardToCard;
  const flat = Number((pay && pay.shippingFee) || 0);
  const r = cfg && cfg.shippingRates;
  if (!r || !r.enabled) return flat;
  if (r.freeAbove && Number(itemsTotal) >= Number(r.freeAbove)) return 0;
  const p = normFa(province), c = normFa(city);
  if (c && r.byCity) {
    for (const k in r.byCity) { if (normFa(k) === c) return Number(r.byCity[k]) || 0; }
  }
  if (p && r.byProvince) {
    for (const k in r.byProvince) { if (normFa(k) === p) return Number(r.byProvince[k]) || 0; }
  }
  if (r.default !== undefined && r.default !== null && r.default !== '') return Number(r.default) || 0;
  return flat;
}

/* ---------- v55: موتورِ نرخِ ارسالِ داخلی — تعرفهٔ رسمیِ پست ۱۴۰۵ ----------
   پستکس و هر API بیرونی کامل حذف شد (تصمیمِ کارفرما، ۹ دسامبر ۲۰۲۶).
   نرخ از جدولِ تعرفهٔ رسمیِ شرکتِ ملی پست برایِ ۱۴۰۵ حساب می‌شود، با
   همان منطقه‌بندیِ رسمی: درون‌استانی / برون‌استانیِ همجوار /
   برون‌استانیِ غیرهمجوار. نرخ‌ها ریال‌اند. جدولِ پیشتاز با دو منبعِ
   مستقل راستی‌آزمایی شد (پاکت تا نیم‌کیلو: ۷۰۰/۸۰۰/۹۰۰ هزار ریال).
   پیکربندی در site.postex = { enabled, service ('pishtaz'|'base'),
   weightGrams, bufferPct, originProvince, surchargeWide, surchargeMetro,
   vatPct (پیش‌فرضِ ۱۰٪؛ با ۰ خاموش می‌شود), packagingGrams (وزنِ بسته‌بندی),
   packagingCostToman (هزینهٔ پاکت به تومان) و boxCostToman (هزینهٔ کارتن؛
   اگر بیشتر از صفر باشد مشتری در ثبتِ سفارش بینِ پاکت و کارتن انتخاب می‌کند).
   اگر استانی نرخ نداشت یا وزن از سقفِ جدول بیرون بود، همان نرخ‌نامهٔ
   پنل به کار می‌رود — هیچ سفارشی سرِ راه گِرد نمی‌شود. */
const PX_TARIFF_1405 = {
  pishtaz: {
    label: 'پیشتاز',
    tiers: [
      { maxG: 500,  in: 700000,  adj: 800000,  out: 900000 },
      { maxG: 1000, in: 800000,  adj: 900000,  out: 1000000 }
    ],
    perKgExtra: { in: 125000, adj: 155000, out: 175000 }   /* مازادِ هر کیلوگرم */
  },
  base: {
    label: 'پست پایه',
    tiers: [
      { maxG: 500,  in: 158700, adj: 213400, out: 239900 },
      { maxG: 1000, in: 209900, adj: 296300, out: 331600 },
      { maxG: 2000, in: 301600, adj: 384500, out: 430400 }
    ],
    perKgExtra: null   /* بالایِ ۲ کیلو در پست پایه نرخِ جدولی نداریم: نرخِ پنل */
  }
};
/* اضافه‌نرخ‌هایِ رسمیِ بخشنامهٔ ۱۴۰۵، بر پایهٔ استانِ مقصد */
const PX_WIDE = ['کرمان', 'سیستان و بلوچستان', 'فارس', 'خراسان جنوبی', 'خراسان رضوی', 'اصفهان', 'سمنان', 'یزد']; /* +۵٪ */
const PX_METRO = ['تهران', 'البرز']; /* توزیعِ کلانشهر +۲۰٪ (سایرِ کلانشهرها در بخشنامه مبهم‌اند و اعمال نمی‌شوند) */
/* ماتریسِ همجواریِ استان‌ها. سطرِ اصفهان (انبارِ فروشگاه در کاشان است)
   با ویکی‌پدیایِ فارسی راستی‌آزمایی شده؛ بقیهٔ سطرها فقط برایِ تغییرِ
   احتمالیِ مبدأ هستند و پیش از تغییرِ استانِ مبدأ باید بازبینی شوند. */
const PX_ADJACENT = {
  'اصفهان': ['یزد', 'خراسان جنوبی', 'سمنان', 'قم', 'مرکزی', 'لرستان', 'چهارمحال و بختیاری', 'کهگیلویه و بویراحمد', 'فارس'],
  'تهران': ['البرز', 'قم', 'مازندران', 'سمنان', 'قزوین', 'مرکزی'],
  'البرز': ['تهران', 'قزوین', 'مازندران', 'قم'],
  'قم': ['تهران', 'مرکزی', 'اصفهان', 'سمنان'],
  'مرکزی': ['تهران', 'قزوین', 'قم', 'اصفهان', 'لرستان', 'همدان', 'زنجان'],
  'قزوین': ['تهران', 'البرز', 'مرکزی', 'زنجان', 'مازندران', 'گیلان'],
  'مازندران': ['گیلان', 'قزوین', 'تهران', 'سمنان', 'گلستان'],
  'گیلان': ['اردبیل', 'زنجان', 'قزوین', 'مازندران'],
  'اردبیل': ['آذربایجان شرقی', 'زنجان', 'گیلان'],
  'آذربایجان شرقی': ['آذربایجان غربی', 'اردبیل', 'زنجان'],
  'آذربایجان غربی': ['آذربایجان شرقی', 'کردستان', 'زنجان'],
  'کردستان': ['آذربایجان غربی', 'زنجان', 'همدان', 'کرمانشاه'],
  'کرمانشاه': ['کردستان', 'همدان', 'لرستان', 'ایلام'],
  'همدان': ['کردستان', 'کرمانشاه', 'لرستان', 'مرکزی'],
  'لرستان': ['کرمانشاه', 'همدان', 'مرکزی', 'اصفهان', 'چهارمحال و بختیاری', 'خوزستان'],
  'خوزستان': ['لرستان', 'چهارمحال و بختیاری', 'کهگیلویه و بویراحمد', 'فارس', 'بوشهر', 'ایلام'],
  'ایلام': ['کرمانشاه', 'لرستان', 'خوزستان'],
  'چهارمحال و بختیاری': ['اصفهان', 'لرستان', 'خوزستان', 'کهگیلویه و بویراحمد', 'فارس'],
  'کهگیلویه و بویراحمد': ['لرستان', 'اصفهان', 'فارس', 'بوشهر', 'خوزستان', 'چهارمحال و بختیاری'],
  'بوشهر': ['فارس', 'هرمزگان', 'کهگیلویه و بویراحمد', 'خوزستان'],
  'فارس': ['اصفهان', 'یزد', 'کرمان', 'هرمزگان', 'بوشهر', 'کهگیلویه و بویراحمد'],
  'هرمزگان': ['فارس', 'کرمان', 'بوشهر', 'سیستان و بلوچستان'],
  'کرمان': ['یزد', 'فارس', 'هرمزگان', 'سیستان و بلوچستان', 'خراسان جنوبی'],
  'سیستان و بلوچستان': ['کرمان', 'هرمزگان', 'خراسان رضوی'],
  'یزد': ['اصفهان', 'فارس', 'کرمان', 'خراسان جنوبی', 'خراسان رضوی', 'سمنان'],
  'سمنان': ['تهران', 'قم', 'اصفهان', 'یزد', 'خراسان جنوبی', 'خراسان رضوی', 'خراسان شمالی', 'گلستان', 'مازندران', 'قزوین'],
  'خراسان جنوبی': ['خراسان رضوی', 'خراسان شمالی', 'یزد', 'سمنان', 'کرمان'],
  'خراسان رضوی': ['خراسان شمالی', 'خراسان جنوبی', 'سمنان', 'یزد', 'سیستان و بلوچستان'],
  'خراسان شمالی': ['خراسان رضوی', 'خراسان جنوبی', 'سمنان', 'گلستان', 'مازندران', 'قم'],
  'گلستان': ['مازندران', 'سمنان', 'خراسان شمالی'],
  'زنجان': ['آذربایجان شرقی', 'آذربایجان غربی', 'کردستان', 'قزوین', 'گیلان', 'اردبیل', 'مرکزی', 'همدان']
};
/* خطایِ نرخ: reason آن را از خطاهایِ دیگر جدا می‌کند تا جوابِ quote
   بتواند بینِ «تعرفه خاموش است» (حالتِ عادی) و «پیکربندیِ ناقص» فرق بگذارد */
function pxErr(reason, message) {
  const e = new Error(message || 'خطایِ محاسبهٔ هزینهٔ ارسال');
  e.reason = reason;
  return e;
}
/* رقمِ فارسی برایِ noteِ مشتری‌رو */
function pxFaNum(n) {
  return String(n).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; });
}
function pxZone(originProv, destProv) {
  const o = normFa(originProv || ''), d = normFa(destProv || '');
  if (!o || !d) return null;
  if (o === d) return 'in';
  const adj = PX_ADJACENT[originProv] || [];
  return adj.some(function (p) { return normFa(p) === d; }) ? 'adj' : 'out';
}
/* v56 — نرخِ ارسال از تعرفهٔ رسمیِ ۱۴۰۵؛ جایگزینِ کاملِ پستکس.
   weightGrams اگر داده شود (وزنِ واقعیِ سبد) بر وزنِ پنل مقدم است.
   خروجی: { cost (تومان), service, zone, note }. خطا فقط برایِ
   پیکربندیِ ناقص است و در آن حالت نرخ‌نامهٔ پنل به کار می‌رود. */
async function tariffQuote(env, cfg, province, city, itemsTotal, weightGrams) {
  const pc = cfg && cfg.postex;
  if (!pc || !pc.enabled) throw pxErr('postex_off', 'هزینهٔ ارسالِ تعرفه‌ای خاموش است');
  const t = PX_TARIFF_1405[pc.service === 'base' ? 'base' : 'pishtaz'];
  const zone = pxZone(pc.originProvince || 'اصفهان', province);
  if (!zone) throw pxErr('no_province', 'استانِ مقصدِ سفارش مشخص نیست؛ نرخِ تعرفه‌ای بدونِ استان حساب نمی‌شود');
  /* v56 — وزن: واقعیِ سبد اگر معتبر بود، وگرنه وزنِ پیش‌فرضِ پنل */
  let g = Number(weightGrams);
  if (!isFinite(g) || g <= 0) g = Number(pc.weightGrams) || 500;
  g = Math.max(1, Math.min(50000, Math.round(g)));
  let costRial = 0, tierNote = '';
  const tier = t.tiers.find(function (x) { return g <= x.maxG; });
  if (tier) {
    costRial = tier[zone];
    tierNote = tier.maxG >= 1000 ? 'تا ' + pxFaNum(tier.maxG / 1000) + ' کیلوگرم' : 'تا ' + pxFaNum(tier.maxG) + ' گرم';
  } else if (t.perKgExtra) {
    const last = t.tiers[t.tiers.length - 1];
    const extraKg = Math.ceil((g - last.maxG) / 1000);
    costRial = last[zone] + extraKg * t.perKgExtra[zone];
    tierNote = 'تا ' + pxFaNum(last.maxG / 1000) + ' کیلوگرم + ' + pxFaNum(extraKg) + ' کیلوگرمِ مازاد';
  } else {
    throw pxErr('weight_over', 'وزنِ مرسوله از سقفِ نرخِ جدولیِ ' + t.label + ' (۲ کیلوگرم) بیشتر است؛ نرخِ پنل به کار می‌رود');
  }
  let mult = 1;
  const sur = [];
  if (pc.surchargeWide !== false && PX_WIDE.some(function (p) { return normFa(p) === normFa(province); })) { mult *= 1.05; sur.push('استانِ پهناور +۵٪'); }
  if (pc.surchargeMetro !== false && PX_METRO.some(function (p) { return normFa(p) === normFa(province); })) { mult *= 1.2; sur.push('توزیعِ کلانشهر +۲۰٪'); }
  const buf = Number(pc.bufferPct);
  const buffer = (isFinite(buf) && buf >= 0) ? buf : 5;
  if (buffer > 0) { mult *= 1 + buffer / 100; sur.push('حاشیهٔ احتیاط +' + pxFaNum(buffer) + '٪'); }
  /* v56 — مالیاتِ بر ارزش افزوده (نرخِ عمومیِ ۱۴۰۵: ۱۰٪)؛ پیش‌فرضِ روشن، با vatPct: 0 خاموش می‌شود */
  let vat = Number(pc.vatPct);
  if (!isFinite(vat) || vat < 0) vat = 10;
  if (vat > 0) { mult *= 1 + vat / 100; sur.push('مالیاتِ ارزش افزوده +' + pxFaNum(vat) + '٪'); }
  const zoneName = { in: 'درون‌استانی', adj: 'برون‌استانیِ همجوار', out: 'برون‌استانیِ غیرهمجوار' }[zone];
  const out = { cost: Math.round(costRial * mult / 10), service: t.label, zone: zoneName };
  out.note = 'تعرفهٔ رسمیِ پست ۱۴۰۵: ' + t.label + '، ' + zoneName + '، ' + tierNote + (sur.length ? '؛ ' + sur.join('، ') : '');
  return out;
}
/* هزینهٔ نهاییِ پستِ یک سفارش: سقفِ رایگان بالاتر از همه می‌ماند؛
   بعدش اگر تعرفه روشن بود نرخِ زنده، و در شکستِ هر مرحله نرخ‌نامهٔ پنل.
   v56 — items اگر داده شود، وزنِ واقعیِ سبد (وزنِ هر محصول × تعداد +
   وزنِ بسته‌بندیِ پنل) به موتورِ تعرفه می‌رود؛ محصولِ بی‌وزن در جمع
   شرکت نمی‌کند و اگر هیچ وزنی در کار نباشد، وزنِ پیش‌فرضِ پنل. */
async function cartWeightGrams(env, items) {
  if (!items || !items.length) return null;
  const products = await productsCfg(env);
  const pack = Number((await siteCfg(env)).postex && (await siteCfg(env)).postex.packagingGrams) || 0;
  let w = pack, any = false;
  for (const it of items) {
    const p = products.filter(x => x.id === it.id)[0];
    const pw = p && Number(p.weightGrams);
    if (isFinite(pw) && pw > 0) { w += pw * Math.max(1, Number(it.qty) || 1); any = true; }
  }
  return any ? w : null;
}
/* v58 — هزینهٔ بسته‌بندیِ انتخابیِ مشتری (تومان). پاکت پیش‌فرض است؛ اگر
   کارفرما هزینهٔ کارتن را در پنل بیشتر از صفر بگذارد، مشتری در ثبتِ سفارش
   می‌تواند کارتن انتخاب کند. نرخ‌نامهٔ پست خدمتِ بسته‌بندی را «بدونِ
   احتسابِ قیمتِ لفاف» می‌فروشد، پس این هزینه جدا از تعرفه است و در
   ضریب‌هایِ پست (حاشیهٔ احتیاط و مالیات) ضرب نمی‌شود. */
function pxPackCost(pc, type) {
  if (!pc) return 0;
  const v = Number(type === 'box' ? pc.boxCostToman : pc.packagingCostToman);
  return (isFinite(v) && v > 0) ? Math.round(v) : 0;
}
async function shippingFinal(env, cfg, province, city, itemsTotal, items, packaging) {
  const packType = packaging === 'box' ? 'box' : 'packet';
  const base = shippingCost(cfg, province, city, itemsTotal);
  const r = cfg && cfg.shippingRates;
  if (r && r.enabled && r.freeAbove && Number(itemsTotal) >= Number(r.freeAbove))
    return { shipping: base, packaging: 0, packagingType: packType, shipNote: '' };
  let ship = base, note = '';
  try {
    const w = items ? await cartWeightGrams(env, items) : null;
    const live = await tariffQuote(env, cfg, province, city, itemsTotal, w);
    if (live && live.cost > 0) { ship = live.cost; note = live.note || ''; }
  } catch (e) { /* تعرفه در دسترس نیست: نرخ‌نامهٔ پنل */ }
  return { shipping: ship, packaging: pxPackCost(cfg && cfg.postex, packType), packagingType: packType, shipNote: note };
}

/* ---------- حسابِ کاربریِ مشتری: رمز و نشست ----------
   رمز هرگز خام ذخیره نمی‌شود: PBKDF2-SHA256 با ۱۰۰هزار دور و
   نمکِ تصادفی (استانداردِ Web Crypto در Worker). نشست‌ها توکنِ
   تصادفیِ ۳۰ روزه‌اند که مرورگر با Bearer می‌فرستد. */
function bytesToB64(buf) {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s);
}
function b64ToBytes(s) {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
const PBKDF2_ITERS = 100000;
async function hashPassword(pass, saltB64) {
  const salt = saltB64 ? b64ToBytes(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt, iterations: PBKDF2_ITERS, hash: 'SHA-256' }, key, 256);
  return 'pbkdf2$' + PBKDF2_ITERS + '$' + bytesToB64(salt) + '$' + bytesToB64(bits);
}
async function verifyPassword(pass, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const calc = await hashPassword(pass, parts[2]);
  const a = calc.split('$')[3], b = parts[3];
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function newSessionToken() {
  const u = crypto.getRandomValues(new Uint8Array(24));
  let s = '';
  for (let i = 0; i < u.length; i++) s += u[i].toString(16).padStart(2, '0');
  return s;
}
const SESSION_TTL = 30 * 86400000; /* ۳۰ روز */

/* ساده‌ترین محافظِ ورود: شمارشِ شکست‌هایِ هر ایمیل در حافظهٔ ایزوله.
   کامل نیست (ایزوله‌ها موقت‌اند) اما حملاتِ سریعِ پشتِ‌سرهم را کند می‌کند. */
const loginFails = {};
function loginBlocked(email) {
  const f = loginFails[email];
  if (!f) return false;
  if (Date.now() - f.at > 600000) { delete loginFails[email]; return false; }
  return f.n >= 8;
}
function loginFail(email) {
  const f = loginFails[email] || { n: 0, at: Date.now() };
  f.n++; f.at = Date.now();
  loginFails[email] = f;
}

/* خواندنِ کاربر از توکنِ Bearer؛ null یعنی وارد نشده یا نشستِ منقضی.
   v60: ستونِ email در sessions نقشِ «کلیدِ کاربر» را دارد (ایمیل یا
   موبایل)؛ users هم با هر دو ستون جستجو می‌شود. */
async function sessionUser(env, request) {
  const m = (request.headers.get('Authorization') || '').match(/^Bearer ([0-9a-f]{48})$/);
  if (!m) return null;
  const s = await env.DB.prepare('SELECT email, expires_at FROM sessions WHERE token=?1').bind(m[1]).first();
  if (!s || s.expires_at < Date.now()) return null;
  return await env.DB.prepare('SELECT email, phone, name, family, national_id, card_number, created_at FROM users WHERE email=?1 OR phone=?1').bind(s.email).first();
}
async function newSession(env, email) {
  const token = newSessionToken();
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token,email,created_at,expires_at) VALUES (?1,?2,?3,?4)')
    .bind(token, email, now, now + SESSION_TTL).run();
  return token;
}

/* ============================================================
   v60 — ورود با شمارهٔ موبایل (کدِ تأیید پیامکی) و مشخصاتِ شخصی
   کاربرِ موبایلی در همان جدولِ users است؛ ستونِ email نقشِ «کلیدِ
   کاربر» را دارد: برایِ کاربرِ ایمیلی، خودِ ایمیل؛ برایِ کاربرِ
   موبایلی، شمارهٔ موبایل. ستونِ phone شمارهٔ واقعی را نگه می‌دارد.
   ============================================================ */

/* رقم‌های فارسی/عربی → لاتین (نامِ normDigits از قبل برایِ متنِ پیامکِ
   بانکی هست و نباید عوض شود؛ این یکی جدا است) */
function faDigitsToLatin(s) {
  return String(s || '')
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}
/* 09xxxxxxxxx — با ۹۸ هم که بنویسد درست می‌شود */
function normPhone(s) {
  let p = faDigitsToLatin(s).replace(/[\s\-()]/g, '');
  if (p.indexOf('+98') === 0) p = '0' + p.slice(3);
  else if (p.indexOf('98') === 0 && p.length === 12) p = '0' + p.slice(2);
  else if (p.indexOf('9') === 0 && p.length === 10) p = '0' + p;
  return /^[0-9]{11}$/.test(p) && p.indexOf('09') === 0 ? p : '';
}

/* کد ملی ایران: ۱۰ رقم، رقمِ کنترلی با الگوریتمِ رسمی */
function validNationalId(s) {
  const c = faDigitsToLatin(s);
  if (!/^[0-9]{10}$/.test(c)) return false;
  if (/^(\d)\1{9}$/.test(c)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(c[i]) * (10 - i);
  const r = sum % 11;
  const chk = Number(c[9]);
  return (r < 2) ? chk === r : chk === 11 - r;
}

/* شمارهٔ کارت: ۱۶ رقم با الگوریتمِ Luhn (با فاصله یا خط تیره هم که بنویسد) */
function validCardNumber(s) {
  const c = faDigitsToLatin(s).replace(/[\s\-]/g, '');
  if (!/^[0-9]{16}$/.test(c)) return false;
  let sum = 0;
  for (let i = 0; i < 16; i++) {
    let d = Number(c[i]);
    if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

/* جدولِ کدها و ستون‌هایِ تازهٔ users — یک بار در هر ایزوله */
let otpSchemaReady = false;
async function ensureOtpSchema(env) {
  if (otpSchemaReady) return;
  const stmts = [
    'CREATE TABLE IF NOT EXISTS otp_codes (phone TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)',
    'ALTER TABLE users ADD COLUMN phone TEXT',
    'ALTER TABLE users ADD COLUMN family TEXT DEFAULT \'\'',
    'ALTER TABLE users ADD COLUMN national_id TEXT DEFAULT \'\'',
    'ALTER TABLE users ADD COLUMN card_number TEXT DEFAULT \'\'',
    /* v63 — بایگانیِ سفارش: پرچمی رویِ خودِ سفارش در D1 تا همهٔ
       مدیرها همان بایگانی را ببینند */
    'ALTER TABLE orders ADD COLUMN archived INTEGER DEFAULT 0'
  ];
  for (const sql of stmts) {
    try { await env.DB.prepare(sql).run(); } catch (e) { /* ستون از قبل هست */ }
  }
  otpSchemaReady = true;
}

/* v70 — جدول‌هایِ گفتگویِ پشتیبانی؛ یک بار در هر ایزوله، خودکار */
let chatSchemaReady = false;
async function ensureChatSchema(env) {
  if (chatSchemaReady) return;
  const stmts = [
    "CREATE TABLE IF NOT EXISTS chat_threads (id TEXT PRIMARY KEY, name TEXT DEFAULT '', phone TEXT DEFAULT '', subject TEXT DEFAULT '', member_key TEXT DEFAULT '', status TEXT DEFAULT 'open', created_at INTEGER, updated_at INTEGER, admin_seen_at INTEGER DEFAULT 0, last_from TEXT DEFAULT '')",
    'CREATE TABLE IF NOT EXISTS chat_msgs (id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id TEXT NOT NULL, side TEXT NOT NULL, text TEXT DEFAULT \'\', img TEXT DEFAULT \'\', ts INTEGER NOT NULL)',
    'CREATE INDEX IF NOT EXISTS idx_chat_msgs_thread ON chat_msgs (thread_id, ts)'
  ];
  for (const sql of stmts) {
    try { await env.DB.prepare(sql).run(); } catch (e) { /* از قبل هست */ }
  }
  chatSchemaReady = true;
}

/* هشِ کد: SHA-256 با فلفلِ ثابت — کدِ ۶ رقمی با سقفِ ۵ تلاش و ۲ دقیقه
   انقضا در برابرِ حدس‌زدن محافظت می‌شود؛ فلفل، جدولِ دزدیده‌شده را
   هم بی‌فایده می‌کند. */
const OTP_PEPPER = 'nina-banooi-otp-v1';
async function hashOtp(phone, code) {
  const data = new TextEncoder().encode(phone + ':' + code + ':' + OTP_PEPPER);
  const bits = await crypto.subtle.digest('SHA-256', data);
  return bytesToB64(new Uint8Array(bits));
}

/* ارسالِ کد با قالبِ آمادهٔ آریانت (ready.otp). کلیدِ service_role
   فقط در Secret کلودفلر است (ARIANET_SMS_KEY) و هرگز به مرورگر
   نمی‌رسد. در خطا، کدِ خطایِ آریانت برگردانده می‌شود تا هنگامِ
   راه‌اندازی، علت از پیامِ پنل خوانده شود. */
const ARIANET_SMS_URL = 'https://pv301skbs0uy0zelyulg.baas.arianet.app/sms/v1/send';
async function sendOtpSms(env, phone, code) {
  if (!env.ARIANET_SMS_KEY) return { error: 'کلیدِ پیامک رویِ سرور تنظیم نشده است' };
  let r;
  try {
    r = await fetch(ARIANET_SMS_URL, {
      method: 'POST',
      headers: { 'apikey': env.ARIANET_SMS_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: phone, template: 'ready.otp', params: { app: 'بانویی', code: code, minutes: '2' } })
    });
  } catch (e) { return { error: 'اتصال به سرویسِ پیامک برقرار نشد' }; }
  let j = null;
  try { j = await r.json(); } catch (e) {}
  if (!r.ok) {
    const code2 = (j && (j.error && (j.error.code || j.error.message))) || (j && j.code) || ('HTTP ' + r.status);
    return { error: String(code2) };
  }
  return { ok: true };
}

const OTP_TTL_MS = 2 * 60000;        /* اعتبارِ کد: ۲ دقیقه */
const OTP_MAX_ATTEMPTS = 5;          /* سقفِ تلاش برایِ هر کد */
const OTP_RESEND_MS = 60000;         /* فاصلهٔ دو درخواستِ پشتِ‌سرهم */
const OTP_HOURLY_CAP = 5;            /* سقفِ کد در ساعت برایِ هر شماره */

/* ---------- اقلام: تطبیق با محصولاتِ واقعیِ سایت ---------- */
async function priceItems(env, rawItems, buyer) {
  const cfg = await siteCfg(env);
  const products = await productsCfg(env);
  const out = [];
  let itemsTotal = 0;
  for (const it of (rawItems || [])) {
    const p = products.filter(x => x.id === it.id)[0];
    if (!p) return { error: 'محصولی با شناسهٔ ' + it.id + ' پیدا نشد' };
    const qty = Math.max(1, Math.min(20, Number(it.qty) || 1));
    out.push({ id: p.id, name: p.name, price: p.price, qty: qty, size: it.size || '', color: it.color || '' });
    itemsTotal += p.price * qty;
  }
  if (!out.length) return { error: 'سبدِ خالی است' };
  const b = buyer || {};
  /* v44 — هزینهٔ پست: اگر تعرفه روشن باشد نرخِ زنده، وگرنه نرخ‌نامهٔ پنل
     (shippingFinal سقفِ رایگان و fallback را خودش مدیریت می‌کند)
     v56 — اقلام هم می‌رود تا وزنِ واقعیِ سبد در تعرفه لحاظ شود
     v58 — بسته‌بندیِ انتخابیِ مشتری (پاکت/کارتن) جدا از تعرفه برمی‌گردد */
  const ship = await shippingFinal(env, cfg, b.province, b.city, itemsTotal, out, b.packaging);
  return {
    items: out, itemsTotal: itemsTotal,
    shipping: ship.shipping, packaging: ship.packaging,
    packagingType: ship.packagingType, shipNote: ship.shipNote
  };
}

/* ---------- وب‌پوش برای مدیران (v41) ----------
   اعلانِ مرورگری (Web Push استاندارد) به همهٔ مدیرانی که در پنل
   «فعال‌سازی اعلان‌ها» را زده‌اند. رمزنگاری بر اساس RFC 8291
   (aes128gcm) و هویتِ سرور با VAPID (RFC 8292) — هر دو با
   Web Cryptoِ خودِ Worker، بدونِ هیچ کتابخانهٔ بیرونی.
   کلیدِ عمومی VAPID در کد است (عمومی بودنِ آن مشکلی ندارد)؛
   کلیدِ خصوصی در Secret به نامِ VAPID_PRIVATE_KEY (متنِ JWK). */
const PUSH_PUBLIC_KEY = 'BE3XGzdm5m9aAoUHn6ACIYmuaGEY8vvKuttCt88--zhmCZxvYb8TDSWrh5FdzyRyLuUt9fgf47osa9hvUWOPCMg';
const PUSH_SUB_MAILTO = 'mailto:admin@banooi.ir';

function b64uEnc(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64uDec(s) {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function concatBytes() {
  let n = 0;
  for (const a of arguments) n += a.length;
  const out = new Uint8Array(n);
  let at = 0;
  for (const a of arguments) { out.set(a, at); at += a.length; }
  return out;
}
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: salt, info: info }, key, len * 8));
}

/* JWTِ VAPID با امضایِ ES256 (ECDSA P-256) — Web Crypto امضا را به
   شکلِ خامِ r||s می‌دهد که دقیقاً همان چیزی است که JWT می‌خواهد. */
async function vapidJwt(endpointOrigin, privJwk) {
  const enc = new TextEncoder();
  const head = b64uEnc(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const pay = b64uEnc(enc.encode(JSON.stringify({
    aud: endpointOrigin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: PUSH_SUB_MAILTO
  })));
  const input = head + '.' + pay;
  const key = await crypto.subtle.importKey('jwk', privJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(input)));
  return input + '.' + b64uEnc(sig);
}

/* رمزنگاریِ پیام به شکلِ aes128gcm (RFC 8188/8291):
   ECDHِ گذرا با کلیدِ عمومیِ مشترک‌کننده، مشتقِ کلیدها با HKDF،
   و سرصفحهٔ aes128gcm (نمک + طولِ رکورد + کلیدِ عمومیِ گذرا). */
async function encryptAes128gcm(payload, recvP256dh, recvAuth) {
  const enc = new TextEncoder();
  const recvRaw = b64uDec(recvP256dh);
  const recvPub = await crypto.subtle.importKey('raw', recvRaw, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: recvPub }, eph.privateKey, 256));
  const ephPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const auth = b64uDec(recvAuth);
  const info = concatBytes(enc.encode('WebPush: info'), new Uint8Array([0]), recvRaw, ephPub);
  const ikm = await hkdf(auth, secret, info, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const record = concatBytes(payload, new Uint8Array([2])); /* جداکنندهٔ بالشتک */
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']),
    record));
  const header = new Uint8Array(86); /* 16 نمک + 4 طولِ رکورد + 1 طولِ کلید + 65 کلیدِ گذرا */
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = 65;
  header.set(ephPub, 21);
  return concatBytes(header, ct);
}

/* ارسالِ یک اعلان به یک اشتراک؛ 404/410 یعنی اشتراکِ مرده → حذف */
async function sendWebPush(env, sub, payload) {
  const privJwk = JSON.parse(env.VAPID_PRIVATE_KEY);
  const jwt = await vapidJwt(new URL(sub.endpoint).origin, privJwk);
  const body = await encryptAes128gcm(payload, sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Authorization': 'vapid t=' + jwt + ', k=' + PUSH_PUBLIC_KEY,
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      'TTL': '2419200'
    },
    body: body
  });
  return res.status;
}

/* اعلان به همهٔ مدیران؛ هرگز سفارش را نمی‌شکند: همهٔ خطاها خورده می‌شوند */
async function notifyAdmins(env, title, text, url) {
  if (!env.VAPID_PRIVATE_KEY) return { sent: 0, skipped: 'کلیدِ VAPID تنظیم نشده' };
  try {
    const { results } = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subs').all();
    const payload = new TextEncoder().encode(JSON.stringify({
      title: title, body: text || '', url: url || '/admin/index.html'
    }));
    let sent = 0;
    for (const s of (results || [])) {
      try {
        const st = await sendWebPush(env, s, payload);
        if (st >= 200 && st < 300) sent++;
        else if (st === 404 || st === 410) {
          await env.DB.prepare('DELETE FROM push_subs WHERE endpoint=?1').bind(s.endpoint).run();
        }
      } catch (e) {}
    }
    return { sent: sent };
  } catch (e) {
    return { sent: 0, error: String(e && e.message) };
  }
}
/* فقط برایِ تست: رمزنگاری و JWT باید مستقل هم درست دربیایند */
export const __push = { vapidJwt, encryptAes128gcm, b64uEnc, b64uDec, shippingCost, normFa };
/* پاک‌کردنِ کشِ پیکربندی بینِ آزمایش‌ها */
export function __resetCaches() {
  cfgCache = { at: 0, data: null }; prodCache = { at: 0, list: null };
  /* v55 — پستکس حذف شد؛ کشِ خارجی‌ای نمانده که پاک شود */
}
/* اعلانِ پس‌زمینه: جوابِ درخواست را نگه نمی‌دارد */
function pushLater(ctx, env, title, text, url) {
  try { if (ctx && ctx.waitUntil) ctx.waitUntil(notifyAdmins(env, title, text, url)); } catch (e) {}
}

/* ---------- v66 — اعلانِ پیامکیِ مدیر (اختیاری) ----------
   تنظیمش در پنل ذخیره می‌شود (جدولِ content، کلیدِ admin_settings:
   روشن/خاموش + شمارهٔ مدیر) و از همان سرویسِ پیامکِ آریانت می‌رود.
   قالب‌ها در آریانت ثابت و تأییدشده‌اند: admin.neworder و admin.paid؛
   فقط مقادیرِ کوتاه (کدِ سفارش، مبلغ) متغیرند. هرگز جلوی سفارش یا
   تأییدِ پرداخت را نمی‌گیرد؛ خطایش فقط لاگ می‌شود. */
async function getNotifyCfg(env) {
  try {
    const s = await env.DB.prepare("SELECT json FROM content WHERE key='admin_settings'").first();
    if (!s) return null;
    const c = JSON.parse(s.json);
    return (c && c.on && c.phone) ? c : null;
  } catch (e) { return null; }
}
async function sendAdminSms(env, template, params) {
  try {
    const c = await getNotifyCfg(env);
    if (!c || !env.ARIANET_SMS_KEY) return;
    await fetch(env.ARIANET_SMS_URL || 'https://pv301skbs0uy0zelyulg.baas.arianet.app/sms/v1/send', {
      method: 'POST',
      headers: { 'apikey': env.ARIANET_SMS_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: c.phone, template: template, params: params || {} })
    });
  } catch (e) { /* اعلان است؛ خطایش نباید چیزی را بشکند */ }
}
function smsLater(ctx, env, template, params) {
  try { if (ctx && ctx.waitUntil) ctx.waitUntil(sendAdminSms(env, template, params)); } catch (e) {}
}

/* ---------- روتر ---------- */
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const path = url.pathname.replace(/\/+$/, '');

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: Object.assign(cors(origin), { 'Cache-Control': 'no-store' }) });
    if (!path.startsWith('/api/')) return json({ error: 'not found' }, 404, origin);

    try {
      /* سلام */
      if (path === '/api/health' && request.method === 'GET') {
        const { results } = await env.DB.prepare('SELECT 1 AS ok').all();
        return json({ ok: true, db: results[0].ok === 1 }, 200, origin);
      }

      /* ---------- مشتری: ثبتِ سفارش ---------- */
      if (path === '/api/orders' && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        if (!body) return json({ error: 'بدنهٔ درخواست نامعتبر است' }, 400, origin);
        const b = body.buyer || {};
        if (!b.name || String(b.name).trim().length < 3) return json({ error: 'نام را کامل بنویس' }, 400, origin);
        if (!validPhone(b.phone)) return json({ error: 'شمارهٔ موبایل نامعتبر است' }, 400, origin);
        if (!b.address || String(b.address).trim().length < 10) return json({ error: 'نشانی را کامل بنویس' }, 400, origin);
        const buyerEmail = String(b.email || '').trim().toLowerCase();
        if (b.email && !validEmail(buyerEmail)) return json({ error: 'ایمیل نامعتبر است' }, 400, origin);

        const priced = await priceItems(env, body.items, b);
        if (priced.error) return json({ error: priced.error }, 400, origin);

        const code = newCode();
        const off = uniqueOffset(code);
        /* v58 — فاکتورِ شفاف: هزینهٔ بسته‌بندی جدا از تعرفهٔ پست می‌آید تا
           مشتری در صفحهٔ پرداخت ببیند بابتِ چه چیزی پرداخت می‌کند */
        const pricing = {
          itemsTotal: priced.itemsTotal,
          shipping: priced.shipping,
          packaging: priced.packaging || 0,
          packagingType: priced.packagingType || 'packet',
          offset: off,
          payAmount: priced.itemsTotal + priced.shipping + (priced.packaging || 0) + off
        };
        const now = Date.now();
        await env.DB.prepare(
          'INSERT INTO orders (code,status,items,pricing,buyer_name,buyer_phone,buyer_province,buyer_city,buyer_address,buyer_note,buyer_email,created_at,expires_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)'
        ).bind(
          code, 'created', JSON.stringify(priced.items), JSON.stringify(pricing),
          String(b.name).trim(), normDigits(b.phone), b.province || '', b.city || '',
          String(b.address).trim(), b.note || '', buyerEmail, now, now + ORDER_TTL_HOURS * 3600000, now
        ).run();

        pushLater(ctx, env, 'سفارشِ جدید ثبت شد',
          code + ' — ' + pricing.payAmount + ' تومان — ' + String(b.name).trim(), '/admin/index.html');
        smsLater(ctx, env, 'admin.neworder', { code: code, amount: String(pricing.payAmount) });
        return json({ ok: true, code: code, pricing: pricing, expiresAt: now + ORDER_TTL_HOURS * 3600000 }, 200, origin);
      }

      /* ---------- مشتری: ثبتِ سفارشِ محلی (v47) ----------
         وقتی اینترنتِ خریدار قطع بوده، سفارش با کدِ محلی ساخته شده و
         مبلغِ انگشت‌نگارش را دیده و شاید پرداخته است. این مسیر همان
         سفارش را با همان کد در D1 ثبت می‌کند تا در پنل دیده شود و
         واریزی‌اش با تطبیقِ مبلغ پیدا شود. فرمولِ کد و انگشت‌نگارِ
         سمتِ مرورگر با سرور یکی است، پس مبلغِ دیده‌شده همان مبلغِ
         نهایی است؛ قیمتِ کالاها این‌جا دوباره از products.json
         تطبیق داده می‌شود. تکراری بودنِ کد بی‌خطر است (idempotent). */
      if (path === '/api/orders/register-local' && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        if (!body || !/^N-[A-Z0-9]{6,8}$/.test(String(body.code || '')))
          return json({ error: 'کدِ سفارش نامعتبر است' }, 400, origin);
        const b = body.buyer || {};
        if (!b.name || String(b.name).trim().length < 3) return json({ error: 'نام را کامل بنویس' }, 400, origin);
        if (!validPhone(b.phone)) return json({ error: 'شمارهٔ موبایل نامعتبر است' }, 400, origin);
        if (!b.address || String(b.address).trim().length < 10) return json({ error: 'نشانی را کامل بنویس' }, 400, origin);
        const buyerEmail = String(b.email || '').trim().toLowerCase();
        if (b.email && !validEmail(buyerEmail)) return json({ error: 'ایمیل نامعتبر است' }, 400, origin);

        const ex = await env.DB.prepare('SELECT code,pricing FROM orders WHERE code=?1').bind(String(body.code)).first();
        if (ex) return json({ ok: true, existed: true, code: ex.code, pricing: JSON.parse(ex.pricing) }, 200, origin);

        const priced = await priceItems(env, body.items, b);
        if (priced.error) return json({ error: priced.error }, 400, origin);

        const code = String(body.code);
        const off = uniqueOffset(code);
        const pricing = {
          itemsTotal: priced.itemsTotal,
          shipping: priced.shipping,
          packaging: priced.packaging || 0,
          packagingType: priced.packagingType || 'packet',
          offset: off,
          payAmount: priced.itemsTotal + priced.shipping + (priced.packaging || 0) + off
        };
        const now = Date.now();
        const createdAt = Number(body.created) || now;
        const expiresAt = createdAt + ORDER_TTL_HOURS * 3600000;
        await env.DB.prepare(
          'INSERT INTO orders (code,status,items,pricing,buyer_name,buyer_phone,buyer_province,buyer_city,buyer_address,buyer_note,buyer_email,created_at,expires_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)'
        ).bind(
          code, 'created', JSON.stringify(priced.items), JSON.stringify(pricing),
          String(b.name).trim(), normDigits(b.phone), b.province || '', b.city || '',
          String(b.address).trim(), b.note || '', buyerEmail, createdAt, expiresAt, now
        ).run();

        pushLater(ctx, env, 'سفارشِ محلی ثبت شد',
          code + ' — ' + pricing.payAmount + ' تومان — ' + String(b.name).trim() + ' (ساخته‌شده در قطعیِ شبکه، حالا به سرور رسید)', '/admin/index.html');
        smsLater(ctx, env, 'admin.neworder', { code: code, amount: String(pricing.payAmount) });
        return json({ ok: true, code: code, pricing: pricing, expiresAt: expiresAt }, 200, origin);
      }

      /* ---------- مشتری: وضعیتِ عمومیِ سفارش (بدونِ PII) ---------- */
      const mStatus = path.match(/^\/api\/orders\/([A-Z0-9-]+)$/);
      if (mStatus && request.method === 'GET') {
        const o = await env.DB.prepare('SELECT code,status,note,tracking,updated_at,expires_at FROM orders WHERE code=?1')
          .bind(mStatus[1]).first();
        if (!o) return json({ error: 'سفارش پیدا نشد' }, 404, origin);
        return json({ code: o.code, status: o.status, note: o.note, tracking: o.tracking, updated: o.updated_at, expiresAt: o.expires_at }, 200, origin);
      }

      /* ---------- مشتری: «پرداخت کردم» ---------- */
      const mPaid = path.match(/^\/api\/orders\/([A-Z0-9-]+)\/declared$/);
      if (mPaid && request.method === 'POST') {
        const o = await env.DB.prepare('SELECT status,expires_at FROM orders WHERE code=?1').bind(mPaid[1]).first();
        if (!o) return json({ error: 'سفارش پیدا نشد' }, 404, origin);
        if (o.status !== 'created') return json({ ok: true, status: o.status }, 200, origin);
        if (Date.now() > o.expires_at) return json({ error: 'مهلتِ پرداخت تمام شده' }, 410, origin);
        await env.DB.prepare("UPDATE orders SET status='sent', updated_at=?2 WHERE code=?1").bind(mPaid[1], Date.now()).run();
        pushLater(ctx, env, 'مشتری گفت پرداخت کرده',
          'سفارشِ ' + mPaid[1] + ' را «پرداخت کردم» اعلام کرد؛ رسید را بررسی کن.', '/admin/index.html');
        return json({ ok: true, status: 'sent' }, 200, origin);
      }

      /* ---------- مشتری: ارسالِ رسیدِ پرداخت (متنِ پیامکِ بانکی، ترجیحاً) ----------
         دیگر واتساپ لازم نیست: خریدار متنِ پیامکی که بانک فرستاده را
         همین‌جا می‌چسباند (عکس هم اختیاری). تأییدِ نهایی با تطبیقِ
         مبلغِ انگشت‌نگار از مسیرِ /api/admin/sms می‌آید. */
      const mReceipt = path.match(/^\/api\/orders\/([A-Z0-9-]+)\/receipt$/);
      if (mReceipt && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        if (!body) return json({ error: 'بدنهٔ درخواست نامعتبر است' }, 400, origin);
        const text = String(body.text || '').trim();
        const img = String(body.image || '');
        if (!text && !img) return json({ error: 'متنِ رسید یا عکسِ رسید را بفرست' }, 400, origin);
        if (text.length > 4000) return json({ error: 'متنِ رسید خیلی بلند است' }, 400, origin);
        if (img && !/^data:image\/(png|jpe?g|webp);base64,/.test(img)) return json({ error: 'عکسِ رسید نامعتبر است' }, 400, origin);
        if (img.length > 420000) return json({ error: 'حجمِ عکسِ رسید زیاد است؛ متنِ پیامکِ بانک را بفرست' }, 413, origin);
        const o = await env.DB.prepare('SELECT status FROM orders WHERE code=?1').bind(mReceipt[1]).first();
        if (!o) return json({ error: 'سفارش پیدا نشد' }, 404, origin);
        if (o.status !== 'created' && o.status !== 'sent') return json({ ok: true, status: o.status }, 200, origin);
        const st = o.status === 'created' ? 'sent' : o.status;
        await env.DB.prepare('UPDATE orders SET status=?2, receipt_text=?3, receipt_img=?4, updated_at=?5 WHERE code=?1')
          .bind(mReceipt[1], st, text, img, Date.now()).run();
        pushLater(ctx, env, 'رسیدِ پرداخت آمد',
          'سفارشِ ' + mReceipt[1] + (text ? ' — متنِ پیامکِ بانکی' : ' — عکسِ رسید') , '/admin/index.html');
        return json({ ok: true, status: st }, 200, origin);
      }

      /* ---------- حسابِ کاربریِ مشتری: ورود با ایمیل ----------
         ثبت‌نام و ورود: ایمیل + رمز (حداقل ۶ نویسه). جواب، توکنِ نشستِ
         ۳۰ روزه است که مرورگر در localStorage نگه می‌دارد و با Bearer
         می‌فرستد. سفارش‌هایی که با همین ایمیل ثبت شده باشند در
         GET /api/me/orders برمی‌گردند (فقط برایِ خودِ کاربر). */
      if (path === '/api/auth/register' && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        if (!body) return json({ error: 'بدنهٔ درخواست نامعتبر است' }, 400, origin);
        const email = String(body.email || '').trim().toLowerCase();
        const pass = String(body.password || '');
        const name = String(body.name || '').trim().slice(0, 60);
        if (!validEmail(email)) return json({ error: 'ایمیل را درست بنویس' }, 400, origin);
        if (pass.length < 6) return json({ error: 'رمزِ عبور باید دست‌کم ۶ نویسه باشد' }, 400, origin);
        const exists = await env.DB.prepare('SELECT email FROM users WHERE email=?1').bind(email).first();
        if (exists) return json({ error: 'با این ایمیل قبلاً حساب ساخته شده؛ وارد شو' }, 409, origin);
        const now = Date.now();
        await env.DB.prepare('INSERT INTO users (email,name,pass,created_at) VALUES (?1,?2,?3,?4)')
          .bind(email, name, await hashPassword(pass), now).run();
        const token = await newSession(env, email);
        return json({ ok: true, token: token, email: email, name: name }, 200, origin);
      }

      if (path === '/api/auth/login' && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        if (!body) return json({ error: 'بدنهٔ درخواست نامعتبر است' }, 400, origin);
        const email = String(body.email || '').trim().toLowerCase();
        if (!validEmail(email)) return json({ error: 'ایمیل را درست بنویس' }, 400, origin);
        if (loginBlocked(email)) return json({ error: 'تلاش‌هایِ زیاد؛ چند دقیقه بعد دوباره' }, 429, origin);
        const u = await env.DB.prepare('SELECT email, name, pass FROM users WHERE email=?1').bind(email).first();
        if (!u || !(await verifyPassword(String(body.password || ''), u.pass))) {
          loginFail(email);
          return json({ error: 'ایمیل یا رمزِ عبور درست نیست' }, 401, origin);
        }
        delete loginFails[email];
        const token = await newSession(env, email);
        return json({ ok: true, token: token, email: u.email, name: u.name || '' }, 200, origin);
      }

      if (path === '/api/auth/logout' && request.method === 'POST') {
        const m = (request.headers.get('Authorization') || '').match(/^Bearer ([0-9a-f]{48})$/);
        if (m) await env.DB.prepare('DELETE FROM sessions WHERE token=?1').bind(m[1]).run();
        return json({ ok: true }, 200, origin);
      }

      /* ---------- v60: ورود با موبایل (کدِ تأیید پیامکی) ---------- */

      /* گامِ ۱: درخواستِ کد. کدِ ۶ رقمی می‌سازد، هشش را ۲ دقیقه در D1
         می‌گذارد و با قالبِ ready.otp آریانت می‌فرستد. */
      if (path === '/api/auth/otp/request' && request.method === 'POST') {
        await ensureOtpSchema(env);
        const body = await request.json().catch(() => null);
        const phone = normPhone(body && body.phone);
        if (!phone) return json({ error: 'شمارهٔ موبایل را درست بنویس (مثلِ ۰۹۱۲۳۴۵۶۷۸۹)' }, 400, origin);
        const now = Date.now();
        const last = await env.DB.prepare('SELECT created_at FROM otp_codes WHERE phone=?1').bind(phone).first();
        if (last && now - last.created_at < OTP_RESEND_MS) {
          return json({ error: 'کد همین حالا فرستاده شد؛ یک دقیقه صبر کن' }, 429, origin);
        }
        const hourly = await env.DB.prepare(
          'SELECT COUNT(*) AS n FROM otp_codes WHERE phone=?1 AND created_at>?2'
        ).bind(phone, now - 3600000).first();
        if (hourly && hourly.n >= OTP_HOURLY_CAP) {
          return json({ error: 'تعدادِ کدهایِ این ساعت پر شده؛ بعداً دوباره' }, 429, origin);
        }
        const code = String(Math.floor(100000 + Math.random() * 900000));
        await env.DB.prepare(
          'INSERT INTO otp_codes (phone,code_hash,expires_at,attempts,created_at) VALUES (?1,?2,?3,0,?4) ' +
          'ON CONFLICT(phone) DO UPDATE SET code_hash=?2, expires_at=?3, attempts=0, created_at=?4'
        ).bind(phone, await hashOtp(phone, code), now + OTP_TTL_MS, now).run();
        const sms = await sendOtpSms(env, phone, code);
        if (sms.error) return json({ error: 'پیامک فرستاده نشد؛ به پشتیبانی خبر بده', smsError: sms.error }, 502, origin);
        return json({ ok: true }, 200, origin);
      }

      /* گامِ ۲: تأییدِ کد. کاربرِ موجود وارد می‌شود؛ کاربرِ تازه ساخته
         می‌شود (مشخصاتش بعداً در فرمِ ثبت‌نام کامل می‌شود). */
      if (path === '/api/auth/otp/verify' && request.method === 'POST') {
        await ensureOtpSchema(env);
        const body = await request.json().catch(() => null);
        const phone = normPhone(body && body.phone);
        const code = faDigitsToLatin(body && body.code).replace(/[^0-9]/g, '');
        if (!phone) return json({ error: 'شمارهٔ موبایل نامعتبر است' }, 400, origin);
        if (!/^[0-9]{6}$/.test(code)) return json({ error: 'کدِ ۶ رقمی را وارد کن' }, 400, origin);
        const row = await env.DB.prepare('SELECT code_hash, expires_at, attempts FROM otp_codes WHERE phone=?1').bind(phone).first();
        if (!row) return json({ error: 'اول کد بگیر' }, 400, origin);
        if (row.expires_at < Date.now()) return json({ error: 'کد منقضی شد؛ دوباره بگیر' }, 400, origin);
        if (row.attempts >= OTP_MAX_ATTEMPTS) return json({ error: 'تلاش‌هایِ زیاد؛ کدِ تازه بگیر' }, 429, origin);
        const good = row.code_hash === await hashOtp(phone, code);
        if (!good) {
          await env.DB.prepare('UPDATE otp_codes SET attempts=attempts+1 WHERE phone=?1').bind(phone).run();
          return json({ error: 'کد درست نیست' }, 401, origin);
        }
        await env.DB.prepare('DELETE FROM otp_codes WHERE phone=?1').bind(phone).run();
        let u = await env.DB.prepare('SELECT email, phone, name, family, national_id, card_number, created_at FROM users WHERE email=?1 OR phone=?1').bind(phone).first();
        let isNew = false;
        if (!u) {
          isNew = true;
          await env.DB.prepare('INSERT INTO users (email,name,pass,created_at,phone) VALUES (?1,\'\',\'otp\',?2,?3)')
            .bind(phone, Date.now(), phone).run();
          u = await env.DB.prepare('SELECT email, phone, name, family, national_id, card_number, created_at FROM users WHERE email=?1').bind(phone).first();
        }
        const token = await newSession(env, u.email);
        return json({
          ok: true, token: token, isNew: isNew,
          phone: u.phone || phone, name: u.name || '', family: u.family || '',
          profileComplete: !!(u.name && u.family && u.national_id)
        }, 200, origin);
      }

      if (path === '/api/me' && request.method === 'GET') {
        const u = await sessionUser(env, request);
        if (!u) return json({ error: 'وارد نشده‌ای' }, 401, origin);
        return json({
          ok: true, email: u.email.indexOf('@') !== -1 ? u.email : '', phone: u.phone || '',
          name: u.name || '', family: u.family || '',
          nationalId: u.national_id || '', cardNumber: u.card_number || '',
          created: u.created_at
        }, 200, origin);
      }

      /* v60: ذخیرهٔ مشخصاتِ شخصی (ثبت‌نام و ویرایشِ بعدی) */
      if (path === '/api/me/profile' && request.method === 'PUT') {
        const u = await sessionUser(env, request);
        if (!u) return json({ error: 'وارد نشده‌ای' }, 401, origin);
        const body = await request.json().catch(() => null);
        if (!body) return json({ error: 'بدنهٔ درخواست نامعتبر است' }, 400, origin);
        const name = String(body.name || '').trim().slice(0, 40);
        const family = String(body.family || '').trim().slice(0, 40);
        const nid = faDigitsToLatin(body.national_id);
        const card = faDigitsToLatin(body.cardNumber);
        const email = String(body.email || '').trim().toLowerCase();
        if (!name || !family) return json({ error: 'نام و نام خانوادگی را بنویس' }, 400, origin);
        if (!validNationalId(nid)) return json({ error: 'کد ملی ۱۰ رقمی درست نیست' }, 400, origin);
        if (card && !validCardNumber(card)) return json({ error: 'شمارهٔ کارت ۱۶ رقمی درست نیست' }, 400, origin);
        if (email && !validEmail(email)) return json({ error: 'ایمیل را درست بنویس' }, 400, origin);
        /* کاربرِ موبایلی که ایمیل داد و ایمیلش هنوز خالی است: ایمیل، کلیدِ
           کاربر می‌شود (اگر قبلاً کسی با آن ایمیل حساب نساخته باشد) */
        const setEmail = email && u.email.indexOf('@') === -1;
        if (setEmail) {
          const dup = await env.DB.prepare('SELECT email FROM users WHERE email=?1').bind(email).first();
          if (dup) return json({ error: 'با این ایمیل قبلاً حساب ساخته شده' }, 409, origin);
        }
        const sets = ['name=?1', 'family=?2', 'national_id=?3', 'card_number=?4'];
        const binds = [name, family, nid, card];
        if (setEmail) { sets.push('email=?' + (binds.length + 1)); binds.push(email); }
        binds.push(u.email);
        await env.DB.prepare('UPDATE users SET ' + sets.join(', ') + ' WHERE email=?' + binds.length).bind(...binds).run();
        return json({ ok: true, name: name, family: family, nationalId: nid, cardNumber: card, email: setEmail ? email : (u.email.indexOf('@') !== -1 ? u.email : '') }, 200, origin);
      }

      /* سفارش‌هایِ من: هر سفارشی که هنگامِ خرید با این ایمیل ثبت شده باشد.
         شکلِ داده مثلِ فهرستِ مدیر است، اما فقط برایِ خودِ کاربر و فقط
         سفارش‌هایِ ایمیلِ خودش. */
      if (path === '/api/me/orders' && request.method === 'GET') {
        const u = await sessionUser(env, request);
        if (!u) return json({ error: 'وارد نشده‌ای' }, 401, origin);
        const { results } = await env.DB.prepare(
          'SELECT * FROM orders WHERE buyer_email=?1 OR buyer_phone=?1 ORDER BY created_at DESC LIMIT 100'
        ).bind(u.email).all();
        const orders = (results || []).map(function (o) {
          let items = [], pricing = null;
          try { items = JSON.parse(o.items); } catch (e) {}
          try { pricing = JSON.parse(o.pricing); } catch (e) {}
          return {
            code: o.code, status: o.status, items: items, pricing: pricing,
            buyer: { name: o.buyer_name, phone: o.buyer_phone, province: o.buyer_province, city: o.buyer_city, address: o.buyer_address, note: o.buyer_note },
            note: o.note, tracking: o.tracking,
            paidAt: o.paid_at || 0,
            created: o.created_at, expiresAt: o.expires_at, updated: o.updated_at
          };
        });
        return json({ ok: true, orders: orders }, 200, origin);
      }

      /* ---------- محتوا (فاز ۲): خواندنِ عمومی؛ ۴۰۴ یعنی هنوز منتشر نشده و سایت به فایلِ ریپو برمی‌گردد ---------- */
      /* v33: همهٔ محتوایِ عمومیِ منتشرشده در «یک» درخواست. رویِ اینترنتِ کندِ
         اپراتورها هر رفت‌وبرگشتِ اضافه ۲ تا ۵ ثانیه است؛ صفحهٔ اصلی تا ۶
         درخواستِ محتوا داشت (site، products، testimonials، ...) که حالا
         یک درخواستِ واحد جای همه را می‌گیرد. کلیدهایِ منتشرنشده در جواب
         نیستند و فرانت مستقیم به فایلِ ریپو برمی‌گردد. */
      if (path === '/api/content/all' && request.method === 'GET') {
        const { results } = await env.DB.prepare('SELECT key, json, updated_at FROM content ORDER BY key').all();
        const content = {};
        (results || []).forEach(function (r) {
          if (PUBLIC_CONTENT_KEYS.indexOf(r.key) === -1 || r.key === 'orders') return;
          try { content[r.key] = { updated: r.updated_at, data: JSON.parse(r.json) }; } catch (e) {}
        });
        return json({ ok: true, content: content }, 200, origin);
      }
      const mContent = path.match(/^\/api\/content\/([a-z]+)$/);
      if (mContent && request.method === 'GET') {
        if (PUBLIC_CONTENT_KEYS.indexOf(mContent[1]) === -1) return json({ error: 'کلیدِ محتوا نامعتبر است' }, 400, origin);
        const row = await env.DB.prepare('SELECT json, updated_at FROM content WHERE key=?1').bind(mContent[1]).first();
        if (!row) return json({ error: 'محتوایی با این کلید منتشر نشده' }, 404, origin);
        return json({ ok: true, key: mContent[1], updated: row.updated_at, data: JSON.parse(row.json) }, 200, origin);
      }

      /* ---------- وب‌پوش: کلیدِ عمومیِ VAPID (عمومی است) ---------- */
      if (path === '/api/push/key' && request.method === 'GET') {
        return json({ ok: true, publicKey: PUSH_PUBLIC_KEY }, 200, origin);
      }

      /* ---------- v55/v56: نرخِ ارسال از تعرفهٔ رسمیِ پست — عمومی، فقطخواندنی ----------
         پارامترها: province، city (نامِ فارسیِ همان که فرمِ خرید می‌فرستد)
         و total (جمعِ کالاها به تومان) و weight (وزنِ سبد به گرم، اختیاری؛
         v56). جواب: نرخِ پنل و اگر تعرفهٔ روشن باشد نرخِ محاسبه‌شدهٔ
         داخلی؛ هر شکست بی‌صدا به نرخ‌نامه برمی‌گردد. هیچ API بیرونی‌ای
         در کار نیست. */
      if (path === '/api/shipping/quote' && request.method === 'GET') {
        const cfg = await siteCfg(env);
        const province = url.searchParams.get('province') || '';
        const city = url.searchParams.get('city') || '';
        const total = Number(url.searchParams.get('total')) || 0;
        const weight = Number(url.searchParams.get('weight')) || 0;
        const packaging = url.searchParams.get('packaging') === 'box' ? 'box' : 'packet';   /* v58 */
        const panel = shippingCost(cfg, province, city, total);
        const r = cfg && cfg.shippingRates;
        const free = !!(r && r.enabled && r.freeAbove && total >= Number(r.freeAbove));
        let live = null;
        let liveReason = null;
        if (!free) {
          try { live = await tariffQuote(env, cfg, province, city, total, weight); }
          catch (e) {
            live = null;
            /* دلیلِ «نرخ نیامد» در جواب می‌آید (بدونِ هیچ رازِ حساس)؛
               تعرفهٔ خاموش دلیل نیست، حالتِ عادی است و گزارش نمی‌شود */
            if (e && e.reason !== 'postex_off') {
              liveReason = (e && e.message) || String((e && e.reason) || 'خطا');
            }
          }
        }
        /* v58 — بسته‌بندی جدا از تعرفه: live.cost فقط پست است، live.total با
           بسته‌بندی. ارسالِ رایگان یعنی بسته‌بندی هم پایِ فروشگاه. */
        const pack = free ? 0 : pxPackCost(cfg && cfg.postex, packaging);
        if (live) { live.packaging = pack; live.total = live.cost + pack; }
        const outQ = { ok: true, free: free, panel: panel, packaging: pack, live: free ? null : live };
        if (live && live.note) outQ.note = live.note;
        if (liveReason) outQ.liveReason = liveReason;
        return json(outQ, 200, origin);
      }

      /* ============================================================
         v70 — گفتگویِ پشتیبانیِ آنلاین
         مهمان: نامِ خانوادگی + موبایل + موضوع → شروعِ گفتگو.
         عضو: فقط موضوع (نام و موبایل از نشست).
         عکس: data URLِ فشرده (سمتِ مرورگر) — سقفِ ۳۰۰ هزارِ نویسه.
         پایانِ گفتگو: هم مشتری (POST /api/chat/end) هم مدیر.
         شناسهٔ گفتگو کدی کم‌تکرار است؛ خواندنش با خودِ شناسه مجاز است.
         ============================================================ */
      if (path.startsWith('/api/chat') || path.startsWith('/api/admin/chat')) {
        await ensureChatSchema(env);
      }

      if (path === '/api/chat/start' && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        if (!body) return json({ error: 'بدنهٔ درخواست نامعتبر است' }, 400, origin);
        const subject = String(body.subject || '').trim().slice(0, 60);
        if (!subject) return json({ error: 'موضوعِ گفتگو را انتخاب کن' }, 400, origin);
        let name = '', phone = '', memberKey = '';
        if (body.token) {
          /* عضوِ سایت: نام و موبایل از نشستِ ذخیره‌شده می‌آید */
          const u = await sessionUser(env, { headers: { get: () => 'Bearer ' + body.token } });
          if (!u) return json({ error: 'نشستِ منقضی شده؛ دوباره وارد شو' }, 401, origin);
          name = ((u.name || '') + ' ' + (u.family || '')).trim();
          phone = u.phone || '';
          memberKey = u.email || u.phone || '';
        } else {
          name = String(body.name || '').trim().slice(0, 60);
          phone = faDigitsToLatin(body.phone);
          if (!name) return json({ error: 'نام و نامِ خانوادگی را بنویس' }, 400, origin);
          if (!/^09\d{9}$/.test(phone)) return json({ error: 'شمارهٔ موبایل معتبر نیست (مثلاً ۰۹۱۲۳۴۵۶۷۸۹)' }, 400, origin);
        }
        const id = 'C-' + newCode().slice(2);
        const now = Date.now();
        await env.DB.prepare(
          'INSERT INTO chat_threads (id, name, phone, subject, member_key, status, created_at, updated_at, admin_seen_at) VALUES (?1,?2,?3,?4,?5,\'open\',?6,?6,0)'
        ).bind(id, name, phone, subject, memberKey, now).run();
        const greet = 'پشتیبانیِ بانویی، پاسخگویِ سوالاتِ شما هستیم. لطفاً سوال یا توضیحِ خود را بنویسید؛ در اولین فرصت پاسخ می‌دهیم.';
        await env.DB.prepare('INSERT INTO chat_msgs (thread_id, side, text, img, ts) VALUES (?1,\'admin\',?2,\'\',?3)')
          .bind(id, greet, now).run();
        return json({ ok: true, id: id, subject: subject }, 200, origin);
      }

      if (path === '/api/chat/msg' && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        if (!body || !body.id) return json({ error: 'شناسهٔ گفتگو نامعتبر است' }, 400, origin);
        const th = await env.DB.prepare('SELECT status FROM chat_threads WHERE id=?1').bind(String(body.id)).first();
        if (!th) return json({ error: 'گفتگو پیدا نشد' }, 404, origin);
        if (th.status !== 'open') return json({ error: 'این گفتگو پایان یافته است' }, 409, origin);
        const text = String(body.text || '').trim().slice(0, 2000);
        const img = String(body.img || '');
        if (img && (img.indexOf('data:image/') !== 0 || img.length > 300000)) {
          return json({ error: 'عکس خیلی بزرگ است؛ عکسِ کوچک‌تری انتخاب کن' }, 413, origin);
        }
        if (!text && !img) return json({ error: 'پیام خالی است' }, 400, origin);
        const now = Date.now();
        await env.DB.prepare('INSERT INTO chat_msgs (thread_id, side, text, img, ts) VALUES (?1,\'user\',?2,?3,?4)')
          .bind(String(body.id), text, img, now).run();
        await env.DB.prepare('UPDATE chat_threads SET updated_at=?2, last_from=\'user\' WHERE id=?1').bind(String(body.id), now).run();
        return json({ ok: true, ts: now }, 200, origin);
      }

      if (path === '/api/chat/thread' && request.method === 'GET') {
        const id = (url.searchParams.get('id') || '').trim();
        if (!id) return json({ error: 'شناسهٔ گفتگو نامعتبر است' }, 400, origin);
        const th = await env.DB.prepare('SELECT id, name, phone, subject, status, created_at, updated_at FROM chat_threads WHERE id=?1').bind(id).first();
        if (!th) return json({ error: 'گفتگو پیدا نشد' }, 404, origin);
        const { results } = await env.DB.prepare('SELECT side, text, img, ts FROM chat_msgs WHERE thread_id=?1 ORDER BY ts').bind(id).all();
        return json({ ok: true, thread: th, msgs: results || [] }, 200, origin);
      }

      if (path === '/api/chat/end' && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        if (!body || !body.id) return json({ error: 'شناسهٔ گفتگو نامعتبر است' }, 400, origin);
        const now = Date.now();
        await env.DB.prepare('UPDATE chat_threads SET status=\'ended\', updated_at=?2 WHERE id=?1 AND status=\'open\'')
          .bind(String(body.id), now).run();
        await env.DB.prepare('INSERT INTO chat_msgs (thread_id, side, text, img, ts) VALUES (?1,\'sys\',?2,\'\',?3)')
          .bind(String(body.id), 'گفتگو توسطِ شما پایان یافت. اگر سوالِ تازه‌ای داشتید، گفتگویِ تازه‌ای باز کنید.', now).run();
        return json({ ok: true }, 200, origin);
      }

      /* ---------- پنلِ مدیر (Bearer ADMIN_TOKEN) ---------- */
      const auth = request.headers.get('Authorization') || '';
      const isAdmin = auth === 'Bearer ' + env.ADMIN_TOKEN;
      if (path.startsWith('/api/admin/')) {
        if (!isAdmin) return json({ error: 'دسترسی نداری' }, 401, origin);
        /* v63 — ستونِ بایگانی و بقیهٔ ستون‌هایِ تازه، یک‌بار خودکار ساخته می‌شوند */
        await ensureOtpSchema(env);

        /* ---------- محتوا (فاز ۲): نوشتنِ پنل در D1 ---------- */
        if (path === '/api/admin/content' && request.method === 'GET') {
          const { results } = await env.DB.prepare('SELECT key, updated_at FROM content ORDER BY key').all();
          return json({ content: results || [] }, 200, origin);
        }

        const mContentPut = path.match(/^\/api\/admin\/content\/([a-z]+)$/);
        if (mContentPut && request.method === 'PUT') {
          if (CONTENT_KEYS.indexOf(mContentPut[1]) === -1) return json({ error: 'کلیدِ محتوا نامعتبر است' }, 400, origin);
          const body = await request.json().catch(() => null);
          if (!body || body.data === undefined) return json({ error: 'بدنهٔ درخواست نامعتبر است' }, 400, origin);
          const text = JSON.stringify(body.data);
          if (text.length > 2000000) return json({ error: 'حجمِ محتوا زیاد است' }, 413, origin);
          const now = Date.now();
          await env.DB.prepare(
            'INSERT INTO content (key,json,updated_at) VALUES (?1,?2,?3) ON CONFLICT(key) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at'
          ).bind(mContentPut[1], text, now).run();
          return json({ ok: true, key: mContentPut[1], updated: now }, 200, origin);
        }

        /* ---------- v66 — تنظیمِ اعلانِ پیامکیِ مدیر ----------
           GET: خواندنِ وضعیت (روشن/خاموش + شماره). PUT: ذخیره.
           در جدولِ content با کلیدِ admin_settings نگه داشته می‌شود؛
           شماره در ریپو و در جواب‌هایِ عمومی هرگز نمی‌رود. */
        if (path === '/api/admin/notify' && request.method === 'GET') {
          const s = await env.DB.prepare("SELECT json FROM content WHERE key='admin_settings'").first();
          let c = { on: false, phone: '' };
          if (s) { try { c = Object.assign(c, JSON.parse(s.json)); } catch (e) { /* پیش‌فرض */ } }
          return json({ ok: true, settings: { on: !!c.on, phone: c.phone || '' } }, 200, origin);
        }
        if (path === '/api/admin/notify' && request.method === 'PUT') {
          const body = await request.json().catch(() => null);
          if (!body) return json({ error: 'بدنهٔ درخواست نامعتبر است' }, 400, origin);
          const phone = normDigits(String(body.phone || ''));
          if (body.on && !/^09\d{9}$/.test(phone)) {
            return json({ error: 'شمارهٔ موبایلِ مدیر را با قالبِ 09xxxxxxxxx بنویس' }, 400, origin);
          }
          const val = JSON.stringify({ on: !!body.on, phone: body.on ? phone : '' });
          const now = Date.now();
          await env.DB.prepare(
            'INSERT INTO content (key,json,updated_at) VALUES (?1,?2,?3) ON CONFLICT(key) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at'
          ).bind('admin_settings', val, now).run();
          return json({ ok: true, settings: JSON.parse(val) }, 200, origin);
        }

        /* ---------- وب‌پوشِ مدیران: اشتراک‌ها ----------
           هر مدیر با دکمهٔ «فعال‌سازی اعلان‌ها» در پنل، اشتراکِ مرورگرِ
           خودش را این‌جا ثبت می‌کند؛ جدولِ push_subs خودش ساخته می‌شود. */
        if (path === '/api/admin/push/subscribe' && request.method === 'POST') {
          const body = await request.json().catch(() => null);
          const ep = body && body.endpoint ? String(body.endpoint) : '';
          const keys = body && body.keys || {};
          if (!/^https:\/\//.test(ep)) return json({ error: 'آدرسِ اشتراک نامعتبر است' }, 400, origin);
          if (!keys.p256dh || !keys.auth) return json({ error: 'کلیدهایِ اشتراک ناقص است' }, 400, origin);
          await env.DB.prepare(
            'CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, label TEXT DEFAULT \'\', created_at INTEGER)'
          ).run();
          await env.DB.prepare(
            'INSERT INTO push_subs (endpoint,p256dh,auth,label,created_at) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, label=excluded.label, created_at=excluded.created_at'
          ).bind(ep, String(keys.p256dh), String(keys.auth), String(body.label || ''), Date.now()).run();
          return json({ ok: true }, 200, origin);
        }
        if (path === '/api/admin/push/unsubscribe' && request.method === 'POST') {
          const body = await request.json().catch(() => null);
          if (body && body.endpoint) {
            await env.DB.prepare('DELETE FROM push_subs WHERE endpoint=?1').bind(String(body.endpoint)).run();
          }
          return json({ ok: true }, 200, origin);
        }
        if (path === '/api/admin/push/list' && request.method === 'GET') {
          await env.DB.prepare(
            'CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, label TEXT DEFAULT \'\', created_at INTEGER)'
          ).run();
          const { results } = await env.DB.prepare('SELECT endpoint, label, created_at FROM push_subs ORDER BY created_at DESC').all();
          return json({ ok: true, subs: results || [] }, 200, origin);
        }
        if (path === '/api/admin/push/test' && request.method === 'POST') {
          const r = await notifyAdmins(env, 'بانویی — اعلانِ آزمایشی',
            'اگر این پیام را می‌بینی، اعلان‌هایِ پنل رویِ این مرورگر فعال است.', '/admin/index.html');
          return json({ ok: true, result: r }, 200, origin);
        }

        /* ---------- v55: هزینهٔ ارسال (تعرفهٔ رسمیِ پست) — وضعیت و آزمایش ----------
           دیگر هیچ اتصالِ بیرونی‌ای نیست. آزمایش، سه نرخِ نمونه (درون‌استانی،
           همجوار، غیرهمجوار) و یک quote واقعی با مقصدِ تهران را حساب و نشان
           می‌دهد؛ همیشه فوری جواب می‌دهد. */
        if (path === '/api/admin/postex/status' && request.method === 'GET') {
          const cfg = await siteCfg(env);
          return json({ ok: true, token: false, cfg: cfg.postex || {} }, 200, origin);
        }
        if (path === '/api/admin/postex/test' && request.method === 'POST') {
          const cfg = await siteCfg(env);
          const out = { ok: true, engine: 'تعرفهٔ رسمیِ پست ۱۴۰۵ — محاسبهٔ داخلی، بدونِ API بیرونی' };
          const pc = cfg.postex || {};
          /* نامِ متغیر باید originProv باشد: اگر origin بگیرد، همان‌نامِ
             مبدأِ درخواست را سایه می‌اندازد و هدرِ CORS به «اصفهان» تبدیل
             می‌شود؛ مرورگر جواب را بلاک می‌کند و پنل «اتصال به سرور برقرار
             نشد» می‌بیند (باگِ v58). */
          const originProv = pc.originProvince || 'اصفهان';
          const samples = [];
          for (const dest of [originProv, 'قم', 'تهران']) {
            try {
              const q = await tariffQuote(env, cfg, dest, dest, 500000);
              samples.push({ province: dest, ok: true, cost: q.cost, note: q.note });
            } catch (e) {
              samples.push({ province: dest, ok: false, message: (e && e.message) || String(e) });
            }
          }
          out.samples = samples;
          const dest = normFa(originProv) === normFa('تهران') ? 'کرج' : 'تهران';
          try {
            const q = await tariffQuote(env, cfg, dest, dest, 500000);
            out.quoteTest = { ok: true, cost: q.cost, dest: dest, note: q.note || '' };
          } catch (e) {
            out.quoteTest = { ok: false, error: (e && e.message) || 'خطا' };
          }
          return json(out, 200, origin);
        }

        /* ---------- پیامکِ بانکی: تأییدِ خودکار با مبلغِ انگشت‌نگار ----------
           خودکارِ گوشیِ مدیر (MacroDroid/Tasker) متنِ هر پیامکِ واریزی را
           همین‌جا POST می‌کند؛ سرور رقم‌ها را با مبلغِ انگشت‌نگارِ
           سفارش‌هایِ باز تطبیق می‌دهد و سفارشِ خورده را «تأیید شد» می‌کند.
           صفحهٔ مشتری که هر ۳۰ ثانیه وضعیت را می‌خواند، بلافاصله می‌بیند. */
        if (path === '/api/admin/sms' && request.method === 'POST') {
          /* چند پیامکِ همزمان: مدیر می‌تواند چند پیامکِ بانکی (ریال یا تومان)
             را با هم بچسباند؛ هر مبلغی که با مبلغِ انگشت‌نگارِ یک سفارشِ باز
             بخورد همان‌جا تأیید می‌شود و گزارشِ کامل برمی‌گردد. هر مبلغ فقط
             یک سفارش را تأیید می‌کند و هر سفارش هم فقط یک‌بار. */
          const body = await request.json().catch(() => null);
          const text = body && body.text ? String(body.text) : '';
          if (!text.trim()) return json({ error: 'متنِ پیامک خالی است' }, 400, origin);
          if (text.length > 8000) return json({ error: 'متن خیلی بلند است' }, 400, origin);
          const cands = smsAmounts(text);
          if (!cands.length) return json({ ok: false, reason: 'در متنِ پیامک مبلغی پیدا نشد' }, 200, origin);
          const { results } = await env.DB.prepare(
            "SELECT code, pricing FROM orders WHERE status IN ('created','sent') ORDER BY created_at DESC LIMIT 100"
          ).all();
          const open = (results || []).map(function (row) {
            let p = null; try { p = JSON.parse(row.pricing); } catch (e) {}
            return { code: row.code, pay: p ? p.payAmount : null, taken: false };
          });
          const matches = [], unmatched = [];
          for (const amt of cands) {
            const hit = open.find(function (o) { return !o.taken && o.pay === amt; });
            if (hit) {
              hit.taken = true;
              const r = await markPaid(env, hit.code, 'sms');
              matches.push({ code: hit.code, amount: amt, status: r && r.status });
              smsLater(ctx, env, 'admin.paid', { code: hit.code });
            } else {
              unmatched.push(amt);
            }
          }
          /* شمارهٔ ریالیِ همان واریزِ تأییدشده را از «نخورده‌ها» حذف کن */
          const paidAmts = matches.map(function (m) { return m.amount; });
          const cleanUnmatched = unmatched.filter(function (a) {
            return paidAmts.indexOf(a) === -1 && paidAmts.indexOf(a * 10) === -1 && paidAmts.indexOf(a / 10) === -1;
          });
          if (!matches.length) return json({ ok: false, reason: 'هیچ سفارشِ بازی با این مبالغ پیدا نشد', unmatched: cleanUnmatched }, 200, origin);
          for (const mt of matches) {
            pushLater(ctx, env, 'واریز تأیید شد ✓',
              'سفارشِ ' + mt.code + ' به مبلغِ ' + mt.amount + ' تومان با پیامکِ بانکی تأیید شد.', '/admin/index.html');
          }
          return json({ ok: true, matches: matches, unmatched: cleanUnmatched }, 200, origin);
        }

        if (path === '/api/admin/orders' && request.method === 'GET') {
          const st = url.searchParams.get('status');
          let sql = 'SELECT * FROM orders';
          const args = [];
          if (st) { sql += ' WHERE status=?1'; args.push(st); }
          sql += ' ORDER BY created_at DESC LIMIT 200';
          const stmt = args.length ? env.DB.prepare(sql).bind(args[0]) : env.DB.prepare(sql);
          const { results } = await stmt.all();
          const orders = (results || []).map(function (o) {
            return {
              code: o.code, status: o.status, items: JSON.parse(o.items), pricing: JSON.parse(o.pricing),
              buyer: { name: o.buyer_name, phone: o.buyer_phone, province: o.buyer_province, city: o.buyer_city, address: o.buyer_address, note: o.buyer_note, email: o.buyer_email || '' },
              note: o.note, tracking: o.tracking, stockDone: !!o.stock_done,
              receiptText: o.receipt_text || '', receiptImg: o.receipt_img || '',
              paidVia: o.paid_via || '', paidAt: o.paid_at || 0,
              archived: !!o.archived,
              created: o.created_at, expiresAt: o.expires_at, updated: o.updated_at
            };
          });
          return json({ orders: orders }, 200, origin);
        }

        /* ---------- حسابداری: فروشِ تأییدشده و انبار ----------
           فقط خواندن: واریزی‌هایِ تأییدشدهٔ ۹۰ روزِ اخیر (برایِ نمودارِ
           روزانه/ماهانه در پنل) + جمعِ فروخته‌شده‌ها از stock_ledger.
           سفارش‌هایِ قدیمی که دستی تأیید شده‌اند paid_at=۰ دارند؛ برایِ
           آنها updated_at جای تاریخِ پرداخت می‌نشیند تا از دیدِ
           حسابداری نیفتند. هزینه‌ها (کلیدِ expenses در content) هم
           همین‌جا برمی‌گردد؛ فقط مدیر می‌بیند. */
        if (path === '/api/admin/accounting' && request.method === 'GET') {
          const since = Date.now() - 90 * 86400000;
          const { results: paidRows } = await env.DB.prepare(
            "SELECT code, pricing, paid_at, updated_at FROM orders WHERE status IN ('paid','shipped') AND (CASE WHEN paid_at > 0 THEN paid_at ELSE updated_at END) >= ?1 ORDER BY (CASE WHEN paid_at > 0 THEN paid_at ELSE updated_at END) DESC LIMIT 1000"
          ).bind(since).all();
          const { results: stockRows } = await env.DB.prepare(
            'SELECT product_id, SUM(qty) AS qty FROM stock_ledger GROUP BY product_id ORDER BY qty DESC LIMIT 500'
          ).all();
          const { results: statusRows } = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all();
          const expRow = await env.DB.prepare('SELECT json FROM content WHERE key=?1').bind('expenses').first();
          let expenses = [];
          if (expRow) { try { expenses = JSON.parse(expRow.json); } catch (e) {} }
          const paid = (paidRows || []).map(function (o) {
            let p = null; try { p = JSON.parse(o.pricing); } catch (e) {}
            return { code: o.code, paidAt: o.paid_at || o.updated_at || 0, amount: p ? (p.payAmount || 0) : 0 };
          });
          const counts = {};
          (statusRows || []).forEach(function (r) { counts[r.status] = r.n; });
          return json({
            ok: true,
            paid: paid,
            stock: (stockRows || []).map(function (s) { return { id: s.product_id, qty: s.qty }; }),
            counts: counts,
            expenses: expenses
          }, 200, origin);
        }

        /* ---------- v70 — گفتگوهایِ پشتیبانی ---------- */
        if (path === '/api/admin/chats' && request.method === 'GET') {
          const { results } = await env.DB.prepare(
            'SELECT id, name, phone, subject, status, created_at, updated_at, admin_seen_at, last_from FROM chat_threads ORDER BY (status=\'open\') DESC, updated_at DESC LIMIT 200'
          ).all();
          const rows = results || [];
          /* شمارِ پیامِ خوانده‌نشدهِ هر گفتگو: پیام‌هایِ مشتریِ بعد از آخرین بازدیدِ مدیر */
          const { results: unread } = await env.DB.prepare(
            "SELECT m.thread_id AS thread_id, COUNT(*) AS n FROM chat_msgs m JOIN chat_threads t ON t.id = m.thread_id WHERE m.side='user' AND m.ts > COALESCE(t.admin_seen_at, 0) GROUP BY m.thread_id"
          ).all();
          const un = {};
          (unread || []).forEach(function (r) { un[r.thread_id] = r.n; });
          const { results: last } = await env.DB.prepare(
            'SELECT thread_id, text, img, ts FROM chat_msgs WHERE ts IN (SELECT MAX(ts) FROM chat_msgs GROUP BY thread_id)'
          ).all();
          const la = {};
          (last || []).forEach(function (r) { la[r.thread_id] = r; });
          return json({
            chats: rows.map(function (t) {
              return {
                id: t.id, name: t.name, phone: t.phone, subject: t.subject, status: t.status,
                created: t.created_at, updated: t.updated_at,
                unread: un[t.id] || 0,
                lastText: la[t.id] ? (la[t.id].text || (la[t.id].img ? '📷 عکس' : '')) : '',
                lastTs: la[t.id] ? la[t.id].ts : 0
              };
            })
          }, 200, origin);
        }

        const mChat = path.match(/^\/api\/admin\/chat\/([A-Za-z0-9-]+)$/);
        if (mChat && request.method === 'GET') {
          const id = mChat[1];
          const th = await env.DB.prepare('SELECT id, name, phone, subject, status, created_at, updated_at FROM chat_threads WHERE id=?1').bind(id).first();
          if (!th) return json({ error: 'گفتگو پیدا نشد' }, 404, origin);
          await env.DB.prepare('UPDATE chat_threads SET admin_seen_at=?2 WHERE id=?1').bind(id, Date.now()).run();
          const { results } = await env.DB.prepare('SELECT side, text, img, ts FROM chat_msgs WHERE thread_id=?1 ORDER BY ts').bind(id).all();
          return json({ ok: true, thread: th, msgs: results || [] }, 200, origin);
        }

        if (mChat && request.method === 'POST') {
          const body = await request.json().catch(() => null);
          if (!body) return json({ error: 'بدنهٔ درخواست نامعتبر است' }, 400, origin);
          const id = mChat[1];
          const th = await env.DB.prepare('SELECT status FROM chat_threads WHERE id=?1').bind(id).first();
          if (!th) return json({ error: 'گفتگو پیدا نشد' }, 404, origin);
          const now = Date.now();
          if (body.action === 'end') {
            await env.DB.prepare('UPDATE chat_threads SET status=\'ended\', updated_at=?2 WHERE id=?1').bind(id, now).run();
            await env.DB.prepare('INSERT INTO chat_msgs (thread_id, side, text, img, ts) VALUES (?1,\'sys\',?2,\'\',?3)')
              .bind(id, 'گفتگو توسطِ پشتیبانی پایان یافت. ممنون از گفتگوی شما.', now).run();
            return json({ ok: true }, 200, origin);
          }
          if (th.status !== 'open') return json({ error: 'این گفتگو پایان یافته است' }, 409, origin);
          const text = String(body.text || '').trim().slice(0, 2000);
          const img = String(body.img || '');
          if (img && (img.indexOf('data:image/') !== 0 || img.length > 300000)) {
            return json({ error: 'عکس خیلی بزرگ است' }, 413, origin);
          }
          if (!text && !img) return json({ error: 'پیام خالی است' }, 400, origin);
          await env.DB.prepare('INSERT INTO chat_msgs (thread_id, side, text, img, ts) VALUES (?1,\'admin\',?2,?3,?4)')
            .bind(id, text, img, now).run();
          await env.DB.prepare('UPDATE chat_threads SET updated_at=?2, admin_seen_at=?3, last_from=\'admin\' WHERE id=?1')
            .bind(id, now, now).run();
          return json({ ok: true, ts: now }, 200, origin);
        }

        const mAdmin = path.match(/^\/api\/admin\/orders\/([A-Z0-9-]+)$/);
        if (mAdmin && request.method === 'PATCH') {
          const body = await request.json().catch(() => ({}));
          const o = await env.DB.prepare('SELECT status,stock_done,paid_at FROM orders WHERE code=?1').bind(mAdmin[1]).first();
          if (!o) return json({ error: 'سفارش پیدا نشد' }, 404, origin);
          const status = body.status || o.status;
          const note = body.note !== undefined ? String(body.note) : undefined;
          const tracking = body.tracking !== undefined ? String(body.tracking) : undefined;
          const archived = body.archived !== undefined ? (body.archived ? 1 : 0) : undefined;
          const sets = ['status=?2', 'updated_at=?3'], vals = [status, Date.now()];
          if (archived !== undefined) { sets.push('archived=?' + (vals.length + 2)); vals.push(archived); }
          /* تأییدِ دستیِ پرداخت هم باید تاریخِ پرداخت بنویسد؛ وگرنه endpointِ
             حسابداری (که بر اساسِ paid_at می‌خواند) سفارش را هرگز نمی‌بیند —
             باگِ تبِ خالیِ حسابداری همین بود */
          if ((status === 'paid' || status === 'shipped') && !o.paid_at) {
            sets.push('paid_at=?' + (vals.length + 2));
            vals.push(Date.now());
            sets.push("paid_via='admin'");
          }
          if (note !== undefined) { sets.push('note=?' + (vals.length + 2)); vals.push(note); }
          if (tracking !== undefined) { sets.push('tracking=?' + (vals.length + 2)); vals.push(tracking); }
          /* کاهشِ موجودیِ یک‌باره رویِ paid/shipped */
          let stockDone = o.stock_done;
          if ((status === 'paid' || status === 'shipped') && !o.stock_done) {
            stockDone = 1; sets.push('stock_done=1');
            const full = await env.DB.prepare('SELECT items FROM orders WHERE code=?1').bind(mAdmin[1]).first();
            const items = JSON.parse(full.items);
            for (const it of items) {
              await env.DB.prepare('INSERT OR IGNORE INTO stock_ledger (product_id,order_code,qty,at) VALUES (?1,?2,?3,?4)')
                .bind(it.id, mAdmin[1], it.qty, Date.now()).run();
            }
          }
          await env.DB.prepare('UPDATE orders SET ' + sets.join(',') + ' WHERE code=?1')
            .bind(mAdmin[1], ...vals).run();
          /* تأییدِ تازهٔ پرداخت: بقیهٔ مدیرها هم بدانند */
          if ((status === 'paid' || status === 'shipped') && !o.paid_at) {
            pushLater(ctx, env, 'پرداخت تأیید شد ✓',
              'سفارشِ ' + mAdmin[1] + ' تأیید شد (تأییدِ دستیِ مدیر).', '/admin/index.html');
            smsLater(ctx, env, 'admin.paid', { code: mAdmin[1] });
          }
          return json({ ok: true, status: status, stockDone: !!stockDone }, 200, origin);
        }
      }

      return json({ error: 'not found' }, 404, origin);
    } catch (e) {
      return json({ error: 'خطایِ سرور', detail: String(e && e.message) }, 500, origin);
    }
  }
};
