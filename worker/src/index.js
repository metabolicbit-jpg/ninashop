/* ============================================================
   نینا شاپ — Worker کلودفلر (api.banooi.ir)
   نسخهٔ ۱: سفارشِ مشتری در D1، وضعیتِ عمومی، اعلامِ پرداخت،
   و endpointsِ پنل (خواندن/به‌روزرسانی با توکنِ مدیر).
   قیمت‌گذاری سمتِ سرور است: اقلام با data/products.jsonِ سایت
   تطبیق داده می‌شوند، نه با اعدادِ مرورگرِ مشتری.
   ============================================================ */

const SITE_ORIGIN = 'https://banooi.ir';        // بعد از فعال‌شدنِ دامنه
const PAGES_ORIGIN = 'https://metabolicbit-jpg.github.io'; // تا مهاجرت، سایتِ فعلی
const ALLOWED_ORIGINS = ['https://banooi.ir', 'https://www.banooi.ir', PAGES_ORIGIN + '/ninashop'];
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

/* ---------- v44: پستکس — نرخِ زندهٔ پست ----------
   هزینهٔ پست به‌جایِ نرخ‌نامهٔ ثابت، از api.postex.ir می‌آید: نرخِ واقعیِ
   شرکتِ پستی بر اساسِ شهرِ مبدأ و مقصد، وزن و ابعادِ بسته. توکن در
   Secret کلودفلر (POSTEX_TOKEN) است و هرگز در کد یا ریپو نمی‌آید.
   اگر پستکس در دسترس نبود یا شهر پیدا نشد، «null» برمی‌گردد و
   همان نرخ‌نامهٔ پنل به کار می‌رود — هیچ سفارشی به‌خاطرِ پستکس گِرد نمی‌شود.
   پیکربندی در site.postex = { enabled, fromCity, collectionType,
   boxId, weightGrams, lenCm, widCm, heiCm } و با «انتشار» پنل می‌آید. */
const POSTEX_BASE = 'https://api.postex.ir';
/* نامِ هدرِ احراز هویت در مستنداتِ پستکس نیامده است (هر ۳۱ مسیرِ سندِ رسمی
   حتی یک هدر ثبت نکرده)؛ سه سبکِ رایج را به ترتیب امتحان می‌کنیم و
   سبکی که جواب داد در حافظهٔ ایزوله می‌ماند. */
let pxAuthStyle = '';
let pxCityCache = { at: 0, map: null };
/* v52.2 — مقدارِ PaymentType که پستکس پذیرفت، در حافظهٔ ماژول (به‌ازایِ هر isolate) */
let payTypeCache = null;
let payKeyCache = null;        /* v53 — سبکِ کلیدِ برنده: 'paymentType' یا 'PaymentType' */
let pxPayTypesCache = null;    /* v53 — مقادیرِ آموخته‌شده از common/payment-methods */
/* v44.1: هر درخواستِ پستکس حداکثر ۶ ثانیه فرصت دارد. قبلاً اگر
   api.postex.ir به درخواستِ سرورهایِ خارجی (کلودفلر) جواب نمی‌داد،
   fetch تا ابد معلق می‌ماند: دکمهٔ «آزمایشِ اتصال» برای همیشه روی
   «در حالِ آزمایش…» می‌ماند و حتی ثبتِ سفارش هم می‌توانست عقب بیفتد. */
const PX_TIMEOUT_MS = 6000;
/* مدارشکن: اگر پستکس یک بار جواب نداد، ۶۰ ثانیه اصلاً تلاش نمی‌کنیم تا
   هیچ خریدی پشتِ یک اتصالِ مرده معطل نماند. آزمایشِ دستیِ پنل مدارشکن
   را از نو شروع می‌کند. */
let pxDownUntil = 0;

