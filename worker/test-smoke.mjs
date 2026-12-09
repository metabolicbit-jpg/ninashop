/* تستِ دودِ Worker: POST /api/orders و GET /api/admin/orders با env ساختگی */
import { readFileSync } from 'node:fs';
import worker, { __resetCaches } from './src/index.js';

const site = JSON.parse(readFileSync('../data/site.json', 'utf8'));
const products = JSON.parse(readFileSync('../data/products.json', 'utf8'));

const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  const u = String(url);
  const body = u.includes('products.json') ? JSON.stringify(products) : JSON.stringify(site);
  return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
};

const calls = [];
const contentStore = {};
function mkStmt(sql, args) {
  return {
    run: async () => {
      calls.push({ sql: sql.slice(0, 120), args: args || [] });
      if (sql.startsWith('INSERT INTO content')) contentStore[args[0]] = { json: args[1], updated_at: args[2] };
      return { success: true };
    },
    all: async () => {
      if (sql.includes('FROM push_subs')) return { results: globalThis.__pushSubs || [] };
      if (sql.includes('FROM content ORDER')) {
        return { results: Object.keys(contentStore).map(k => ({ key: k, json: contentStore[k].json, updated_at: contentStore[k].updated_at })) };
      }
      if (sql.includes("FROM orders WHERE status IN")) return { results: globalThis.__openOrders || [] };
      if (sql.includes('FROM orders WHERE buyer_email')) return { results: globalThis.__myOrders || [] };
      return { results: [] };
    },
    first: async () => {
      if (sql.includes('FROM content WHERE')) {
        const r = contentStore[args[0]];
        return r ? { json: r.json, updated_at: r.updated_at } : null;
      }
      if (sql.includes('FROM users WHERE')) return globalThis.__userRow || null;
      if (sql.includes('FROM sessions WHERE')) return globalThis.__sessionRow || null;
      return globalThis.__firstRow || null;
    },
    bind(...a) {
      /* مثل D1 واقعی: bind بدونِ this می‌شکند */
      if (this === undefined || this === null) throw new Error('bind بدونِ this صدا زده شد');
      return mkStmt(sql, a);
    }
  };
}
const db = { prepare(sql) { return mkStmt(sql); } };

const H = { 'Content-Type': 'application/json', Origin: 'https://banooi.ir' };

async function postOrder() {
  const req = new Request('https://api.banooi.ir/api/orders', {
    method: 'POST', headers: H,
    body: JSON.stringify({
      items: [{ id: products[0].id, qty: 2, size: 'M', color: '' }],
      buyer: { name: 'سارا محمدی', phone: '۰۹۱۲۳۴۵۶۷۸۹', province: 'تهران', city: 'تهران', address: 'خیابان ولیعصر، پلاک ۱۲، واحد ۳' }
    })
  });
  return worker.fetch(req, { DB: db, ADMIN_TOKEN: 'test-token' }, {});
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); }
}

/* ۱: ثبتِ سفارش */
const r1 = await postOrder();
const j1 = await r1.json();
check('POST /api/orders → 200', r1.status === 200, JSON.stringify(j1));
check('کدِ سفارش ساخته شد', /^N-[A-Z2-9]{7}$/.test(j1.code || ''), j1.code);
check('مبلغِ انگشت‌نگار = جمع + ارسال + آفست', j1.pricing && j1.pricing.payAmount === j1.pricing.itemsTotal + j1.pricing.shipping + j1.pricing.offset);
check('INSERT INTO orders صدا زده شد', calls.some(c => c.sql.startsWith('INSERT INTO')));
check('قیمت از products.json آمد', j1.pricing && j1.pricing.itemsTotal === products[0].price * 2, JSON.stringify(j1.pricing));

