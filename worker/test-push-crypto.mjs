/* تستِ رمزنگاریِ وب‌پوشِ Worker (v41) با پیاده‌سازیِ مستقلِ Node:
   ۱) JWTِ VAPID با کلیدِ عمومیِ همان جفت‌کلید امضاشده درست راستی‌آزمایی می‌شود
   ۲) بستهٔ aes128gcm با ECDH+HKDF+AES-GCM در Node رمزگشایی و با متنِ اصلی مقایسه می‌شود
   ۳) shippingCost و normFa در برابرِ ورودی‌هایِ مرزی */
import { webcrypto as wc, createPublicKey, createVerify, generateKeyPairSync, createECDH, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { __push } from './src/index.js';

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); }
}
const b64u = (buf) => Buffer.from(buf).toString('base64url');

/* جفت‌کلیدِ گیرنده (مرورگرِ مدیر) */
const recv = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const recvJwk = recv.publicKey.export({ format: 'jwk' });
const recvRaw = Buffer.concat([Buffer.from([4]), Buffer.from(recvJwk.x, 'base64url'), Buffer.from(recvJwk.y, 'base64url')]);
const recvPrivJwk = recv.privateKey.export({ format: 'jwk' });
const auth = randomBytes(16);

/* ۱) JWTِ VAPID */
const jwkPriv = { kty: 'EC', crv: 'P-256', x: 'x', y: 'y', d: 'd' };
/* کلیدِ خصوصیِ واقعیِ آزمایشی: همان گیرنده را به‌عنوانِ فرستنده هم به کار می‌بریم */
const senderPrivJwk = recvPrivJwk;
const jwt = await __push.vapidJwt('https://fcm.googleapis.com', senderPrivJwk);
const [h, p, s] = jwt.split('.');
check('JWT سه بخش دارد', !!(h && p && s), jwt.slice(0, 60));
const head = JSON.parse(Buffer.from(h, 'base64url').toString());
const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
check('سرصفحهٔ JWT: ES256', head.alg === 'ES256' && head.typ === 'JWT', JSON.stringify(head));
check('بارِ JWT: aud و exp و sub', payload.aud === 'https://fcm.googleapis.com' && payload.exp > Date.now() / 1000 && String(payload.sub).startsWith('mailto:'), JSON.stringify(payload));
const pubForVerify = createPublicKey({ key: recvPrivJwk, format: 'jwk' });
const ok = createVerify('SHA256').update(h + '.' + p);
/* امضایِ خامِ r||s باید به DER تبدیل شود تا Node بتواند راستی‌آزمایی کند */
const sigRaw = Buffer.from(s, 'base64url');
const r = sigRaw.subarray(0, 32), sv = sigRaw.subarray(32);
const toDer = (n) => {
  let a = [...n]; while (a.length && a[0] === 0) a.shift();
  if (!a.length || a[0] & 0x80) a.unshift(0);
  return Buffer.from([0x02, a.length, ...a]);
};
const der = Buffer.from([0x30, toDer(r).length + toDer(sv).length, ...toDer(r), ...toDer(sv)]);
check('امضایِ ES256 با کلیدِ عمومی درست است', ok.verify(pubForVerify, der));

/* ۲) رمزنگاریِ aes128gcm و رمزگشاییِ مستقل */
const payloadBytes = new TextEncoder().encode(JSON.stringify({ title: 'تست', body: 'سلام', url: '/admin/index.html' }));
const packed = await __push.encryptAes128gcm(payloadBytes, b64u(recvRaw), b64u(auth));
const buf = Buffer.from(packed);
check('بستهٔ رمز حداقل ۱۱۳ بایت (سرصفحهٔ ۸۶ + رمز)', buf.length >= 86 + payloadBytes.length + 1 + 16, String(buf.length));
const salt = buf.subarray(0, 16);
const rs = buf.readUInt32BE(16);
const idlen = buf[20];
const senderPub = buf.subarray(21, 21 + idlen);
const ct = buf.subarray(21 + idlen);
check('سرصفحه: rs=4096 و idlen=65', rs === 4096 && idlen === 65, rs + '/' + idlen);

/* رمزگشایی در Node: ECDHِ گیرنده با کلیدِ گذرایِ فرستنده */
const ecdh = createECDH('prime256v1');
ecdh.setPrivateKey(Buffer.from(recvPrivJwk.d, 'base64url'));
const secret = ecdh.computeSecret(senderPub);
/* HKDF با WebCryptoِ Node (مستقل از کدِ Worker: ECDH و AES-GCM با crypto کلاسیکِ Node) */
const hkdf = async (saltB, ikm, info, len) => {
  const key = await wc.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await wc.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: saltB, info: info }, key, len * 8);
  return Buffer.from(bits);
};
const info = Buffer.concat([Buffer.from("WebPush: info\0"), recvRaw, senderPub]);
const ikm = await hkdf(auth, secret, info, 32);
const cek = await hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
const nonce = await hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
const d = createDecipheriv('aes-128-gcm', cek, nonce);
d.setAuthTag(ct.subarray(ct.length - 16));
const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
check('رمزگشایی موفق و متنِ اصلی سالم آمد (با جداکنندهٔ بالشتک)', plain.subarray(0, payloadBytes.length).equals(Buffer.from(payloadBytes)) && plain[payloadBytes.length] === 2, plain.toString().slice(0, 60));

/* ۳) shippingCost و normFa */
const cfg = { payments: { cardToCard: { shippingFee: 30000 } }, shippingRates: { enabled: true, default: 100000, freeAbove: 500000, byProvince: { 'تهران': 45000 }, byCity: { 'نجف‌آباد': 70000 } } };
check('استانِ تهران', __push.shippingCost(cfg, 'تهران', 'تهران', 100000) === 45000);
check('شهر بر استان مقدم', __push.shippingCost(cfg, 'اصفهان', 'نجف‌آباد', 100000) === 70000);
check('سقفِ رایگان', __push.shippingCost(cfg, 'فارس', 'شیراز', 600000) === 0);
check('پیش‌فرض', __push.shippingCost(cfg, 'یزد', 'یزد', 100000) === 100000);
check('نیم‌فاصله/نویسهٔ عربی', __push.shippingCost(cfg, 'اصفهان', 'نجف آباد', 100000) === 70000);
check('غیرفعال → مبلغِ ثابت', __push.shippingCost({ payments: { cardToCard: { shippingFee: 30000 } }, shippingRates: { enabled: false } }, 'تهران', '', 100000) === 30000);
check('بدونِ پیکربندی → مبلغِ ثابت', __push.shippingCost({ payments: { cardToCard: { shippingFee: 30000 } } }, 'تهران', '', 100000) === 30000);
check('normFa: ي/ك/أ', __push.normFa('يزد، كاشان أصفهان') === 'یزد، کاشان اصفهان', __push.normFa('يزد، كاشان أصفهان'));

console.log(fail ? `\n${fail} شکست` : '\nهمه‌چیز سبز است');
process.exit(fail ? 1 : 0);