function pxAuthHeaders(style, token) {
  if (style === 'raw') return { Authorization: token };
  if (style === 'xkey') return { 'X-API-Key': token };
  return { Authorization: 'Bearer ' + token };
}
async function postexFetch(env, path, init) {
  const token = env.POSTEX_TOKEN;
  if (!token) return null;
  if (Date.now() < pxDownUntil) {
    const e = new Error('پستکس موقتاً در دسترس نیست (۶۰ ثانیهٔ پیش جواب نداد؛ آزمایشِ دکمهٔ پنل از نو تلاش می‌کند)');
    e.unreachable = true;
    throw e;
  }
  const styles = pxAuthStyle ? [pxAuthStyle] : ['bearer', 'raw', 'xkey'];
  let netFail = null;
  let lastAuth = 0;
  for (const s of styles) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, pxAuthHeaders(s, token));
    const ctrl = new AbortController();
    let timer = null;
    /* مسابقه: هر کدام زودتر تمام شد — جوابِ پستکس یا مهلتِ ۶ ثانیه.
       با سیگنالِ لغو هم همراه است تا درخواستِ واقعی هم رها شود؛ ولی
       نتیجه به سیگنال وابسته نیست تا در هیچ محیطی معلق نمانیم. */
    const res = await Promise.race([
      fetch(POSTEX_BASE + path, Object.assign({}, init || {}, { headers: headers, signal: ctrl.signal })),
      new Promise(function (resolve) {
        timer = setTimeout(function () { ctrl.abort(); resolve(null); }, PX_TIMEOUT_MS);
      })
    ]).then(function (r) { return r; }, function (e) { netFail = e; return null; });
    if (timer) clearTimeout(timer);
    /* جوابِ خالی (شبکه) یا بی‌پاسخی تا مهلت (احتمالاً پستکس به سرورهایِ
       خارجیِ کلودفلر جواب نمی‌دهد): ربطی به سبکِ هدر ندارد، پس امتحانِ
       سبک‌هایِ دیگر بی‌فایده است */
    if (!res) break;
    if (res.status === 401 || res.status === 403) { lastAuth = res.status; continue; }   /* سبکِ بعدیِ هدر */
    if (!res.ok) {
      /* v52.1: متنِ خطایِ خودِ پستکس را هم بیاور («HTTP 400» تنها نمی‌گوید
         چرا رد شد؛ پستکس معمولاً دلیلش را در بدنهٔ جواب می‌نویسد) */
      let detail = '';
      try { detail = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 220); } catch (e) {}
      const e = new Error('پستکس: HTTP ' + res.status + (detail ? ' — ' + detail : ''));
      e.status = res.status;
      throw e;
    }
    pxAuthStyle = s;
    pxDownUntil = 0;
    const text = await res.text();
    try { return JSON.parse(text); } catch (e) { return null; }
  }
  pxDownUntil = Date.now() + 60000;
  if (netFail || !lastAuth) {
    /* هیچ جوابِ HTTPای نرسید (شبکه/مهلت): مدارشکن باز می‌شود و خطا با
       پیامِ صادقانه بالا می‌رود؛ همهٔ فراخوان‌ها (نرخِ خرید، آزمایشِ پنل)
       که try/catch دارند به نرخ‌نامهٔ پنل برمی‌گردند — ولی دیگر معلق نمی‌مانیم */
    const e = new Error('پستکس بی‌پاسخ ماند (مهلتِ ' + Math.round(PX_TIMEOUT_MS / 1000) + ' ثانیه گذشت) — احتمالاً api.postex.ir به سرورهایِ خارجیِ کلودفلر جواب نمی‌دهد');
    e.unreachable = true;
    throw e;
  }
  const e2 = new Error('پستکس: هدرِ احراز هویت پذیرفته نشد (هر سه سبک امتحان شد؛ آخرین پاسخ: HTTP ' + lastAuth + ') — توکن را در پنلِ پستکس و Secret کلودفلر چک کن');
  e2.status = 401;
  throw e2;
}
/* فهرستِ شهرهایِ پستکس (کدِ هر شهر برایِ درخواستِ نرخ). جوابِ سرویس
   در مستندات بی‌شِماست؛ شکلِ رایجِ فیلدها را با مدارا می‌خوانیم. */
async function pxCityMap(env) {
  if (pxCityCache.map && Date.now() - pxCityCache.at < 24 * 3600000) return pxCityCache.map;
  const data = await postexFetch(env, '/api/v1/locality/cities/all');
  const arr = Array.isArray(data) ? data
    : (data && (data.data || data.cities || data.result || data.items)) || [];
  const map = {};
  for (const c of arr) {
    const code = Number(c.code != null ? c.code : (c.id != null ? c.id : c.city_code));
    const name = c.name || c.title || c.city_name || '';
    const prov = c.province || c.province_name || c.province_title || '';
    if (code && name) map[normFa(name)] = { code: code, province: normFa(prov) };
  }
  if (Object.keys(map).length) pxCityCache = { at: Date.now(), map: map };
  return pxCityCache.map;
}
/* مبلغِ ارزان‌ترین پیشنهاد را از دلِ جواب پیدا کن (مستندات شِمای جواب
   را نداده؛ فیلدهایِ رایجِ مبلغ را به ترتیب امتحان می‌کنیم — ریال). */
