/* ============================================================
   نینا شاپ — سرویس‌ورکر: نصب‌پذیریِ PWA و کارکردِ آفلاین
   استراتژی:
   - کد (HTML، JS، CSS) و داده (JSON): اول شبکه با مهلتِ کوتاه —
     بعد از هر به‌روزرسانی، نسخهٔ تازه همان بار می‌آید؛ کش فقط
     پشتیبانِ وقتی است که شبکه دیر یا قطع باشد
   - فونت و عکس: اول حافظه (نسخه‌دار و تغییرناپذیر)، سریع مثل اپ
   تغییرِ ۳۰ نوامبر ۲۰۲۶ (نسخهٔ v12):
   - مهلتِ شبکه برای باز شدنِ صفحات از ۲.۵ به ۸ ثانیه رسید؛ روی
     اینترنتِ موبایلِ ایران ۲.۵ ثانیه کم بود و صفحهٔ اشتباه باز می‌شد
   - اگر شبکه دیر جواب داد، اول همان صفحه از کش پیدا می‌شود
     (حتی بدونِ پارامترِ آدرس)؛ صفحهٔ اصلی فقط آخرین پناه است
   ============================================================ */
var CACHE = 'nina_v28'; /* v28: مسیرِ /api از سرویس‌ورکر خارج شد — درخواستِ API
   دیگر مهلتِ ۸ ثانیه‌ای و Response.error نمی‌گیرد؛ جوابِ واقعیِ سرور
   (حتی 404) مستقیم به مرورگر می‌رسد (باگِ ERR_FAILED در api/content/*) */
var CORE = [
  './',
  'index.html',
  'category.html',
  'product.html',
  'wishlist.html',
  'checkout.html',
  'payment.html',
  'account.html',
  'blog.html',
  'post.html',
  'faq.html',
  'css/style.css',
  'js/icons.js',
  'js/app.js',
  'js/cart.js',
  'js/payments.js',
  'js/api.js',
  'js/geo.js',
  'js/account.js',
  'js/product.js',
  'js/blog.js',
  'js/faq.js',
  'data/site.json',
  'data/products.json',
  'data/testimonials.json',
  'data/categories.json',
  'data/posts.json',
  'data/faq.json',
  'manifest.webmanifest',
  'favicon.svg',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/fonts/Vazirmatn-var.woff2'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(CORE.map(function (u) {
        return c.add(u).catch(function () {});  /* یکی نبود، بقیه نصب شوند */
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;   /* واتساپ و اینستاگرام دستِ خودِ مرورگر */

  /* پنلِ مدیریت هرگز از سرویس‌ورکر رد نمی‌شود:
     اگر کش یا قطعیِ شبکه جواب می‌داد، به‌جایِ پنل صفحهٔ اصلیِ سایت باز می‌شد */
  if (url.pathname.indexOf('/admin') !== -1) return;

  /* API هم هرگز از سرویس‌ورکر رد نمی‌شود: جوابِ واقعیِ سرور (حتی خطا)
     باید مستقیم به مرورگر برسد. قبلاً درخواستِ APIِ دیرجواب ۸ ثانیه
     مهلت می‌گرفت و Response.error برمی‌گشت — کروم net::ERR_FAILED نشان می‌داد */
  if (url.pathname.indexOf('/api/') === 0) return;

  var isNav = req.mode === 'navigate';
  var isData = /\.json$/.test(url.pathname);
  var isCode = isNav || isData || /\.(js|css)$/i.test(url.pathname) || /\.(html)$/i.test(url.pathname);

  if (isCode) {
    /* کد و داده: اول شبکه با مهلتِ محدود؛ در شکست، آخرین نسخهٔ ذخیره‌شده */
    e.respondWith(
      new Promise(function (resolve) {
        var settled = false;
        /* داده (JSON) با no-cache می‌رود تا کشِ HTTPِ مرورگر نسخهٔ کهنه را
           به‌جایِ شبکه پس ندهد؛ صفحات (navigate) رویِ اینترنتِ موبایلِ ایران
           ۸ ثانیه فرصت دارند، بقیهٔ کد ۲.۵ ثانیه */
        var timer = setTimeout(function () { if (!settled) { settled = true; resolve(null); } }, isData ? 6000 : (isNav ? 8000 : 2500));
        /* نکتهٔ مهم: درخواستِ ناوبریِ مرورگر redirect mode اش manual است؛ اگر
           همان request را بفرستیم، ریدایرکت‌هایِ کلودفلر (مثل product.html → product)
           جوابِ خالیِ opaqueredirect می‌دهند (status 0) و صفحهٔ اشتباه یا خطا می‌آید.
           برای صفحات از URL تازه می‌رویم تا ریدایرکت دنبال شود و جوابِ واقعی برسد. */
        fetch(isNav ? req.url : req, { cache: isData ? 'no-cache' : 'default' }).then(function (res) {
          if (!settled) { settled = true; clearTimeout(timer); resolve(res); }
        }).catch(function () {
          if (!settled) { settled = true; clearTimeout(timer); resolve(null); }
        });
      }).then(function (res) {
        if (res && res.ok) {
          /* مرورگر جوابِ «ریدایرکت‌شده» را برایِ ناوبری قبول نمی‌کند (ERR_FAILED).
             ریدایرکت‌هایِ clean-URL کلودفلر (product.html → product) همین‌طور می‌آیند؛
             پس آدرسِ نهایی را خودمان مستقیم می‌گیریم تا جوابِ بدونِ ریدایرکت باشد. */
          if (isNav && res.redirected) {
            return fetch(res.url, { cache: 'default' }).then(function (r2) {
              if (r2 && r2.ok && !r2.redirected) return r2;
              /* آخرین راه: ریدایرکتِ استاندارد؛ مرورگر خودش دنبالِ آدرسِ نهایی می‌رود */
              return Response.redirect(res.url, 302);
            }).catch(function () { return Response.redirect(res.url, 302); });
          }
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
          return res;
        }
        if (res && !isNav && !isData) return res;   /* خطایِ واقعیِ سرور را پنهان نکن */
        return caches.match(req).then(function (hit) {
          if (hit) return hit;
          if (isNav) {
            /* صفحهٔ درست را حتی بدونِ پارامترِ آدرس (مثل ?id=...) از کش پیدا کن */
            return caches.match(req, { ignoreSearch: true }).then(function (hit2) {
              if (hit2) return hit2;
              /* صفحهٔ اصلی فقط جوابِ خودش است؛ هرگز محتوایِ هوم را جایِ
                 صفحهٔ دیگر نشان نده — خطایِ شبکه صادق‌تر از صفحهٔ اشتباه است */
              if (url.pathname === '/' || url.pathname === '/index.html') return caches.match('./');
              return Response.error();
            });
          }
          return res || Response.error();
        });
      })
    );
    return;
  }

  /* فونت و عکس: اول حافظه (نسخه‌دار و تغییرناپذیر) */
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});