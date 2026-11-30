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
function mkStmt(sql, args) {
  return {
    run: async () => { calls.push({ sql: sql.split(' ').slice(0, 3).join(' '), args: args || [] }); return { success: true }; },
    all: async () => ({ results: [] }),
    first: async () => globalThis.__firstRow || null,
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

globalThis.fetch = realFetch;
console.log(fail ? `\n${fail} شکست` : '\nهمه‌چیز سبز است');
process.exit(fail ? 1 : 0);