function pxPickPrice(q) {
  const keys = ['price', 'amount', 'total_price', 'totalPrice', 'cost', 'fee', 'post_cost', 'total'];
  for (const k of keys) {
    const v = Number(q && q[k]);
    if (v > 0) return v;
  }
  return 0;
}
/* v48 — خطایِ گویا: هر دلیلِ «نرخ نیامد» با کدِ دلیل بالا می‌رود تا
   جوابِ /api/shipping/quote و دکمهٔ آزمایشِ پنل بگویند دقیقاً چرا.
   قبلاً همهٔ این شکست‌ها بی‌صدا null می‌شدند و عیب‌یابی ممکن نبود. */
function pxErr(reason, msg) {
  const e = new Error(msg);
  e.reason = reason;
  return e;
}
/* v48 — فهرستِ جعبه‌هایِ پستکس با ابعادِ رسمی (کشِ ۲۴ ساعته). درخواستِ
   نرخ باید با ابعادِ خودِ جعبهٔ انتخابی برود؛ قبلاً ابعادِ تایپ‌شدهٔ
   پنل (مثلاً ۲۰×۱۵×۵) با جعبهٔ ۴ (۱۰×۱۰×۱۵) فرستاده می‌شد و پستکس
   چنین درخواستی را نپذیرفته بود — ناسازگاریِ ابعاد از کلِ مسیر حذف می‌شود. */
let pxBoxCache = { at: 0, list: null };
async function pxBoxes(env) {
  if (pxBoxCache.list && Date.now() - pxBoxCache.at < 24 * 3600000) return pxBoxCache.list;
  const data = await postexFetch(env, '/api/v1/common/boxes');
  const arr = Array.isArray(data) ? data
    : (data && (data.data || data.boxes || data.result || data.items)) || [];
  const list = arr.map(function (b) {
    return {
      id: b.id != null ? b.id : b.box_type_id,
      length: Number(b.length) || 0,
      width: Number(b.width) || 0,
      height: Number(b.height) || 0,
      weight: Number(b.max_weight != null ? b.max_weight : b.weight) || 0
    };
  }).filter(function (b) { return b.id != null; });
  if (list.length) pxBoxCache = { at: Date.now(), list: list };
  return pxBoxCache.list;
}
/* v49 — وقتی نامِ شهر در فهرستِ پستکس نیست، نزدیک‌ترین نام‌هایِ واقعیِ همان
   فهرست پیشنهاد می‌شوند تا مدیر ببیند پستکس شهر را با چه نامی می‌شناسد
   (مثلاً «کاشان» شاید در پستکس با نامِ دیگری ثبت باشد) */