/* ۲: محصولِ ناشناس → خطایِ روشن */
const r2 = await worker.fetch(new Request('https://api.banooi.ir/api/orders', {
  method: 'POST', headers: H,
  body: JSON.stringify({ items: [{ id: 'nope', qty: 1 }], buyer: { name: 'سارا محمدی', phone: '09123456789', address: 'خیابان ولیعصر پلاک ۱۲' } })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('محصولِ ناشناس → 400 با پیام', r2.status === 400, String(r2.status));

/* ۳: پنلِ مدیر بدونِ توکن → 401 */
const r3 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/orders'), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('admin بدونِ توکن → 401', r3.status === 401, String(r3.status));

/* ۴: پنلِ مدیر با توکن → فهرست */
const r4 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/orders', { headers: { Authorization: 'Bearer test-token' } }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('admin با توکن → 200', r4.status === 200, String(r4.status));

/* ۵: PATCH وضعیت (اعمالِ مدیر) */
calls.length = 0;
globalThis.__firstRow = { status: 'sent', stock_done: 0, items: '[{"id":"short-naz","qty":1}]' };
const r5 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/orders/N-XB8NXFA', {
  method: 'PATCH', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }),
  body: JSON.stringify({ status: 'paid' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j5 = await r5.json();
check('PATCH وضعیت → 200', r5.status === 200, JSON.stringify(j5));
const upd = calls.filter(c => c.sql.startsWith('UPDATE'));
check('UPDATE orders اجرا شد', upd.length > 0);
check('ترتیبِ bind درست است (کد، وضعیت)', upd.length && upd[upd.length - 1].args[0] === 'N-XB8NXFA' && upd[upd.length - 1].args[1] === 'paid', JSON.stringify(upd));
globalThis.__firstRow = null;

/* ۶: محتوا (فاز ۲) */
const r6 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/content/products', {
  method: 'PUT', headers: H, body: JSON.stringify({ data: [{ id: 'p1', price: 99000 }] })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('PUT محتوا بدونِ توکن → 401', r6.status === 401, String(r6.status));

const r7 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/content/products', {
  method: 'PUT', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }),
  body: JSON.stringify({ data: [{ id: 'p1', price: 99000 }] })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('PUT محتوا با توکن → 200', r7.status === 200, JSON.stringify(await r7.json()));

const r8 = await worker.fetch(new Request('https://api.banooi.ir/api/content/products'), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j8 = await r8.json();
check('GET محتوایِ منتشرشده → 200 با داده', r8.status === 200 && j8.data && j8.data[0].id === 'p1', JSON.stringify(j8));

const r9 = await worker.fetch(new Request('https://api.banooi.ir/api/content/faq'), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('کلیدِ منتشرنشده → 404 (fallback سایت)', r9.status === 404, String(r9.status));

const r10 = await worker.fetch(new Request('https://api.banooi.ir/api/content/nope'), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('کلیدِ خارج از whitelist → 400', r10.status === 400, String(r10.status));

/* v33: همهٔ محتوایِ عمومی در یک درخواست */
const rAll = await worker.fetch(new Request('https://api.banooi.ir/api/content/all'), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const jAll = await rAll.json();
check('GET /api/content/all → 200', rAll.status === 200, String(rAll.status));
check('all شاملِ products منتشرشده است', !!(jAll.content && jAll.content.products && jAll.content.products.data && jAll.content.products.data[0].id === 'p1'), JSON.stringify(jAll).slice(0, 120));
check('all شاملِ faq منتشرنشده نیست', !(jAll.content && jAll.content.faq), JSON.stringify(jAll).slice(0, 120));
check('all کلیدِ غیرعمومی (expenses) را برنمی‌گرداند', !(jAll.content && jAll.content.expenses), JSON.stringify(jAll).slice(0, 120));
const rAllPut = await worker.fetch(new Request('https://api.banooi.ir/api/admin/content/expenses', {
  method: 'PUT', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }),
  body: JSON.stringify({ data: { note: 'x' } })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('PUT expenses → 200', rAllPut.status === 200, String(rAllPut.status));
const rAll2 = await worker.fetch(new Request('https://api.banooi.ir/api/content/all'), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const jAll2 = await rAll2.json();
check('بعد از انتشارِ expenses هم در all نیست', !(jAll2.content && jAll2.content.expenses), JSON.stringify(jAll2).slice(0, 120));

/* ۷: رسیدِ مشتری (متنِ پیامکِ بانکی) */
const r11 = await worker.fetch(new Request('https://api.banooi.ir/api/orders/N-XB8NXFA/receipt', {
  method: 'POST', headers: H, body: JSON.stringify({})
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('رسیدِ خالی → 400', r11.status === 400, String(r11.status));

calls.length = 0;
globalThis.__firstRow = { status: 'created' };
const r12 = await worker.fetch(new Request('https://api.banooi.ir/api/orders/N-XB8NXFA/receipt', {
  method: 'POST', headers: H, body: JSON.stringify({ text: 'واریز ۱۸۶٬۰۵۵ تومان از کارت ۶۲۳۵…' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j12 = await r12.json();
check('رسید با متن → 200 و status=sent', r12.status === 200 && j12.status === 'sent', JSON.stringify(j12));
check('UPDATE با ستونِ receipt اجرا شد', calls.some(c => c.sql.startsWith('UPDATE') && c.sql.includes('receipt_text')), JSON.stringify(calls));
globalThis.__firstRow = null;

/* ۸: تأییدِ خودکارِ پیامکی (مبلغِ انگشت‌نگار) */
const r13 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/sms', {
  method: 'POST', headers: H, body: JSON.stringify({ text: 'واریز 186,055 تومان' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('پیامک بدونِ توکن → 401', r13.status === 401, String(r13.status));

calls.length = 0;
globalThis.__openOrders = [{ code: 'N-TEST01', pricing: JSON.stringify({ payAmount: 186055 }) }];
globalThis.__firstRow = { status: 'sent', stock_done: 0, items: '[{"id":"p1","qty":1}]' };
const r14 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/sms', {
  method: 'POST', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }),
  body: JSON.stringify({ text: 'بانک ملت: واریز به کارت ۶۲۳۵… مبلغ ۱۸۶٬۰۵۵ تومان …' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j14 = await r14.json();
check('پیامکِ هم‌مبلغ → سفارشِ درست تأیید شد', r14.status === 200 && j14.ok && j14.matches && j14.matches.length === 1 && j14.matches[0].code === 'N-TEST01' && j14.matches[0].amount === 186055, JSON.stringify(j14));
check('کاهشِ موجودی در stock_ledger اجرا شد', calls.some(c => c.sql.startsWith('INSERT OR IGNORE INTO stock_ledger')), JSON.stringify(calls));
check('UPDATE با paid_via=sms اجرا شد', calls.some(c => c.sql.startsWith('UPDATE') && c.sql.includes("status='paid'")), JSON.stringify(calls));

const r15 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/sms', {
  method: 'POST', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }),
  body: JSON.stringify({ text: 'بانک: برداشت ۵۰۰٬۰۰۰ تومان از کارت …' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j15 = await r15.json();
check('پیامکِ بی‌تطبیق → ok:false با دلیل', r15.status === 200 && j15.ok === false && j15.reason, JSON.stringify(j15));

/* ۹: چند پیامکِ همزمان — یک ریالی و یک تومانی، هرکدام برایِ یک سفارش */
calls.length = 0;
globalThis.__openOrders = [
  { code: 'N-TEST01', pricing: JSON.stringify({ payAmount: 186055 }) },
  { code: 'N-TEST02', pricing: JSON.stringify({ payAmount: 245000 }) }
];
globalThis.__firstRow = { status: 'sent', stock_done: 0, items: '[{"id":"p1","qty":1}]' };
const r16 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/sms', {
  method: 'POST', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }),
  body: JSON.stringify({ text: 'بانک ملت: واریز ۱٬۸۶۰٬۵۵۰ ریال به کارت … ||| بانک سامان: واریز ۲۴۵٬۰۰۰ تومان …' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j16 = await r16.json();
check('دو پیامکِ همزمان (ریال+تومان) → هر دو سفارش تأیید شد',
  r16.status === 200 && j16.ok && j16.matches && j16.matches.length === 2 &&
  j16.matches.some(m => m.code === 'N-TEST01' && m.amount === 186055) &&
  j16.matches.some(m => m.code === 'N-TEST02' && m.amount === 245000) &&
  (!j16.unmatched || j16.unmatched.length === 0), JSON.stringify(j16));
check('دو کاهشِ موجودی در stock_ledger اجرا شد',
  calls.filter(c => c.sql.startsWith('INSERT OR IGNORE INTO stock_ledger')).length >= 2, JSON.stringify(calls));
globalThis.__openOrders = null;
globalThis.__firstRow = null;

/* ۱۰: حسابداری (فروشِ تأییدشده + انبار) */
globalThis.__openOrders = [{ code: 'N-TEST01', pricing: JSON.stringify({ payAmount: 186055 }), paid_at: Date.now() }];
const r17 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/accounting', { headers: H }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('حسابداری بدونِ توکن → 401', r17.status === 401, String(r17.status));
const r18 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/accounting', {
  headers: Object.assign({}, H, { Authorization: 'Bearer test-token' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j18 = await r18.json();
check('حسابداری → فروشِ تأییدشده برگشت', r18.status === 200 && j18.ok && j18.paid && j18.paid.length === 1 && j18.paid[0].amount === 186055 && j18.paid[0].code === 'N-TEST01', JSON.stringify(j18));
check('حسابداری → انبار و شمارشِ وضعیت‌ها برگشت', Array.isArray(j18.stock) && j18.counts && typeof j18.counts === 'object', JSON.stringify(j18));
globalThis.__openOrders = null;

/* ۱۱: تأییدِ دستی (PATCH) باید paid_at و paid_via بنویسد — باگِ تبِ خالیِ حسابداری */
globalThis.__firstRow = { status: 'sent', stock_done: 0, paid_at: 0, items: '[{"id":"p1","qty":1}]' };
const callsBeforePatch = calls.length;
const r19 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/orders/N-TEST09', {
  method: 'PATCH', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }),
  body: JSON.stringify({ status: 'paid' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('PATCH تأییدِ دستی → 200', r19.status === 200, String(r19.status));
const patchCalls = calls.slice(callsBeforePatch);
check('PATCH تأییدِ دستی → paid_at و paid_via در UPDATE نوشته شد',
  patchCalls.some(c => c.sql.startsWith('UPDATE orders') && c.sql.includes('paid_at=') && c.sql.includes("paid_via='admin'")),
  JSON.stringify(patchCalls.map(c => c.sql)));
const callsBeforeShip = calls.length;
globalThis.__firstRow = { status: 'paid', stock_done: 1, paid_at: 12345, items: '[{"id":"p1","qty":1}]' };
await worker.fetch(new Request('https://api.banooi.ir/api/admin/orders/N-TEST09', {
  method: 'PATCH', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }),
  body: JSON.stringify({ status: 'shipped' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const shipCalls = calls.slice(callsBeforeShip);
check('PATCH ارسالِ سفارشِ قبلاًپرداخت‌شده → paid_at دست‌نخورده',
  !shipCalls.some(c => c.sql.includes('paid_at=')), JSON.stringify(shipCalls.map(c => c.sql)));
globalThis.__firstRow = null;

/* ۱۲: سفارشِ قدیمیِ تأییدشده (paid_at=۰) با updated_at در حسابداری دیده می‌شود */
const oldUpdated = Date.now() - 3 * 86400000;
globalThis.__openOrders = [{ code: 'N-X33XYEZ', pricing: JSON.stringify({ payAmount: 186055 }), paid_at: 0, updated_at: oldUpdated }];
const r20 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/accounting', {
  headers: Object.assign({}, H, { Authorization: 'Bearer test-token' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j20 = await r20.json();
check('سفارشِ تأییدشده با paid_at=۰ → در حسابداری با updated_at دیده شد',
  r20.status === 200 && j20.ok && j20.paid && j20.paid.length === 1 && j20.paid[0].code === 'N-X33XYEZ' && j20.paid[0].paidAt === oldUpdated, JSON.stringify(j20));
globalThis.__openOrders = null;

/* ۱۳: هزینه‌ها — ذخیره در D1، برگشت در حسابداری، و مخفی‌ماندن از GET عمومی */
const r21 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/content/expenses', {
  method: 'PUT', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }),
  body: JSON.stringify({ data: [{ label: 'خریدِ جنس', amount: 500000, at: Date.now() }] })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('PUT هزینه‌ها با توکن → 200', r21.status === 200, String(r21.status));
const r22 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/content/expenses', {
  method: 'PUT', headers: H, body: JSON.stringify({ data: [] })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('PUT هزینه‌ها بدونِ توکن → 401', r22.status === 401, String(r22.status));
const r23 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/accounting', {
  headers: Object.assign({}, H, { Authorization: 'Bearer test-token' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j23 = await r23.json();
check('حسابداری → هزینه‌هایِ ذخیره‌شده برگشت',
  r23.status === 200 && Array.isArray(j23.expenses) && j23.expenses.length === 1 && j23.expenses[0].amount === 500000, JSON.stringify(j23.expenses));
const r24 = await worker.fetch(new Request('https://api.banooi.ir/api/content/expenses', { headers: H }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('GET عمومیِ هزینه‌ها → 400 (دادهٔ مالی عمومی نمی‌شود)', r24.status === 400, String(r24.status));
const r25 = await worker.fetch(new Request('https://api.banooi.ir/api/content/site', { headers: H }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('GET عمومیِ site → همچنان کار می‌کند (404 چون منتشر نشده)', r25.status === 404, String(r25.status));

/* ۱۴: حسابِ کاربری — ثبت‌نام، ورود، نشست، سفارش‌هایِ من */
const r26 = await worker.fetch(new Request('https://api.banooi.ir/api/auth/register', {
  method: 'POST', headers: H, body: JSON.stringify({ email: 'bad', password: '123456' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('ثبت‌نام با ایمیلِ بد → 400', r26.status === 400, String(r26.status));

const r27 = await worker.fetch(new Request('https://api.banooi.ir/api/auth/register', {
  method: 'POST', headers: H, body: JSON.stringify({ email: 'sara@example.com', password: '123' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('ثبت‌نام با رمزِ کوتاه → 400', r27.status === 400, String(r27.status));

const regCallsBefore = calls.length;
const r28 = await worker.fetch(new Request('https://api.banooi.ir/api/auth/register', {
  method: 'POST', headers: H, body: JSON.stringify({ email: 'Sara@Example.com', password: 'secret123', name: 'سارا' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j28 = await r28.json();
check('ثبت‌نام → 200 با توکن و ایمیلِ کوچک‌شده', r28.status === 200 && j28.ok && /^[0-9a-f]{48}$/.test(j28.token || '') && j28.email === 'sara@example.com', JSON.stringify(j28));
check('ثبت‌نام → INSERT INTO users و sessions', calls.slice(regCallsBefore).some(c => c.sql.startsWith('INSERT INTO users')) && calls.slice(regCallsBefore).some(c => c.sql.startsWith('INSERT INTO sessions')), JSON.stringify(calls.slice(regCallsBefore).map(c => c.sql)));
check('ثبت‌نام → رمزِ هش‌شده (نه خام) ذخیره شد', calls.slice(regCallsBefore).some(c => c.sql.startsWith('INSERT INTO users') && String(c.args[2]).startsWith('pbkdf2$') && !String(c.args[2]).includes('secret123')), JSON.stringify(calls.slice(regCallsBefore).map(c => c.sql)));

globalThis.__userRow = { email: 'sara@example.com', name: 'سارا', pass: String(calls.find(c => c.sql.startsWith('INSERT INTO users')).args[2]), created_at: Date.now() };
const r29 = await worker.fetch(new Request('https://api.banooi.ir/api/auth/register', {
  method: 'POST', headers: H, body: JSON.stringify({ email: 'sara@example.com', password: 'secret123' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('ثبت‌نامِ تکراری → 409', r29.status === 409, String(r29.status));

const r30 = await worker.fetch(new Request('https://api.banooi.ir/api/auth/login', {
  method: 'POST', headers: H, body: JSON.stringify({ email: 'sara@example.com', password: 'wrong-pass' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('ورود با رمزِ غلط → 401', r30.status === 401, String(r30.status));

const r31 = await worker.fetch(new Request('https://api.banooi.ir/api/auth/login', {
  method: 'POST', headers: H, body: JSON.stringify({ email: 'sara@example.com', password: 'secret123' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j31 = await r31.json();
check('ورود با رمزِ درست → 200 با توکن', r31.status === 200 && j31.ok && /^[0-9a-f]{48}$/.test(j31.token || '') && j31.name === 'سارا', JSON.stringify(j31));

const sTok = j31.token;
globalThis.__sessionRow = { email: 'sara@example.com', expires_at: Date.now() + 86400000 };
const r32 = await worker.fetch(new Request('https://api.banooi.ir/api/me', { headers: Object.assign({}, H, { Authorization: 'Bearer ' + sTok }) }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j32 = await r32.json();
check('GET /api/me با توکن → ایمیل و نام', r32.status === 200 && j32.email === 'sara@example.com' && j32.name === 'سارا', JSON.stringify(j32));

const r33 = await worker.fetch(new Request('https://api.banooi.ir/api/me', { headers: H }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('GET /api/me بدونِ توکن → 401', r33.status === 401, String(r33.status));

globalThis.__sessionRow = { email: 'sara@example.com', expires_at: Date.now() - 1000 };
const r34 = await worker.fetch(new Request('https://api.banooi.ir/api/me', { headers: Object.assign({}, H, { Authorization: 'Bearer ' + sTok }) }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('نشستِ منقضی → 401', r34.status === 401, String(r34.status));
globalThis.__sessionRow = { email: 'sara@example.com', expires_at: Date.now() + 86400000 };

globalThis.__myOrders = [{ code: 'N-MINE01', status: 'paid', items: '[]', pricing: '{"payAmount":186055}', buyer_name: 'سارا', buyer_phone: '09123456789', buyer_province: '', buyer_city: '', buyer_address: 'تهران', buyer_note: '', note: '', tracking: '123', paid_at: 5, created_at: 10, expires_at: 20, updated_at: 30 }];
const r35 = await worker.fetch(new Request('https://api.banooi.ir/api/me/orders', { headers: Object.assign({}, H, { Authorization: 'Bearer ' + sTok }) }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const j35 = await r35.json();
check('سفارش‌هایِ من → سفارشِ خودِ کاربر با وضعیت و رهگیری', r35.status === 200 && j35.ok && j35.orders.length === 1 && j35.orders[0].code === 'N-MINE01' && j35.orders[0].tracking === '123' && j35.orders[0].pricing.payAmount === 186055, JSON.stringify(j35));

const r36 = await worker.fetch(new Request('https://api.banooi.ir/api/auth/logout', { method: 'POST', headers: Object.assign({}, H, { Authorization: 'Bearer ' + sTok }) }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('خروج → 200 و DELETE sessions', r36.status === 200 && calls.some(c => c.sql.startsWith('DELETE FROM sessions')), String(r36.status));

/* سفارش با ایمیلِ خریدار: INSERT باید buyer_email را بنویسد */
calls.length = 0;
const r37 = await worker.fetch(new Request('https://api.banooi.ir/api/orders', {
  method: 'POST', headers: H,
  body: JSON.stringify({
    items: [{ id: products[0].id, qty: 1, size: 'M', color: '' }],
    buyer: { name: 'سارا محمدی', phone: '۰۹۱۲۳۴۵۶۷۸۹', province: 'تهران', city: 'تهران', address: 'خیابان ولیعصر، پلاک ۱۲، واحد ۳', email: 'Sara@Example.com' }
  })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('سفارش با ایمیل → 200 و buyer_email در INSERT (کوچک‌شده)', r37.status === 200 && calls.some(c => c.sql.startsWith('INSERT INTO orders') && c.args[10] === 'sara@example.com'), JSON.stringify(calls.filter(c => c.sql.startsWith('INSERT INTO orders')).map(c => c.sql + ' | ' + c.args[10])));
const r38 = await worker.fetch(new Request('https://api.banooi.ir/api/orders', {
  method: 'POST', headers: H,
  body: JSON.stringify({
    items: [{ id: products[0].id, qty: 1 }],
    buyer: { name: 'سارا محمدی', phone: '۰۹۱۲۳۴۵۶۷۸۹', address: 'خیابان ولیعصر، پلاک ۱۲، واحد ۳', email: 'not-an-email' }
  })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('سفارش با ایمیلِ بد → 400', r38.status === 400, String(r38.status));
globalThis.__userRow = null;
globalThis.__sessionRow = null;
globalThis.__myOrders = null;

/* ۱۵: هزینهٔ پست (v41 نرخ‌نامهٔ پنل + v55 تعرفهٔ رسمی) */
/* v55/v56 — با تعرفهٔ روشن (پیکربندیِ واقعیِ site.json با مالیاتِ ۱۰٪)، هزینهٔ پستِ سفارشِ تهران
   از تعرفهٔ رسمی می‌آید: غیرهمجوارِ ۵۰۰ گرمِ پیشتاز ۹۰۰۰۰۰ ریال × ۱٫۲ (کلانشهر) × ۱٫۰۵ (حاشیه) × ۱٫۱ (مالیات) ÷ ۱۰ */
check('سفارشِ تهران → پستِ تعرفه‌ایِ تهران در pricing (۱۲۴۷۴۰)', j1.pricing && j1.pricing.shipping === 124740, JSON.stringify(j1.pricing));

/* نرخِ متفاوتِ استان و شهر، سقفِ رایگان، و مقدم‌بودنِ شهر بر استان
   (اینجا تعرفه را خاموش می‌کنیم تا منطقِ نرخ‌نامهٔ پنل جدا آزموده شود) */
__resetCaches();
const siteShip = Object.assign({}, site, {
  postex: { enabled: false },
  shippingRates: { enabled: true, default: 100000, freeAbove: 2000000,
    byProvince: { 'تهران': 45000, 'فارس': 80000 }, byCity: { 'نجف‌آباد': 70000 } }
});
globalThis.fetch = async (url) => {
  const u = String(url);
  const body = u.includes('products.json') ? JSON.stringify(products) : JSON.stringify(siteShip);
  return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
};
async function shipOf(buyer, items) {
  const r = await worker.fetch(new Request('https://api.banooi.ir/api/orders', {
    method: 'POST', headers: H,
    body: JSON.stringify({ items: items || [{ id: products[0].id, qty: 1 }], buyer: buyer })
  }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
  const j = await r.json();
  return j.pricing ? j.pricing.shipping : ('err:' + JSON.stringify(j));
}
check('نرخِ استانِ تهران → ۴۵ هزار', await shipOf({ name: 'سارا', phone: '09123456789', address: 'آدرسِ کاملِ تست', province: 'تهران', city: 'تهران' }) === 45000);
check('نرخِ استانِ فارس → ۸۰ هزار', await shipOf({ name: 'سارا', phone: '09123456789', address: 'آدرسِ کاملِ تست', province: 'فارس', city: 'شیراز' }) === 80000);
check('نرخِ شهرِ نجف‌آباد بر استانِ اصفهان مقدم', await shipOf({ name: 'سارا', phone: '09123456789', address: 'آدرسِ کاملِ تست', province: 'اصفهان', city: 'نجف‌آباد' }) === 70000);
check('استانِ بدونِ نرخ → پیش‌فرضِ ۱۰۰ هزار', await shipOf({ name: 'سارا', phone: '09123456789', address: 'آدرسِ کاملِ تست', province: 'سیستان و بلوچستان', city: 'زابل' }) === 100000);
check('بالای سقفِ رایگان → پستِ صفر', await shipOf({ name: 'سارا', phone: '09123456789', address: 'آدرسِ کاملِ تست', province: 'فارس', city: 'شیراز' }, [{ id: products[0].id, qty: 20 }]) === 0);
check('نویسه‌های عربی/فاصلهٔ اضافه هم می‌خورند (نجف‌آباد بدونِ نیم‌فاصله)', await shipOf({ name: 'سارا', phone: '09123456789', address: 'آدرسِ کاملِ تست', province: 'اصفهان', city: 'نجف آباد' }) === 70000);
__resetCaches();
const siteFlat = Object.assign({}, site, { postex: { enabled: false }, shippingRates: { enabled: false, default: 999 } });
globalThis.fetch = async (url) => {
  const u = String(url);
  const body = u.includes('products.json') ? JSON.stringify(products) : JSON.stringify(siteFlat);
  return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
};
check('حالتِ «مبلغِ ثابت» → همان هزینهٔ ارسالِ قدیمی', await shipOf({ name: 'سارا', phone: '09123456789', address: 'آدرسِ کاملِ تست', province: 'تهران', city: 'تهران' }) === Number(site.payments.cardToCard.shippingFee || 0));
__resetCaches();
globalThis.fetch = async (url) => {
  const u = String(url);
  const body = u.includes('products.json') ? JSON.stringify(products) : JSON.stringify(site);
  return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
};

/* ۱۶: وب‌پوشِ مدیران (v41) */
const rpk = await worker.fetch(new Request('https://api.banooi.ir/api/push/key'), { DB: db }, {});
const jpk = await rpk.json();
check('GET /api/push/key → کلیدِ عمومیِ VAPID', rpk.status === 200 && jpk.ok && typeof jpk.publicKey === 'string' && jpk.publicKey.length > 80, JSON.stringify(jpk).slice(0, 80));

const rps1 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/push/subscribe', {
  method: 'POST', headers: H, body: JSON.stringify({ endpoint: 'https://fcm.googleapis.com/ep1', keys: { p256dh: 'k', auth: 'a' } })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('ثبتِ اشتراک بدونِ توکن → 401', rps1.status === 401, String(rps1.status));

const rps2 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/push/subscribe', {
  method: 'POST', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }),
  body: JSON.stringify({ endpoint: 'http://insecure/ep', keys: { p256dh: 'k', auth: 'a' } })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('اشتراکِ غیرِ https → 400', rps2.status === 400, String(rps2.status));

const rps3 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/push/subscribe', {
  method: 'POST', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }),
  body: JSON.stringify({ endpoint: 'https://fcm.googleapis.com/ep1', keys: { p256dh: 'k1', auth: 'a1' }, label: 'گوشیِ مدیر' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('ثبتِ اشتراک با توکن → 200 و CREATE TABLE + INSERT', rps3.status === 200 &&
  calls.some(c => c.sql.startsWith('CREATE TABLE IF NOT EXISTS push_subs')) &&
  calls.some(c => c.sql.startsWith('INSERT INTO push_subs')), JSON.stringify(await rps3.json()));

globalThis.__pushSubs = [{ endpoint: 'https://fcm.googleapis.com/ep1', label: 'گوشیِ مدیر', created_at: 1 }];
const rpl = await worker.fetch(new Request('https://api.banooi.ir/api/admin/push/list', {
  headers: Object.assign({}, H, { Authorization: 'Bearer test-token' })
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const jpl = await rpl.json();
check('فهرستِ اشتراک‌ها → ۱ دستگاه', rpl.status === 200 && jpl.ok && jpl.subs.length === 1, JSON.stringify(jpl));

const rpt = await worker.fetch(new Request('https://api.banooi.ir/api/admin/push/test', {
  method: 'POST', headers: Object.assign({}, H, { Authorization: 'Bearer test-token' }), body: '{}'
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const jpt = await rpt.json();
check('اعلانِ آزمایشی بدونِ کلیدِ خصوصی → با پیامِ روشن رد می‌شود (سفارش نمی‌شکند)',
  rpt.status === 200 && jpt.ok && jpt.result && jpt.result.sent === 0 && jpt.result.skipped, JSON.stringify(jpt));
globalThis.__pushSubs = null;

/* ۱۷: هزینهٔ ارسال — تعرفهٔ رسمیِ پست ۱۴۰۵ (v55؛ v56: مالیات و وزنِ واقعی) */
const siteTariff = Object.assign({}, site, {
  postex: { enabled: true, service: 'pishtaz', originProvince: 'اصفهان',
            weightGrams: 500, bufferPct: 5, vatPct: 0, surchargeWide: true, surchargeMetro: true },
  shippingRates: { enabled: true, default: 100000, freeAbove: 2000000,
    byProvince: { 'تهران': 45000, 'فارس': 80000 }, byCity: { 'نجف‌آباد': 70000 } }
});
function mockWithSite(cfgObj) {
  return async (url) => {
    const u = String(url);
    const body = u.includes('products.json') ? JSON.stringify(products) : JSON.stringify(cfgObj);
    return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
}
const envPx = { DB: db, ADMIN_TOKEN: 'test-token' };

__resetCaches();
globalThis.fetch = mockWithSite(siteTariff);
/* درون‌استانی: ۷۰۰۰۰۰ ریال × ۱٫۰۵ (استانِ پهناور) × ۱٫۰۵ (حاشیهٔ احتیاط) ÷ ۱۰ = ۷۷۱۷۵ تومان */
const q1 = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('اصفهان') + '&city=' + encodeURIComponent('نجف‌آباد') + '&total=300000'), envPx, {});
const jq1 = await q1.json();
check('quote تعرفه‌ای → درون‌استانیِ پیشتاز ۵۰۰ گرم = ۷۷۱۷۵ تومان',
  q1.status === 200 && jq1.ok && jq1.live && jq1.live.cost === 77175 && jq1.live.zone === 'درون‌استانی', JSON.stringify(jq1));
check('quote تعرفه‌ای → نرخِ پنل هم در جواب هست (نجف‌آباد: ۷۰ هزار)', jq1.panel === 70000, JSON.stringify(jq1));
check('quote تعرفه‌ای → note شفاف با «تعرفهٔ رسمیِ پست ۱۴۰۵» و «حاشیهٔ احتیاط +۵٪»',
  typeof jq1.note === 'string' && jq1.note.includes('تعرفهٔ رسمیِ پست ۱۴۰۵') && jq1.note.includes('حاشیهٔ احتیاط +۵٪'), jq1.note);

/* همجوار: قم ۸۰۰۰۰۰ × ۱٫۰۵ ÷ ۱۰ = ۸۴۰۰۰ */
const q2 = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('قم') + '&city=' + encodeURIComponent('قم') + '&total=300000'), envPx, {});
const jq2 = await q2.json();
check('quote تعرفه‌ای → همجوارِ قم = ۸۴۰۰۰ تومان', jq2.live && jq2.live.cost === 84000 && jq2.live.zone === 'برون‌استانیِ همجوار', JSON.stringify(jq2));

/* غیرهمجوار + کلانشهر: تهران ۹۰۰۰۰۰ × ۱٫۲ × ۱٫۰۵ ÷ ۱۰ = ۱۱۳۴۰۰ */
const q3 = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('تهران') + '&city=' + encodeURIComponent('تهران') + '&total=190000'), envPx, {});
const jq3 = await q3.json();
check('quote تعرفه‌ای → غیرهمجوارِ تهران با +۲۰٪ کلانشهر = ۱۱۳۴۰۰ تومان',
  jq3.live && jq3.live.cost === 113400 && jq3.live.zone === 'برون‌استانیِ غیرهمجوار' &&
  typeof jq3.note === 'string' && jq3.note.includes('کلانشهر +۲۰٪'), JSON.stringify(jq3));

/* استانِ پهناورِ دیگر: فارس همجوارِ اصفهان است؛ ۸۰۰۰۰۰ × ۱٫۰۵ × ۱٫۰۵ ÷ ۱۰ = ۸۸۲۰۰ */
const q4 = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('فارس') + '&city=' + encodeURIComponent('شیراز') + '&total=300000'), envPx, {});
const jq4 = await q4.json();
check('quote تعرفه‌ای → فارس (همجوار + پهناور) = ۸۸۲۰۰ تومان', jq4.live && jq4.live.cost === 88200, JSON.stringify(jq4));

/* مازادِ کیلوگرمیِ پیشتاز: ۱۵۰۰ گرم = ۱۰۰۰۰۰۰ + ۱۷۵۰۰۰ (غیرهمجوار)؛ تهران: ×۱٫۲۶ ÷ ۱۰ = ۱۴۸۰۵۰ */
__resetCaches();
siteTariff.postex.weightGrams = 1500;
globalThis.fetch = mockWithSite(siteTariff);
const q5 = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('تهران') + '&city=' + encodeURIComponent('تهران') + '&total=190000'), envPx, {});
const jq5 = await q5.json();
check('quote تعرفه‌ای → ۱۵۰۰ گرم با مازادِ کیلوگرمی = ۱۴۸۰۵۰ تومان',
  jq5.live && jq5.live.cost === 148050 && typeof jq5.note === 'string' && jq5.note.includes('مازاد'), JSON.stringify(jq5));
siteTariff.postex.weightGrams = 500;

/* پستِ پایه بالایِ ۲ کیلو → weight_over → نرخِ پنل با liveReason گویا */
__resetCaches();
siteTariff.postex.service = 'base';
siteTariff.postex.weightGrams = 2500;
globalThis.fetch = mockWithSite(siteTariff);
const q6 = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('قم') + '&city=' + encodeURIComponent('قم') + '&total=300000'), envPx, {});
const jq6 = await q6.json();
check('پستِ پایه ۲٫۵ کیلو → live:null و liveReason با «۲ کیلوگرم»',
  jq6.live === null && typeof jq6.liveReason === 'string' && jq6.liveReason.includes('۲ کیلوگرم'), JSON.stringify(jq6));
siteTariff.postex.service = 'pishtaz';
siteTariff.postex.weightGrams = 500;

/* استانِ خالی → liveReason گویا، نه نرخِ اشتباه */
__resetCaches();
globalThis.fetch = mockWithSite(siteTariff);
const q7 = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=&city=&total=300000'), envPx, {});
const jq7 = await q7.json();
check('استانِ خالی → live:null و liveReason با «استان»', jq7.live === null &&
  typeof jq7.liveReason === 'string' && jq7.liveReason.includes('استان'), JSON.stringify(jq7));

/* v56 — وزنِ واقعیِ سبد: تبریز ۱۰۰۰ گرم (غیرهمجوار، بدونِ پهناور/کلانشهر) = ۱۰۰۰۰۰۰ × ۱٫۰۵ ÷ ۱۰ = ۱۰۵۰۰۰ */
const q8 = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('آذربایجان شرقی') + '&city=' + encodeURIComponent('تبریز') + '&total=300000&weight=1000'), envPx, {});
const jq8 = await q8.json();
check('quote با وزنِ ۱۰۰۰ گرم → تبریز = ۱۰۵۰۰۰ تومان (نه ۵۰۰ گرمیِ ۹۴۵۰۰)',
  jq8.live && jq8.live.cost === 105000, JSON.stringify(jq8));

/* v56 — مالیاتِ ۱۰٪ ارزش افزوده: قم ۸۰۰۰۰۰ × ۱٫۰۵ × ۱٫۱ ÷ ۱۰ = ۹۲۴۰۰ */
__resetCaches();
siteTariff.postex.vatPct = 10;
globalThis.fetch = mockWithSite(siteTariff);
const q9 = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('قم') + '&city=' + encodeURIComponent('قم') + '&total=300000'), envPx, {});
const jq9 = await q9.json();
check('quote با مالیاتِ ۱۰٪ → قم = ۹۲۴۰۰ تومان', jq9.live && jq9.live.cost === 92400 &&
  typeof jq9.note === 'string' && jq9.note.includes('مالیاتِ ارزش افزوده +۱۰٪'), JSON.stringify(jq9));
siteTariff.postex.vatPct = 0;

/* v58 — بسته‌بندی جدا از تعرفه: live.cost فقط پست (۸۴۰۰۰)، live.packaging جدا (۱۰۰۰۰)، live.total = ۹۴۰۰۰ */
__resetCaches();
siteTariff.postex.packagingCostToman = 10000;
globalThis.fetch = mockWithSite(siteTariff);
const q9b = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('قم') + '&city=' + encodeURIComponent('قم') + '&total=300000&packaging=packet'), envPx, {});
const jq9b = await q9b.json();
check('quote با پاکتِ ۱۰ هزار تومانی → پستِ ۸۴۰۰۰ + بسته‌بندیِ ۱۰۰۰۰ = کلِ ۹۴۰۰۰',
  jq9b.live && jq9b.live.cost === 84000 && jq9b.live.packaging === 10000 && jq9b.live.total === 94000, JSON.stringify(jq9b));
siteTariff.postex.packagingCostToman = 0;

/* v58 — کارتن: boxCostToman جای packagingCostToman را می‌گیرد */
__resetCaches();
siteTariff.postex.boxCostToman = 20000;
globalThis.fetch = mockWithSite(siteTariff);
const q9d = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('قم') + '&city=' + encodeURIComponent('قم') + '&total=300000&packaging=box'), envPx, {});
const jq9d = await q9d.json();
check('quote با کارتنِ ۲۰ هزار تومانی → کلِ ۱۰۴۰۰۰ (پاکتِ صفر اثری ندارد)',
  jq9d.live && jq9d.live.cost === 84000 && jq9d.live.packaging === 20000 && jq9d.live.total === 104000, JSON.stringify(jq9d));
siteTariff.postex.boxCostToman = 0;

/* v58 — بسته‌بندی + مالیاتِ هم‌زمان: پاکت بیرونِ ضریبِ مالیات می‌ماند (قم ۸۰۰۰۰۰ × ۱٫۰۵ × ۱٫۱ = ۹۲۴۰۰ ریالِ پست + ۱۰۰۰۰۰ ریالِ پاکت = ۱۰۲۴۰۰ تومان) */
__resetCaches();
siteTariff.postex.vatPct = 10;
siteTariff.postex.packagingCostToman = 10000;
globalThis.fetch = mockWithSite(siteTariff);
const q9c = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('قم') + '&city=' + encodeURIComponent('قم') + '&total=300000&packaging=packet'), envPx, {});
const jq9c = await q9c.json();
check('بسته‌بندی + مالیاتِ هم‌زمان → پستِ ۹۲۴۰۰ + پاکتِ ۱۰۰۰۰ = ۱۰۲۴۰۰ (پاکت بیرونِ ضریبِ مالیات)',
  jq9c.live && jq9c.live.cost === 92400 && jq9c.live.total === 102400, JSON.stringify(jq9c));
siteTariff.postex.vatPct = 0;
siteTariff.postex.packagingCostToman = 0;

/* v56 — وزنِ واقعی در سفارش: محصولِ ۷۵۰ گرمی + بسته‌بندیِ ۵۰ = ۸۰۰ گرم؛ نجف‌آباد (درون‌استانیِ تا ۱ کیلو) ۸۰۰۰۰۰ × ۱٫۱۰۲۵ ÷ ۱۰ = ۸۸۲۰۰ */
__resetCaches();
const productsW = products.map(function (p, i) {
  const c = Object.assign({}, p);
  if (i === 0) c.weightGrams = 750;
  return c;
});
const siteW = Object.assign({}, siteTariff, { });
globalThis.fetch = async (url) => {
  const u = String(url);
  const body = u.includes('products.json') ? JSON.stringify(productsW) : JSON.stringify(siteW);
  return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
};
const rOw = await worker.fetch(new Request('https://api.banooi.ir/api/orders', {
  method: 'POST', headers: H,
  body: JSON.stringify({ items: [{ id: products[0].id, qty: 1 }], buyer: { name: 'سارا', phone: '09123456789', address: 'آدرسِ کاملِ تست', province: 'اصفهان', city: 'نجف‌آباد' } })
}), envPx, {});
const jOw = await rOw.json();
check('سفارش با وزنِ واقعی (۷۵۰+۵۰ گرم) → هزینهٔ پست = ۸۸۲۰۰', jOw.pricing && jOw.pricing.shipping === 88200, JSON.stringify(jOw.pricing));

/* بازگشت به mockِ عادی برایِ بقیهٔ آزمون‌هایِ این بخش */
__resetCaches();
globalThis.fetch = mockWithSite(siteTariff);

/* سفارش: هزینهٔ نهاییِ pricing = نرخِ تعرفه‌ایِ درون‌استانی */
const rOpx = await worker.fetch(new Request('https://api.banooi.ir/api/orders', {
  method: 'POST', headers: H,
  body: JSON.stringify({ items: [{ id: products[0].id, qty: 1 }], buyer: { name: 'سارا', phone: '09123456789', address: 'آدرسِ کاملِ تست', province: 'اصفهان', city: 'نجف‌آباد' } })
}), envPx, {});
const jOpx = await rOpx.json();
check('سفارش با تعرفهٔ روشن → هزینهٔ پستِ pricing = ۷۷۱۷۵', jOpx.pricing && jOpx.pricing.shipping === 77175, JSON.stringify(jOpx.pricing));

/* سقفِ رایگان بالاتر از تعرفه می‌ماند */
const qFree = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('فارس') + '&city=' + encodeURIComponent('شیراز') + '&total=2000000'), envPx, {});
const jqFree = await qFree.json();
check('بالای سقفِ رایگان → free:true و live:null', qFree.status === 200 && jqFree.free === true && jqFree.live === null, JSON.stringify(jqFree));

/* تعرفهٔ خاموش → نرخِ پنل، بدونِ liveReason (حالتِ عادی، گزارش نمی‌شود) */
__resetCaches();
const sitePxOff = Object.assign({}, site, { postex: { enabled: false },
  shippingRates: siteTariff.shippingRates });
globalThis.fetch = mockWithSite(sitePxOff);
const qOff = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('اصفهان') + '&city=' + encodeURIComponent('نجف‌آباد') + '&total=300000'), envPx, {});
const jqOff = await qOff.json();
check('تعرفهٔ خاموش → live:null، نرخِ پنل (۷۰ هزار)، بدونِ liveReason',
  qOff.status === 200 && jqOff.live === null && jqOff.panel === 70000 && !jqOff.liveReason, JSON.stringify(jqOff));

/* پنلِ مدیر: وضعیت و آزمایشِ موتورِ تعرفه */
__resetCaches();
globalThis.fetch = mockWithSite(siteTariff);
const rSt1 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/postex/status'), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('postex/status بدونِ توکنِ مدیر → 401', rSt1.status === 401, String(rSt1.status));
const rSt2 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/postex/status', {
  headers: { Authorization: 'Bearer test-token' }
}), envPx, {});
const jSt2 = await rSt2.json();
check('postex/status با توکن → token:false و پیکربندیِ تعرفه برگشت', rSt2.status === 200 && jSt2.ok && jSt2.token === false && jSt2.cfg && jSt2.cfg.originProvince === 'اصفهان', JSON.stringify(jSt2));
const rTt1 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/postex/test', {
  method: 'POST', headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, body: '{}'
}), envPx, {});
const jTt1 = await rTt1.json();
check('postex/test → موتورِ تعرفه، سه نرخِ نمونه و quoteِ تهران',
  rTt1.status === 200 && jTt1.ok && typeof jTt1.engine === 'string' && jTt1.engine.includes('۱۴۰۵') &&
  Array.isArray(jTt1.samples) && jTt1.samples.length === 3 && jTt1.samples.every(s => s.ok) &&
  jTt1.quoteTest && jTt1.quoteTest.ok === true && jTt1.quoteTest.cost === 113400, JSON.stringify(jTt1));

/* ---------- v47: ثبتِ سفارشِ محلی رویِ سرور (با fetchِ شبیه‌سازی‌شده) ---------- */
{
  const localCode = 'N-AB2X9K4';
  const rl1 = await worker.fetch(new Request('https://api.banooi.ir/api/orders/register-local', {
    method: 'POST', headers: H,
    body: JSON.stringify({
      code: localCode, created: Date.now() - 3600000,
      items: [{ id: products[0].id, qty: 1, size: 'M', color: '' }],
      buyer: { name: 'مینا رضایی', phone: '۰۹۳۵۱۲۳۴۵۶۷', province: 'اصفهان', city: 'کاشان', address: 'خیابانِ فاضل، پلاک ۵، واحد ۲' }
    })
  }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
  const jl1 = await rl1.json();
  check('register-local → 200 با همان کدِ محلی', rl1.status === 200 && jl1.code === localCode, JSON.stringify(jl1));
  check('register-local: مبلغ = جمعِ تطبیق‌شده + ارسال + آفستِ همان کد', jl1.pricing && jl1.pricing.payAmount === jl1.pricing.itemsTotal + jl1.pricing.shipping + jl1.pricing.offset, JSON.stringify(jl1.pricing));
  /* شبیه‌سازیِ «این کد قبلاً ثبت شده»: first() از __firstRow می‌خواند */
  globalThis.__firstRow = { code: localCode, pricing: JSON.stringify(jl1.pricing) };
  const rl2 = await worker.fetch(new Request('https://api.banooi.ir/api/orders/register-local', {
    method: 'POST', headers: H,
    body: JSON.stringify({
      code: localCode,
      items: [{ id: products[0].id, qty: 1, size: 'M', color: '' }],
      buyer: { name: 'مینا رضایی', phone: '۰۹۳۵۱۲۳۴۵۶۷', province: 'اصفهان', city: 'کاشان', address: 'خیابانِ فاضل، پلاک ۵، واحد ۲' }
    })
  }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
  const jl2 = await rl2.json();
  check('register-local تکراری → existed:true و سفارشِ دوباره ثبت نمی‌شود', rl2.status === 200 && jl2.existed === true, JSON.stringify(jl2));
  globalThis.__firstRow = null;
  const rbad = await worker.fetch(new Request('https://api.banooi.ir/api/orders/register-local', {
    method: 'POST', headers: H,
    body: JSON.stringify({ code: 'BAD-CODE!', items: [], buyer: {} })
  }), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
  check('register-local با کدِ نامعتبر → 400', rbad.status === 400, String(rbad.status));
}

globalThis.fetch = realFetch;
console.log(fail ? `\n${fail} شکست` : '\nهمه‌چیز سبز است');
process.exit(fail ? 1 : 0);
