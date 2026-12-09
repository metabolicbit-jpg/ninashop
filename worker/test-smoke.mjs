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

/* ۱۵: هزینهٔ پست بر اساسِ استان/شهر (v41) */
check('سفارشِ تهران → پستِ نرخِ تهران در pricing', j1.pricing && j1.pricing.shipping === (site.shippingRates && site.shippingRates.byProvince['تهران']), JSON.stringify(j1.pricing));

/* نرخِ متفاوتِ استان و شهر، سقفِ رایگان، و مقدم‌بودنِ شهر بر استان */
__resetCaches();
const siteShip = Object.assign({}, site, {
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
const siteFlat = Object.assign({}, site, { shippingRates: { enabled: false, default: 999 } });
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

/* ۱۷: پستکس — نرخِ زندهٔ پست (v44) */
const sitePostex = Object.assign({}, site, {
  postex: { enabled: true, fromCity: 'تهران', collectionType: 'postex_drop_off',
            boxId: 1, weightGrams: 500, lenCm: 20, widCm: 15, heiCm: 5 },
  shippingRates: { enabled: true, default: 100000, freeAbove: 2000000,
    byProvince: { 'تهران': 45000, 'فارس': 80000 }, byCity: { 'نجف‌آباد': 70000 } }
});
const postexCalls = [];
function mockWithPostex(mode) {
  return async (url, init) => {
    const u = String(url);
    if (u.includes('postex.ir')) {
      postexCalls.push({ u: u, method: (init && init.method) || 'GET', body: (init && init.body) || null });
      if (mode === 'down') return null;                       /* شبکه به پستکس نمی‌رسد */
      if (mode === 'authfail') return new Response('unauthorized', { status: 401 });
      if (mode === 'bad400' && u.includes('/shipping/quotes')) {
        return new Response(JSON.stringify({ message: 'box_type_id نامعتبر است' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      if (u.includes('/shipping/quotes')) {
        /* v52.2 — مثلِ پستکسِ واقعی: paymentType اجباری است و فقط «prepaid» را می‌پذیرد */
        let pb = null; try { pb = JSON.parse((init && init.body) || '{}'); } catch (e) {}
        const pt = pb && pb.parcels && pb.parcels[0] && pb.parcels[0].paymentType;
        if (pt === undefined || pt === null) {
          return new Response(JSON.stringify({ errors: { 'Parcels[0].PaymentType': ['The PaymentType field is required.'] } }),
            { status: 400, headers: { 'Content-Type': 'application/json' } });
        }
        if (pt !== 'prepaid') {
          return new Response(JSON.stringify({ errors: { 'Parcels[0].PaymentType': ['The value is not valid.'] } }),
            { status: 400, headers: { 'Content-Type': 'application/json' } });
        }
      }
      if (u.includes('/locality/cities/all')) {
        return new Response(JSON.stringify({ data: [
          { code: 1, name: 'تهران', province: 'تهران' },
          { code: 2, name: 'کرج', province: 'تهران' },
          { code: 4, name: 'اصفهان', province: 'اصفهان' },
          { code: 41, name: 'نجف‌آباد', province: 'اصفهان' },
          { code: 12, name: 'شیراز', province: 'فارس' }
        ] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (u.includes('/shipping/quotes')) {
        return new Response(JSON.stringify({ data: [
          { courier_code: 'IR_POST', service_type: 'EXPRESS', price: 180000 },
          { courier_code: 'IR_POST', service_type: 'STANDARD', price: 120000 }
        ] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (u.includes('/locality/provinces')) {
        return new Response(JSON.stringify({ data: [{ code: 1, name: 'تهران' }] }), { status: 200 });
      }
      if (u.includes('/common/boxes')) {
        return new Response(JSON.stringify({ data: [
          { id: 1, name: 'جعبهٔ کوچک', length: 10, width: 10, height: 15 }
        ] }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }
    const body = u.includes('products.json') ? JSON.stringify(products) : JSON.stringify(sitePostex);
    return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
}
const envPx = { DB: db, ADMIN_TOKEN: 'test-token', POSTEX_TOKEN: 'px-secret-token' };

__resetCaches();
globalThis.fetch = mockWithPostex('ok');
const q1 = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('اصفهان') + '&city=' + encodeURIComponent('نجف‌آباد') + '&total=300000'), envPx, {});
const jq1 = await q1.json();
check('quote پستکس → ارزان‌ترین پیشنهاد، ریال به تومان (۱۲۰۰۰۰ ریال → ۱۲۰۰۰ تومان)',
  q1.status === 200 && jq1.ok && jq1.live && jq1.live.cost === 12000 && jq1.live.courier === 'IR_POST', JSON.stringify(jq1));
check('quote پستکس → نرخِ پنل هم در جواب هست (نجف‌آباد: ۷۰ هزار)', jq1.panel === 70000, JSON.stringify(jq1));
check('quote پستکس → درخواستِ quotes با POST و شهرِ مقصدِ درست فرستاده شد',
  postexCalls.some(c => c.u.includes('/shipping/quotes') && c.method === 'POST') &&
  postexCalls.some(c => c.u.includes('/locality/cities/all')), JSON.stringify(postexCalls));
/* v48 — ابعادِ رسمیِ جعبه جایِ اعدادِ پنل می‌نشیند: جعبهٔ ۱ در پستکسِ شبیه‌سازی‌شده
   ۱۰×۱۰×۱۵ است ولی ابعادِ پنل ۲۰×۱۵×۵؛ بدنهٔ ارسالی باید ابعادِ جعبه را داشته باشد */
const qBody = postexCalls.find(c => c.u.includes('/shipping/quotes') && c.body);
check('quote پستکس → بدنهٔ درخواست با ابعادِ رسمیِ جعبه (۱۰×۱۰×۱۵، نه ۲۰×۱۵×۵)',
  !!qBody && qBody.body.includes('"length":10') && qBody.body.includes('"width":10') &&
  qBody.body.includes('"height":15') && !qBody.body.includes('"length":20'), qBody && qBody.body);
/* v52.2 — فیلدِ اجباریِ PaymentType در بدنهٔ برنده هست */
check('quote پستکس → بدنهٔ درخواست paymentType دارد',
  !!qBody && qBody.body.includes('"paymentType":"prepaid"'), qBody && qBody.body);

/* سفارش: قیمتِ نهایی با نرخِ زندهٔ پستکس */
const rOpx = await worker.fetch(new Request('https://api.banooi.ir/api/orders', {
  method: 'POST', headers: H,
  body: JSON.stringify({ items: [{ id: products[0].id, qty: 1 }], buyer: { name: 'سارا', phone: '09123456789', address: 'آدرسِ کاملِ تست', province: 'اصفهان', city: 'نجف‌آباد' } })
}), envPx, {});
const jOpx = await rOpx.json();
check('سفارش با پستکسِ روشن → هزینهٔ پستِ pricing = نرخِ زنده (۱۲۰۰۰)', jOpx.pricing && jOpx.pricing.shipping === 12000, JSON.stringify(jOpx.pricing));

/* سقفِ رایگان بالاتر از پستکس می‌ماند */
const qFree = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('فارس') + '&city=' + encodeURIComponent('شیراز') + '&total=2000000'), envPx, {});
const jqFree = await qFree.json();
check('بالای سقفِ رایگان → free:true و live:null', qFree.status === 200 && jqFree.free === true && jqFree.live === null, JSON.stringify(jqFree));

/* پستکس در دسترس نیست → بی‌صدا به نرخ‌نامهٔ پنل برمی‌گردد */
__resetCaches();
globalThis.fetch = mockWithPostex('down');
const qDown = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('اصفهان') + '&city=' + encodeURIComponent('نجف‌آباد') + '&total=300000'), envPx, {});
const jqDown = await qDown.json();
check('پستکس قطع → live:null و نرخِ پنل (۷۰ هزار) در جواب', qDown.status === 200 && jqDown.live === null && jqDown.panel === 70000, JSON.stringify(jqDown));
check('پستکس قطع → liveReason می‌گوید چرا نرخ نیامد', typeof jqDown.liveReason === 'string' && jqDown.liveReason.length > 0, JSON.stringify(jqDown));
const rDown = await worker.fetch(new Request('https://api.banooi.ir/api/orders', {
  method: 'POST', headers: H,
  body: JSON.stringify({ items: [{ id: products[0].id, qty: 1 }], buyer: { name: 'سارا', phone: '09123456789', address: 'آدرسِ کاملِ تست', province: 'اصفهان', city: 'نجف‌آباد' } })
}), envPx, {});
const jDown = await rDown.json();
check('پستکس قطع → سفارش با نرخِ پنل ثبت می‌شود (۷۰ هزار)', jDown.pricing && jDown.pricing.shipping === 70000, JSON.stringify(jDown.pricing));

/* هدرِ احراز هویت پذیرفته نمی‌شود → همان fallback */
__resetCaches();
globalThis.fetch = mockWithPostex('authfail');
const qAuth = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('فارس') + '&city=' + encodeURIComponent('شیراز') + '&total=300000'), envPx, {});
const jqAuth = await qAuth.json();
check('توکنِ ردشده → live:null و fallback به نرخ‌نامه (۸۰ هزارِ فارس)', qAuth.status === 200 && jqAuth.live === null && jqAuth.panel === 80000, JSON.stringify(jqAuth));
check('توکنِ ردشده → liveReason وضعیتِ HTTP را می‌گوید', typeof jqAuth.liveReason === 'string' && jqAuth.liveReason.includes('401'), JSON.stringify(jqAuth));

/* v48 — شهرِ مبدأ در فهرستِ پستکس نیست → liveReason با نامِ شهر */
__resetCaches();
sitePostex.postex.fromCity = 'ناشناس';
globalThis.fetch = mockWithPostex('ok');
const qBadCity = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('فارس') + '&city=' + encodeURIComponent('شیراز') + '&total=300000'), envPx, {});
const jqBadCity = await qBadCity.json();
check('شهرِ مبدأِ ناشناس → live:null و liveReason با نامِ شهر', jqBadCity.live === null &&
  typeof jqBadCity.liveReason === 'string' && jqBadCity.liveReason.includes('ناشناس'), JSON.stringify(jqBadCity));
sitePostex.postex.fromCity = 'تهران';

/* v49 — نامِ نزدیک ولی نادقیق → liveReason نزدیک‌ترین نامِ واقعیِ پستکس را پیشنهاد می‌دهد */
__resetCaches();
sitePostex.postex.fromCity = 'شیر';
const qNear = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('فارس') + '&city=' + encodeURIComponent('نجف‌آباد') + '&total=300000'), envPx, {});
const jqNear = await qNear.json();
check('شهرِ مبدأِ نادقیق («شیر») → liveReason «شیراز» را پیشنهاد می‌دهد', jqNear.live === null &&
  typeof jqNear.liveReason === 'string' && jqNear.liveReason.includes('شیراز'), JSON.stringify(jqNear));
sitePostex.postex.fromCity = 'تهران';

/* v52 — پستکس شهرِ انبار را ندارد: مبدأ با «شهرِ مبدأِ جایگزین» و مقصدِ غایب
   با «مرکزِ استانِ سفارش» حل می‌شود و noteِ شفاف در جواب می‌آید */
__resetCaches();
sitePostex.postex.fromCity = 'کاشان';
sitePostex.postex.fromCityFallback = 'اصفهان';
const qKashan = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('اصفهان') + '&city=' + encodeURIComponent('کاشان') + '&total=300000'), envPx, {});
const jqKashan = await qKashan.json();
check('v52 مبدأِ «کاشان» + جایگزینِ «اصفهان» و مقصدِ «کاشان» → نرخِ زنده با note',
  qKashan.status === 200 && jqKashan.live && jqKashan.live.cost === 12000 &&
  typeof jqKashan.note === 'string' && jqKashan.note.includes('کاشان') && jqKashan.note.includes('اصفهان'), JSON.stringify(jqKashan));
/* بدنهٔ ارسالی باید کدِ مرکزِ استان (اصفهان = ۴) را برایِ هر دو سر بفرستد */
const kBody = postexCalls.filter(c => c.u.includes('/shipping/quotes') && c.body).pop();
check('v52 بدنهٔ درخواست → from_city_code و to_city_code هر دو ۴ (اصفهان)',
  !!kBody && kBody.body.includes('"from_city_code":4') && kBody.body.includes('"to_city_code":4'), kBody && kBody.body);

/* بدونِ شهرِ جایگزین → همان خطایِ گویایِ قبل (رفتارِ قدیمی حفظ شده) */
__resetCaches();
sitePostex.postex.fromCityFallback = '';
const qNoFb = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('اصفهان') + '&city=' + encodeURIComponent('کاشان') + '&total=300000'), envPx, {});
const jqNoFb = await qNoFb.json();
check('v52 بدونِ شهرِ جایگزین → live:null و liveReason با نامِ «کاشان»',
  qNoFb.status === 200 && jqNoFb.live === null &&
  typeof jqNoFb.liveReason === 'string' && jqNoFb.liveReason.includes('کاشان'), JSON.stringify(jqNoFb));

/* مقصدِ غایب با استانِ بی‌همتا → خطایِ گویا، نه نرخِ اشتباه (مبدأ سالم: تهران) */
__resetCaches();
sitePostex.postex.fromCity = 'تهران';
const qNoProv = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('یزد') + '&city=' + encodeURIComponent('میبد') + '&total=300000'), envPx, {});
const jqNoProv = await qNoProv.json();
check('v52 مقصدِ «میبد» با استانِ «یزد» (در فهرست نیست) → live:null و liveReason گویا',
  qNoProv.status === 200 && jqNoProv.live === null &&
  typeof jqNoProv.liveReason === 'string' && jqNoProv.liveReason.includes('میبد'), JSON.stringify(jqNoProv));