function pxClosest(q, map) {
  const n = normFa(q || '');
  if (!n) return '';
  const hits = Object.keys(map).filter(function (k) {
    return k.indexOf(n) !== -1 || n.indexOf(k) !== -1;
  }).slice(0, 6);
  if (!hits.length) return '';
  return '؛ نزدیک‌ترین نام‌ها در پستکس: «' + hits.join('»، «') + '»';
}
async function postexQuote(env, cfg, province, city, itemsTotal) {
  const pc = cfg && cfg.postex;
  if (!pc || !pc.enabled || !env.POSTEX_TOKEN) throw pxErr('postex_off', 'نرخِ زندهٔ پست خاموش است');
  const map = await pxCityMap(env);
  if (!map || !Object.keys(map).length) throw pxErr('cities_empty', 'فهرستِ شهرهایِ پستکس خالی آمد');
  /* v52 — پستکس فقط شهرهایِ منتخب (عملاً مرکزِ استان‌ها) را می‌شناسد؛
     شهرِ انبار (مثلِ کاشان) در فهرستش نیست. راهِ درست: نرخِ مبدأ از
     «شهرِ مبدأِ جایگزین» پنل (معمولاً مرکزِ همان استان) گرفته می‌شود و
     مقصدِ غایب از مرکزِ استانِ خودِ سفارش — با note شفاف که مدیر و
     جوابِ quote بگویند نرخِ کدام شهر حساب شده است */
  let from = map[normFa(pc.fromCity || '')];
  let fromNote = '';
  if (!from && pc.fromCityFallback) {
    const fb = map[normFa(pc.fromCityFallback)];
    if (fb) {
      from = fb;
      fromNote = 'انبار در «' + (pc.fromCity || '') + '» است ولی پستکس این شهر را ندارد؛ نرخِ مبدأ بر اساسِ «' + pc.fromCityFallback + '» حساب شد';
    }
  }
  if (!from) {
    throw pxErr('from_city_not_found', 'شهرِ مبدأِ «' + (pc.fromCity || '') + '» در فهرستِ شهرهایِ پستکس پیدا نشد' + pxClosest(pc.fromCity, map) +
      (pc.fromCityFallback ? '؛ شهرِ جایگزینِ «' + pc.fromCityFallback + '» هم در فهرست نیست' : '؛ در «شهرِ مبدأِ جایگزین» مرکزِ استانِ انبار (مثلاً اصفهان برایِ کاشان) را بنویس') +
      '؛ نام‌ها را دقیقاً مثلِ فهرستِ پستکس در پنل بنویس');
  }
  let to = map[normFa(city)];
  let toNote = '';
  if (!to && province) {
    const pn = normFa(province);
    const capKey = Object.keys(map).find(function (k) { return map[k].province === pn; });
    if (capKey) {
      to = map[capKey];
      toNote = '«' + (city || '') + '» در فهرستِ پستکس نیست؛ نرخِ مقصد بر اساسِ «' + capKey + '» (همان استان) حساب شد';
    }
  }
  if (!to) throw pxErr('to_city_not_found', 'شهرِ مقصدِ «' + (city || '') + '» در فهرستِ شهرهایِ پستکس پیدا نشد' + pxClosest(city, map));
  let dims = { length: Number(pc.lenCm) || 20, width: Number(pc.widCm) || 15, height: Number(pc.heiCm) || 5, weight: Number(pc.weightGrams) || 500 };
  try {
    const boxes = await pxBoxes(env);
    const box = boxes && boxes.find(function (b) { return Number(b.id) === Number(pc.boxId); });
    if (box && box.length && box.width) {
      dims.length = box.length;
      dims.width = box.width;
      if (box.height) dims.height = box.height;
      if (box.weight) dims.weight = box.weight;
    }
  } catch (e) { /* فهرستِ جعبه‌ها نیامد: ابعادِ پنل */ }
  const body = {
    collection_type: pc.collectionType || 'postex_drop_off',
    from_city_code: from.code,
    parcels: [{
      to_city_code: to.code,
      /* v53 — paymentType per-probe ست می‌شود (مقدار و سبکِ کلید) */
      parcel_properties: {
        box_type_id: Number(pc.boxId) || 1,
        length: dims.length,
        width: dims.width,
        height: dims.height,
        total_weight: dims.weight,
        total_value: Math.max(0, Number(itemsTotal) || 0) * 10   /* تومان → ریال */
      }
    }]
  };
  /* v53 — مقادیرِ مجازِ payment_type را از خودِ پستکس بیاموز:
     GET /api/v1/common/payment-methods فهرستِ شیوه‌هایِ پرداختِ قابلِ
     استفاده را می‌دهد (مستنداتِ رسمی). جوابِ هر شکلی می‌تواند باشد؛
     رشته‌ها و عددهایِ کوتاهش را برمی‌داریم و سرِ فهرستِ کاندیدها
     می‌گذاریم. شکستش بی‌اهمیت است (فهرستِ خالی). کشِ ۲۴ ساعته. */
  let learned = [];
  let pmInfo = '';   /* v54 — برایِ تشخیص: جوابِ خام یا خطایِ payment-methods در پیامِ خطا می‌آید */
  try {
    if (pxPayTypesCache && Date.now() - pxPayTypesCache.at < 86400000) {
      learned = pxPayTypesCache.list;
      pmInfo = 'از کش: ' + JSON.stringify(learned).slice(0, 200);
    } else {
      const pm = await postexFetch(env, '/api/v1/common/payment-methods', { method: 'GET' });
      if (!pm) {
        pmInfo = 'جوابِ payment-methods خالی/ناخوانا بود';
      } else {
        const list = [];
        (function walk(v) {
          if (v == null || list.length >= 12) return;
          if (typeof v === 'string') { const s = v.trim(); if (s && s.length <= 24 && list.indexOf(s) === -1) list.push(s); return; }
          if (typeof v === 'number') { if (list.indexOf(v) === -1) list.push(v); return; }
          if (Array.isArray(v)) { v.forEach(walk); return; }
          if (typeof v === 'object') Object.values(v).forEach(walk);
        })(pm);
        if (list.length) { learned = list; pxPayTypesCache = { at: Date.now(), list: list }; }
        pmInfo = JSON.stringify(pm).replace(/\s+/g, ' ').slice(0, 400);
      }
    }
  } catch (e) { pmInfo = 'خطایِ payment-methods: ' + ((e && e.message) || 'نامشخص'); }
  /* مقالهٔ خودِ پستکس: پیش‌کرایه، پس‌کرایه، پرداختِ در محل (cod)،
     ارسالِ رایگان و خریدوفروشِ امن (امنیتیو) — با املاهایِ رایجِ مختلف. */
  const PAY_TYPES = learned.concat([
    'prepaid', 'PREPAID', 'PrePaid', 'Prepaid', 'pre_pay', 'PrePay',
    'postpaid', 'POSTPAID', 'PostPaid', 'Postpaid', 'post_pay', 'PostPay',
    'cod', 'COD', 'Cod', 'پیشکرایه', 'پیش‌کرایه', 'پیش کرایه',
    'پسکرایه', 'پس‌کرایه', 'پس کرایه', 'پرداخت در محل', 'امنیتیو', 'امنیتو',
    1, 2, 3, 4, 5, 6, 'free', 'FREE', 'Free'
  ]);
  const candidates = (payTypeCache !== null && PAY_TYPES.indexOf(payTypeCache) !== -1)
    ? [payTypeCache].concat(PAY_TYPES.filter(function (t) { return t !== payTypeCache; }))
    : PAY_TYPES;
  let data = null;
  let lastPayErr = null;
  let payKey = payKeyCache || 'paymentType';   /* v53 — سبکِ کلیدِ برنده هم آموخته می‌شود */
  for (const pt of candidates) {
    body.parcels[0][payKey] = pt;
    let res = null;
    try {
      res = await postexFetch(env, '/api/v1/shipping/quotes', { method: 'POST', body: JSON.stringify(body) });
    } catch (e) {
      if (e && e.status === 400) {
        /* «PaymentType اجباری است» در حالی‌که فیلد را فرستاده‌ایم یعنی
           اتصالِ JSON به حروفِ بزرگ/کوچک حساس است: همان مقدار را با
           کلیدِ PascalCase دوباره امتحان کن و سبکِ برنده را به‌خاطر بسپار. */
        if (payKey === 'paymentType' && e.message && /PaymentType/i.test(e.message) && /required/i.test(e.message)) {
          delete body.parcels[0].paymentType;
          payKeyCache = payKey = 'PaymentType';
          body.parcels[0].PaymentType = pt;
          try {
            res = await postexFetch(env, '/api/v1/shipping/quotes', { method: 'POST', body: JSON.stringify(body) });
          } catch (e2) {
            if (e2 && e2.status === 400) { lastPayErr = e2; continue; }
            throw e2;
          }
        } else { lastPayErr = e; continue; }
      } else throw e;
    }
    if (res) { payTypeCache = pt; data = res; break; }
    lastPayErr = pxErr('bad_json', 'جوابِ پستکس متنِ قابلِ خواندن نبود');
  }
  if (!data) {
    if (lastPayErr) {
      /* v54 — تشخیص: اگر هیچ مقداری پذیرفته نشد، فهرستِ امتحان‌شده‌ها،
         جوابِ خامِ payment-methods و آخرین خطایِ پستکس همه در پیام می‌آیند
         تا از پیامِ دکمهٔ پنل معلوم شود پستکس دقیقاً چه می‌خواهد. */
      lastPayErr.message = '[v54] امتحان‌شده‌ها: ' + JSON.stringify(candidates).slice(0, 260) +
        ' | payment-methods: ' + pmInfo + ' | ' + lastPayErr.message;
      throw lastPayErr;
    }
    throw pxErr('bad_json', 'جوابِ پستکس متنِ قابلِ خواندن نبود');
  }
  const arr = Array.isArray(data) ? data
    : (data && (data.data || data.quotes || data.result || data.items)) || [];
  let best = null;
  for (const q of arr) {
    const p = pxPickPrice(q);
    if (!p) continue;
    if (!best || p < best._p) best = Object.assign({ _p: p }, q);
  }
  if (!best) throw pxErr('no_price', 'پستکس جواب داد ولی هیچ قیمتی در آن خوانده نشد');
  const out = {
    cost: Math.round(best._p / 10),   /* ریال → تومان */
    courier: best.courier_code || (best.courier && best.courier.courier_code) || '',
    service: best.service_type || (best.courier && best.courier.service_type) || ''
  };
  const note = [fromNote, toNote].filter(Boolean).join('؛ ');
  if (note) out.note = note;
  return out;
}
/* هزینهٔ نهاییِ پستِ یک سفارش: سقفِ رایگان بالاتر از همه می‌ماند؛
   بعدش اگر پستکس روشن بود نرخِ زنده، و در شکستِ هر مرحله نرخ‌نامهٔ پنل. */
