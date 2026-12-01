/* تستِ دودِ Worker: POST /api/orders و GET /api/admin/orders با env ساختگی */
import { readFileSync } from 'node:fs';
import worker from './src/index.js';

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
      if (sql.includes('FROM content ORDER')) {
        return { results: Object.keys(contentStore).map(k => ({ key: k, updated_at: contentStore[k].updated_at })) };
      }
      if (sql.includes("FROM orders WHERE status IN")) return { results: globalThis.__openOrders || [] };
      return { results: [] };
    },
    first: async () => {
      if (sql.includes('FROM content WHERE')) {
        const r = contentStore[args[0]];
        return r ? { json: r.json, updated_at: r.updated_at } : null;
      }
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

globalThis.fetch = realFetch;
console.log(fail ? `\n${fail} شکست` : '\nهمه‌چیز سبز است');
process.exit(fail ? 1 : 0);