sitePostex.postex.fromCityFallback = '';

/* v52.1 — پستکس با ۴۰۰ رد کرد: متنِ بدنهٔ جوابش باید در liveReason بیاید */
__resetCaches();
globalThis.fetch = mockWithPostex('bad400');
const q400 = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('تهران') + '&city=' + encodeURIComponent('تهران') + '&total=190000'), envPx, {});
const jq400 = await q400.json();
check('v52.1 خطایِ ۴۰۰ پستکس → liveReason متنِ بدنهٔ پستکس را هم دارد',
  q400.status === 200 && jq400.live === null &&
  typeof jq400.liveReason === 'string' && jq400.liveReason.includes('HTTP 400') && jq400.liveReason.includes('box_type_id'), JSON.stringify(jq400));
globalThis.fetch = mockWithPostex('ok');

/* پنلِ مدیر: وضعیت و آزمایشِ اتصال */
__resetCaches();
globalThis.fetch = mockWithPostex('ok');
const rSt1 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/postex/status'), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
check('postex/status بدونِ توکنِ مدیر → 401', rSt1.status === 401, String(rSt1.status));
const rSt2 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/postex/status', {
  headers: { Authorization: 'Bearer test-token' }
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const jSt2 = await rSt2.json();
check('postex/status با توکن → token:false وقتی Secret نیست', rSt2.status === 200 && jSt2.ok && jSt2.token === false, JSON.stringify(jSt2));
const rTt1 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/postex/test', {
  method: 'POST', headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, body: '{}'
}), { DB: db, ADMIN_TOKEN: 'test-token' }, {});
const jTt1 = await rTt1.json();
check('postex/test بدونِ Secret → پیامِ روشن، نه خطایِ خام', rTt1.status === 200 && jTt1.ok === false && jTt1.error && jTt1.error.includes('POSTEX_TOKEN'), JSON.stringify(jTt1));
const rTt2 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/postex/test', {
  method: 'POST', headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, body: '{}'
}), envPx, {});
const jTt2 = await rTt2.json();
check('postex/test با Secret و پستکسِ سالم → استان‌ها و جعبه‌ها برگشت', rTt2.status === 200 && jTt2.ok && jTt2.provinces === 1 && jTt2.boxes.length === 1 && jTt2.boxes[0].id === 1, JSON.stringify(jTt2));
/* v48 — دکمهٔ آزمایش حالا یک نرخِ واقعی هم می‌گیرد (تهران → کرج) */
check('postex/test → نرخِ آزمایشیِ واقعی هم در جواب است (کرج: ۱۲ هزار)', jTt2.quoteTest && jTt2.quoteTest.ok === true && jTt2.quoteTest.cost === 12000, JSON.stringify(jTt2));