async function shippingFinal(env, cfg, province, city, itemsTotal) {
  const base = shippingCost(cfg, province, city, itemsTotal);
  const r = cfg && cfg.shippingRates;
  if (r && r.enabled && r.freeAbove && Number(itemsTotal) >= Number(r.freeAbove)) return base;
  try {
    const live = await postexQuote(env, cfg, province, city, itemsTotal);
    if (live && live.cost > 0) return live.cost;
  } catch (e) { /* پستکس در دسترس نیست: نرخ‌نامهٔ پنل */ }
  return base;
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

/* خواندنِ کاربر از توکنِ Bearer؛ null یعنی وارد نشده یا نشستِ منقضی */
async function sessionUser(env, request) {
  const m = (request.headers.get('Authorization') || '').match(/^Bearer ([0-9a-f]{48})$/);
  if (!m) return null;
  const s = await env.DB.prepare('SELECT email, expires_at FROM sessions WHERE token=?1').bind(m[1]).first();
  if (!s || s.expires_at < Date.now()) return null;
  return await env.DB.prepare('SELECT email, name, created_at FROM users WHERE email=?1').bind(s.email).first();
}
async function newSession(env, email) {
  const token = newSessionToken();
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token,email,created_at,expires_at) VALUES (?1,?2,?3,?4)')
    .bind(token, email, now, now + SESSION_TTL).run();
  return token;
}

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
  /* v44 — هزینهٔ پست: اگر پستکس روشن باشد نرخِ زنده، وگرنه نرخ‌نامهٔ پنل
     (shippingFinal سقفِ رایگان و fallback را خودش مدیریت می‌کند) */
  const shipping = await shippingFinal(env, cfg, b.province, b.city, itemsTotal);
  return { items: out, itemsTotal: itemsTotal, shipping: shipping };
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
  /* v44 — کش‌هایِ پستکس هم پاک شوند (سبکِ هدر و فهرستِ شهرها) */
  pxAuthStyle = ''; pxCityCache = { at: 0, map: null };
  /* v48 — کشِ جعبه‌ها و مدارشکن هم پاک شوند */
  pxBoxCache = { at: 0, list: null }; pxDownUntil = 0;
  /* v52.2 — مقدارِ PaymentTypeِ آموخته‌شده هم پاک شود */
  payTypeCache = null;
}
/* اعلانِ پس‌زمینه: جوابِ درخواست را نگه نمی‌دارد */
function pushLater(ctx, env, title, text, url) {
  try { if (ctx && ctx.waitUntil) ctx.waitUntil(notifyAdmins(env, title, text, url)); } catch (e) {}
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
        const pricing = {
          itemsTotal: priced.itemsTotal,
          shipping: priced.shipping,
          offset: uniqueOffset(code),
          payAmount: priced.itemsTotal + priced.shipping + uniqueOffset(code)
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
        const pricing = {
          itemsTotal: priced.itemsTotal,
          shipping: priced.shipping,
          offset: uniqueOffset(code),
          payAmount: priced.itemsTotal + priced.shipping + uniqueOffset(code)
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

      if (path === '/api/me' && request.method === 'GET') {
        const u = await sessionUser(env, request);
        if (!u) return json({ error: 'وارد نشده‌ای' }, 401, origin);
        return json({ ok: true, email: u.email, name: u.name || '', created: u.created_at }, 200, origin);
      }

      /* سفارش‌هایِ من: هر سفارشی که هنگامِ خرید با این ایمیل ثبت شده باشد.
         شکلِ داده مثلِ فهرستِ مدیر است، اما فقط برایِ خودِ کاربر و فقط
         سفارش‌هایِ ایمیلِ خودش. */
      if (path === '/api/me/orders' && request.method === 'GET') {
        const u = await sessionUser(env, request);
        if (!u) return json({ error: 'وارد نشده‌ای' }, 401, origin);
        const { results } = await env.DB.prepare(
          'SELECT * FROM orders WHERE buyer_email=?1 ORDER BY created_at DESC LIMIT 100'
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

      /* ---------- v44: نرخِ زندهٔ پست (پستکس) — عمومی، فقطخواندنی ----------
         پارامترها: province، city (نامِ فارسیِ همان که فرمِ خرید می‌فرستد)
         و total (جمعِ کالاها به تومان). جواب: نرخِ پنل و اگر پستکس روشن و
         در دسترس باشد نرخِ زنده؛ هر شکستِ پستکس بی‌صدا به نرخ‌نامه برمی‌گردد. */
      if (path === '/api/shipping/quote' && request.method === 'GET') {
        const cfg = await siteCfg(env);
        const province = url.searchParams.get('province') || '';
        const city = url.searchParams.get('city') || '';
        const total = Number(url.searchParams.get('total')) || 0;
        const panel = shippingCost(cfg, province, city, total);
        const r = cfg && cfg.shippingRates;
        const free = !!(r && r.enabled && r.freeAbove && total >= Number(r.freeAbove));
        let live = null;
        let liveReason = null;
        if (!free) {
          try { live = await postexQuote(env, cfg, province, city, total); }
          catch (e) {
            live = null;
            /* v48 — دلیلِ «نرخ نیامد» در جواب می‌آید (بدونِ هیچ رازِ حساس)؛
               پستکسِ خاموش دلیل نیست، حالتِ عادی است و گزارش نمی‌شود.
               خطاهایِ postexFetch (قطعیِ شبکه، وضعیتِ HTTP) reason ندارند؛
               پیامِ خودشان دلیلِ گویا است و همان می‌رود */
            if (e && e.reason !== 'postex_off') {
              liveReason = (e && e.message) || String((e && e.reason) || 'خطا');
            }
          }
        }
        const outQ = { ok: true, free: free, panel: panel, live: free ? null : live };
        /* v52 — اگر نرخِ زنده با جایگزین (مرکزِ استان) حساب شده باشد،
           دلیلش شفاف بالا می‌آید تا مدیر و مشتری بدانند نرخِ کدام شهر است */
        if (live && live.note) outQ.note = live.note;
        if (liveReason) outQ.liveReason = liveReason;
        return json(outQ, 200, origin);
      }

      /* ---------- پنلِ مدیر (Bearer ADMIN_TOKEN) ---------- */
      const auth = request.headers.get('Authorization') || '';
      const isAdmin = auth === 'Bearer ' + env.ADMIN_TOKEN;
      if (path.startsWith('/api/admin/')) {
        if (!isAdmin) return json({ error: 'دسترسی نداری' }, 401, origin);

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

        /* ---------- v44: پستکس — وضعیت و آزمایشِ اتصال ---------- */
        if (path === '/api/admin/postex/status' && request.method === 'GET') {
          const cfg = await siteCfg(env);
          return json({ ok: true, token: !!env.POSTEX_TOKEN, cfg: cfg.postex || {} }, 200, origin);
        }
        if (path === '/api/admin/postex/test' && request.method === 'POST') {
          if (!env.POSTEX_TOKEN) return json({ ok: false, error: 'توکنِ پستکس در Cloudflare ثبت نشده است (Secret با نامِ POSTEX_TOKEN)' }, 200, origin);
          pxDownUntil = 0;   /* آزمایشِ دستی همیشه از نو تلاش می‌کند، حتی وقتی مدارشکن باز است */
          try {
            /* دو درخواستِ موازی: بدترین حالت ~۶ ثانیه است و از مهلتِ ۱۰ ثانیه‌ایِ
               مرورگرِ پنل کمتر می‌ماند — قبلاً درخواستِ معلق، دکمه را برای همیشه
               روی «در حالِ آزمایش…» نگه می‌داشت */
            const rs = await Promise.allSettled([
              postexFetch(env, '/api/v1/locality/provinces'),
              postexFetch(env, '/api/v1/common/boxes')
            ]);
            const provs = rs[0].status === 'fulfilled' ? rs[0].value : null;
            const boxes = rs[1].status === 'fulfilled' ? rs[1].value : null;
            const bad = rs.find(function (r) { return r.status === 'rejected'; });
            if (!provs && !boxes) {
              const e = bad && bad.reason;
              return json({ ok: false, error: 'پستکس جواب نداد: ' + (e && e.message ? e.message : 'خطا') }, 200, origin);
            }
            const pArr = Array.isArray(provs) ? provs : (provs && (provs.data || provs.result || provs.provinces)) || [];
            const bArr = Array.isArray(boxes) ? boxes : (boxes && (boxes.data || boxes.result || boxes.boxes)) || [];
            const boxList = bArr.map(function (b) {
              return {
                id: b.id != null ? b.id : b.box_type_id,
                name: b.name || b.title || b.box_name || '',
                dims: (b.length != null && b.width != null) ? (b.length + '×' + b.width + '×' + (b.height != null ? b.height : '?')) : ''
              };
            }).filter(function (b) { return b.id != null; });
            const out = { ok: true, provinces: pArr.length, boxes: boxList, authStyle: pxAuthStyle || 'bearer' };
            if (bad) out.note = 'بخشی از جوابِ پستکس ناقص آمد: ' + (bad.reason && bad.reason.message ? bad.reason.message : 'خطا');
            /* v48 — ابعادِ رسمیِ جعبه‌ها در کش می‌ماند تا درخواستِ نرخ با
               همان ابعاد برود، نه با اعدادِ تایپ‌شدهٔ پنل */
            if (boxList.length) {
              pxBoxCache = { at: Date.now(), list: boxList.map(function (b) {
                const d = String(b.dims || '').split('×');
                return { id: b.id, length: Number(d[0]) || 0, width: Number(d[1]) || 0, height: Number(d[2]) || 0, weight: 0 };
              }) };
            }
            /* v48 — آزمونِ واقعیِ نرخ: اتصالِ سالم کافی نیست؛ اگر شهرِ مبدأ
               یا ابعاد رد شود، خرید بی‌صدا به نرخ‌نامهٔ پنل برمی‌گشته و
               هیچ‌کس نمی‌فهمید. حالا همین‌جا یک نرخِ آزمایشی گرفته می‌شود
               و اگر نیامد، دلیلِ دقیقش در پیامِ دکمه می‌آید. */
            try {
              const cfgT = await siteCfg(env);
              if (cfgT && cfgT.postex && cfgT.postex.enabled) {
                const dest = normFa(cfgT.postex.fromCity || '') === normFa('تهران') ? 'کرج' : 'تهران';
                out.quoteTest = await Promise.race([
                  postexQuote(env, cfgT, '', dest, 500000).then(function (q) {
                    return q && q.cost > 0 ? { ok: true, cost: q.cost, dest: dest, note: q.note || '' }
                      : { ok: false, error: 'نرخ نیامد' };
                  }, function (e) {
                    return { ok: false, error: (e && e.message) || 'خطا' };
                  }),
                  new Promise(function (res) {
                    setTimeout(function () { res({ ok: false, error: 'آزمونِ نرخ بیش از ۸ ثانیه طول کشید؛ دکمه را دوباره بزن' }); }, 8000);
                  })
                ]);
              }
            } catch (eQ) { out.quoteTest = { ok: false, error: (eQ && eQ.message) || 'خطا' }; }
            return json(out, 200, origin);
          } catch (e) {
            return json({ ok: false, error: 'پستکس جواب نداد: ' + (e && e.message ? e.message : 'خطا') }, 200, origin);
          }
        }

        /* ---------- v50: جست‌وجویِ شهر در فهرستِ پستکس ----------
           مدیر با بخشی از نام (مثلاً «کاش») نامِ واقعیِ شهر در پستکس را
           پیدا می‌کند و همان را دقیقاً در فیلدِ «شهرِ مبدأ» می‌گذارد */
        if (path === '/api/admin/postex/cities' && request.method === 'GET') {
          if (!env.POSTEX_TOKEN) return json({ ok: false, error: 'توکنِ پستکس در Cloudflare ثبت نشده است (Secret با نامِ POSTEX_TOKEN)' }, 200, origin);
          const q = normFa(url.searchParams.get('q') || '');
          try {
            const map = await pxCityMap(env);
            const all = Object.keys(map);
            const matches = q ? all.filter(function (k) {
              return k.indexOf(q) !== -1 || q.indexOf(k) !== -1;
            }).slice(0, 20) : [];
            return json({ ok: true, total: all.length, matches: matches }, 200, origin);
          } catch (e) {
            return json({ ok: false, error: (e && e.message) || 'پستکس در دسترس نیست' }, 200, origin);
          }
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

        const mAdmin = path.match(/^\/api\/admin\/orders\/([A-Z0-9-]+)$/);
        if (mAdmin && request.method === 'PATCH') {
          const body = await request.json().catch(() => ({}));
          const o = await env.DB.prepare('SELECT status,stock_done,paid_at FROM orders WHERE code=?1').bind(mAdmin[1]).first();
          if (!o) return json({ error: 'سفارش پیدا نشد' }, 404, origin);
          const status = body.status || o.status;
          const note = body.note !== undefined ? String(body.note) : undefined;
          const tracking = body.tracking !== undefined ? String(body.tracking) : undefined;
          const sets = ['status=?2', 'updated_at=?3'], vals = [status, Date.now()];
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