/* v44.1: آزمایشِ اتصال وقتی پستکس بی‌پاسخ است → جوابِ صادقانه و سریع،
   نه معلق‌ماندنِ دکمه و نه ok:true با صفرِ گمراه‌کننده */
__resetCaches();
globalThis.fetch = mockWithPostex('down');
const rTt3 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/postex/test', {
  method: 'POST', headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, body: '{}'
}), envPx, {});
const jTt3 = await rTt3.json();
check('postex/test با پستکسِ قطع → ok:false با پیامِ «بی‌پاسخ»', rTt3.status === 200 && jTt3.ok === false && jTt3.error && jTt3.error.includes('بی‌پاسخ'), JSON.stringify(jTt3));
/* و بعد از آن، آزمایشِ دوباره (مدارشکن ریست می‌شود) با پستکسِ سالم سبز می‌شود */
globalThis.fetch = mockWithPostex('ok');
const rTt4 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/postex/test', {
  method: 'POST', headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, body: '{}'
}), envPx, {});
const jTt4 = await rTt4.json();
check('postex/test بعد از قطعی → مدارشکن ریست و اتصالِ سالم سبز', rTt4.status === 200 && jTt4.ok && jTt4.provinces === 1, JSON.stringify(jTt4));

/* v50 — جست‌وجویِ شهر در فهرستِ پستکس: با بخشی از نام، نام‌هایِ واقعی می‌آیند */
const rPxC1 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/postex/cities?q=' + encodeURIComponent('شیر'), {
  method: 'GET', headers: { Authorization: 'Bearer test-token' }
}), envPx, {});
const jPxC1 = await rPxC1.json();
check('postex/cities با «شیر» → «شیراز» در نتایج است', rPxC1.status === 200 && jPxC1.ok && jPxC1.total === 5 && Array.isArray(jPxC1.matches) && jPxC1.matches.includes('شیراز'), JSON.stringify(jPxC1));
const rPxC2 = await worker.fetch(new Request('https://api.banooi.ir/api/admin/postex/cities', {
  method: 'GET', headers: { Authorization: 'Bearer test-token' }
}), envPx, {});
const jPxC2 = await rPxC2.json();
check('postex/cities بدونِ q → فقط شمارِ کل شهرها، بدونِ نتایج', rPxC2.status === 200 && jPxC2.ok && jPxC2.total === 5 && jPxC2.matches.length === 0, JSON.stringify(jPxC2));

/* پستکسِ خاموش → هیچ درخواستی به پستکس نمی‌رود */
__resetCaches();
const sitePxOff = Object.assign({}, site, { postex: { enabled: false } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes('postex.ir')) { postexCalls.push({ u: u }); return new Response('{}', { status: 200 }); }
  const body = u.includes('products.json') ? JSON.stringify(products) : JSON.stringify(sitePxOff);
  return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
};
postexCalls.length = 0;
const qOff = await worker.fetch(new Request('https://api.banooi.ir/api/shipping/quote?province=' + encodeURIComponent('فارس') + '&city=' + encodeURIComponent('شیراز') + '&total=300000'), envPx, {});
const jqOff = await qOff.json();
check('پستکسِ خاموش → live:null، هیچ درخواستی به پستکس نمی‌رود', qOff.status === 200 && jqOff.live === null && postexCalls.length === 0, JSON.stringify(jqOff) + ' calls:' + postexCalls.length);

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
