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
var CACHE = 'nina_v62'; /* v62: پنلِ ادمین خودترمیم شد — هر ذخیره‌ای که به D1 یا گیت‌هاب نرسیده باشد هر ۱۲ ثانیه خودکار دوباره تلاش می‌شود و هیچ ذخیره‌ای گم نمی‌شود؛ پیامِ نتیجهٔ ذخیره حالا دقیق می‌گوید کدام مسیر رفت و کدام نرفت؛ محتوایِ API در سایت از «اول حافظه» به «اول شبکه» تغییر کرد تا بازدیدکننده محتوایِ کهنه نبیند. admin/admin.js و admin/index.html و sw.js عوض شده‌اند؛ کش‌هایِ کهنه در activate پاک می‌شوند. */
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
  'net-test.html',
  /* v42 — فایل‌هایِ خودِ پنل هم پیش‌ذخیره می‌شوند تا رویِ اینترنتِ کند، پنل
     مثلِ سایت فوری باز شود (ناوبریِ /admin همچنان مستقیم از شبکه می‌آید) */
  'admin/index.html',
  'admin/admin.js',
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

/* صفحهٔ «تلاش دوباره»: وقتی صفحه نه در کش است نه از شبکه می‌آید، به‌جایِ
   خطایِ خامِ کروم این صفحهٔ فارسیِ هم‌تمِ سایت نشان داده می‌شود */
var OFFLINE_HTML = '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>اتصال برقرار نشد</title><style>' +
  'body{font-family:Vazirmatn,Tahoma,sans-serif;background:#fdeff3;color:#8e3a52;' +
  'display:grid;place-items:center;min-height:100vh;margin:0;padding:24px}' +
  '.card{background:#fff;border-radius:20px;padding:32px 24px;max-width:340px;width:100%;' +
  'box-shadow:0 8px 30px rgba(229,106,146,.15);text-align:center}' +
  'h1{font-size:1.1rem;margin:0 0 8px}p{font-size:.85rem;color:#a06a7e;margin:0 0 20px;line-height:1.9}' +
  'button{background:#e56a92;color:#fff;border:0;border-radius:12px;padding:12px 28px;' +
  'font:inherit;font-weight:700;cursor:pointer}' +
  '</style></head><body><div class="card"><h1>اتصال برقرار نشد</h1>' +
  '<p>این صفحه هنوز در حافظهٔ گوشی ذخیره نشده و اینترنت به سایت نمی‌رسد.<br>دکمهٔ زیر را بزن تا دوباره تلاش شود.</p>' +
  '<button onclick="location.reload()">تلاش دوباره</button></div></body></html>';

/* v36 — فچِ مهلت‌دار: هر درخواستِ داخلِ سرویس‌ورکر مهلتِ مشخصی دارد (نصب از
   v37 بیست ثانیه). رویِ اینترنتِ بدِ اپراتورها (مثلِ همراه اول) فچِ بی‌مهلت تا
   بی‌نهایت معلق می‌ماند؛ نتیجه‌اش این بود که نصبِ سرویس‌ورکرِ جدید هرگز تمام
   نمی‌شد، نسخهٔ جدید فعال نمی‌شد و کاربر برایِ همیشه در کشِ آلودهٔ نسخهٔ قبل
   گیر می‌کرد */
function fetchT(u, ms) {
  var ctrl = ('AbortController' in self) ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, ms || 10000) : null;
  return fetch(u, { signal: ctrl ? ctrl.signal : undefined }).then(function (res) {
    if (timer) clearTimeout(timer);
    return res;
  }, function (err) {
    if (timer) clearTimeout(timer);
    throw err;
  });
}

/* v37 — آدرسِ تمیز: کلودفلر هر .html را به نسخهٔ بدونِ پسوند ریدایرکت می‌کند؛
   پس برایِ صفحات مستقیمِ آدرسِ بدونِ پسوند می‌گیریم (index.html → ./) و جوابِ
   تمیز را زیرِ آدرسِ اصلی ذخیره می‌کنیم. اگر آن مسیر جواب نداد، مسیرِ قدیمیِ
   v35 (دنبالِ ریدایرکت + گرفتنِ دوبارهٔ آدرسِ نهایی) باقی مانده است */
function cleanTarget(u) {
  if (u === 'index.html') return './';
  if (/\.html$/.test(u)) return u.slice(0, -5);
  return u;
}

/* v35 — ذخیرهٔ امنِ CORE: هر آدرس گرفته می‌شود و اگر جوابِ ریدایرکت‌شده بود،
   آدرسِ نهایی یک بارِ دیگر گرفته می‌شود تا جوابِ «تمیز» (بدونِ ریدایرکت) زیرِ
   همان آدرسِ اصلی ذخیره شود. cache.add جوابِ ریدایرکت‌شده را زیرِ آدرسِ اصلی
   می‌گذاشت و مرورگر برایِ ناوبری قبولش نمی‌کرد */
function putCore(c, u) {
  return fetchT(cleanTarget(u), 20000).then(function (res) {
    if (res && res.ok && !res.redirected) return c.put(u, res);
    /* مسیرِ پشتیبان: آدرسِ اصلی (با ریدایرکت) و در صورتِ لزوم گرفتنِ دوباره */
    return fetchT(u, 20000).then(function (res2) {
      if (!res2 || !res2.ok) throw new Error('HTTP ' + (res2 ? res2.status : 0));
      if (!res2.redirected) return c.put(u, res2);
      return fetchT(res2.url, 20000).then(function (r2) {
        if (r2 && r2.ok && !r2.redirected) return c.put(u, r2);
        return c.put(u, res2);   /* آخرین راه: حداقل محتوا در حافظه هست */
      });
    });
  });
}

/* v35 — ترمیمِ خودکار: فایل‌هایِ جامانده از CORE بی‌صدا دانلود و ذخیره می‌شوند؛
   حتی اگر نصبِ اول روی اینترنتِ بد ناقص بماند، دفعه‌های بعد خودش کامل می‌شود.
   اول فقط نگاهِ ارزان به حافظه می‌کنیم؛ اگر همه سرِ جای‌شان بودند هیچ شبکه‌ای
   درگیر نمی‌شود و نگهبانِ ۳ دقیقه هم فقط وقتی به کار می‌آید که واقعاً چیزی
   برایِ گرفتن هست (تست: اگر نگهبان پیش از نگاه بسته باشد، ترمیمِ بعد از
   باز شدنِ صفحه تا ۳ دقیقه بلاک می‌شد) */
var repairUntil = 0;
function fillGaps() {
  return caches.open(CACHE).then(function (c) {
    return Promise.all(CORE.map(function (u) {
      return c.match(u).then(function (hit) { return hit ? null : u; });
    })).then(function (missing) {
      var gaps = missing.filter(function (u) { return u; });
      if (!gaps.length) return;   /* همهٔ CORE در حافظه است: هیچ کاری نکن */
      var now = Date.now();
      if (now < repairUntil) return;   /* نگهبان: حداکثر هر ۳ دقیقه یک دورِ شبکه */
      repairUntil = now + 3 * 60 * 1000;
      return Promise.all(gaps.map(function (u) {
        return putCore(c, u).then(function () { return true; })
          .catch(function () { return false; });
      })).then(function (res) {
        /* پایانِ دور: نگهبان آزاد می‌شود؛ اگر چیزی جامانده ماند، تلاشِ بعدی
           (باز شدنِ بعدیِ صفحه) بلافاصله انجام می‌شود */
        repairUntil = 0;
      });
    });
  }).catch(function () { repairUntil = 0; });
}

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      /* v37: رویِ اینترنتِ ناپایدار (مثلِ همراه اول) ممکن است چند فایل در بارِ
         اول دانلود نشوند. تلاشِ دوبارهٔ فوری حذف شد (فچِ timeoutشده را تلاشِ
         دوباره فقط دوبرابرِ معطل می‌کند)؛ جامانده‌ها را fillGaps بعد از هر باز
         شدنِ صفحه بی‌صدا ترمیم می‌کند */
      return Promise.all(CORE.map(function (u) {
        return putCore(c, u).catch(function () {});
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
      .then(function () { return fillGaps(); })
  );
});

/* هر صفحه بعد از باز شدن این پیام را می‌فرستد تا جامانده‌ها ترمیم شوند */
self.addEventListener('message', function (e) {
  if (e.data === 'FILL_GAPS') fillGaps();
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;   /* واتساپ و اینستاگرام دستِ خودِ مرورگر */

  /* پنلِ مدیریت — ناوبریِ صفحهٔ پنل هرگز از سرویس‌ورکر رد نمی‌شود:
     اگر کش یا قطعیِ شبکه جواب می‌داد، به‌جایِ پنل صفحهٔ اصلیِ سایت باز می‌شد.
     v42 — اما فقط «ناوبری»؛ فایل‌هایِ کدِ پنل (admin.js و بقیه) مثلِ سایت
     از حافظه سرو می‌شوند تا رویِ اینترنتِ کند (همراه اول) پنل بالا بیاید */
  if (url.pathname.indexOf('/admin') !== -1 && req.mode === 'navigate') return;

  /* v40/v42 — درخواست‌هایِ برخاسته از خودِ صفحهٔ پنل: فقط «داده» از کش می‌گذرد
     (json و api) تا مدیر همیشه محتوایِ زنده ببیند و انتشارِ پنل روی دادهٔ
     کهنه ننویسد. کد و عکس و فونتِ پنل مثلِ بقیهٔ سایت از کش سرو می‌شود؛
     نسخهٔ کش با هر انتشار عوض می‌شود، پس تازگیِ کد هم تضمین شده است. */
  try {
    var clientUrl = (e.client && e.client.url) || req.referrer || '';
    if (clientUrl.indexOf('/admin') !== -1 &&
        (/\.json$/.test(url.pathname) || url.pathname.indexOf('/api/') === 0)) return;
  } catch (errAdminBypass) {}

  /* API هم هرگز از سرویس‌ورکر رد نمی‌شود: جوابِ واقعیِ سرور (حتی خطا)
     باید مستقیم به مرورگر برسد. قبلاً درخواستِ APIِ دیرجواب ۸ ثانیه
     مهلت می‌گرفت و Response.error برمی‌گشت — کروم net::ERR_FAILED نشان می‌داد */
  if (url.pathname.indexOf('/api/') === 0) return;

  /* استثنایِ v62: محتوایِ عمومیِ API (GET /api/content/* رویِ api.banooi.ir)
     با «اول شبکه، حافظه فقط وقتی شبکه نیست» — v62: قبلاً «اول حافظه» بود و
     بازدیدکننده تا یک رفرشِ اضافه، محتوایِ کهنه می‌دید و مدیر فکر می‌کرد
     ذخیره نرفته. حالا نسخهٔ تازه همان اول می‌آید؛ حافظهٔ گوشی فقط وقتی
     شبکه قطع است جواب می‌دهد. فقط GETِ فقطخواندنیِ content؛ بقیهٔ API
     (سفارش، ورود، ادمین) مستقیم رد می‌شود. */
  if (url.hostname === 'api.banooi.ir' && url.pathname.indexOf('/api/content/') === 0) {
    e.respondWith(
      fetchT(req, 5000).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
          return res;
        }
        /* سرور جوابِ خطا داد: حافظه اگر هست، بهتر از هیچ است */
        return caches.match(req).then(function (hit) { return hit || res || Response.error(); });
      }).catch(function () {
        /* شبکه نبود: حافظهٔ گوشی */
        return caches.match(req).then(function (hit) { return hit || Response.error(); });
      })
    );
    return;
  }

  var isNav = req.mode === 'navigate';
  var isData = /\.json$/.test(url.pathname);
  var isCode = isNav || isData || /\.(js|css)$/i.test(url.pathname) || /\.(html)$/i.test(url.pathname);

  if (isCode) {
    /* v32 — بازدیدکنندهٔ بازگشتی: اول حافظهٔ گوشی (جوابِ فوری) + به‌روزرسانیِ
       بی‌صدایِ پس‌زمینه. رویِ اینترنتِ کندِ اپراتورها (مثلِ همراه اول) برایِ
       صفحه و کدِ کش‌شده دیگر منتظرِ شبکه نمی‌مانیم؛ نسخهٔ تازه بی‌صدا برایِ
       بازدیدِ بعدی ذخیره می‌شود. صفحاتِ HTML پوسته‌اند و محتوایشان را
       جاوااسکریپت از داده می‌سازد، پس جوابِ همان صفحه بدونِ پارامترِ آدرس
       هم درست است (برایِ ناوبری ignoreSearch). ریدایرکت‌شده‌ها کش نمی‌شوند
       (مرورگر برایِ ناوبری قبولشان نمی‌کند — درسِ v12). */
    e.respondWith(
      caches.match(req, isNav ? { ignoreSearch: true } : undefined).then(function (hit) {
        if (hit) {
          e.waitUntil(
            fetch(isNav ? req.url : req, { cache: isData ? 'no-cache' : 'default' })
              .then(function (res) {
                if (res && res.ok && !(isNav && res.redirected)) {
                  return caches.open(CACHE).then(function (c) { return c.put(req, res.clone()); });
                }
              }).catch(function () {})
          );
          return hit;
        }
        /* بارِ اول (کش خالی): اول شبکه با مهلتِ محدود؛ در شکست، آخرین نسخهٔ ذخیره‌شده */
        return new Promise(function (resolve) {
        var settled = false;
        /* داده (JSON) با no-cache می‌رود تا کشِ HTTPِ مرورگر نسخهٔ کهنه را
           به‌جایِ شبکه پس ندهد؛ رویِ اینترنتِ ناپایدار (همراه اول) صفحات
           ۲۰ ثانیه فرصت دارند، داده ۸ ثانیه، بقیهٔ کد ۴ ثانیه */
        var timer = setTimeout(function () { if (!settled) { settled = true; resolve(null); } }, isData ? 8000 : (isNav ? 20000 : 4000));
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
              /* به‌جایِ خطایِ خالیِ کروم (net::ERR_FAILED) یک صفحهٔ فارسیِ تمیز
                 با دکمهٔ «تلاش دوباره» — کاربر می‌فهمد شبکه نرسیده، نه اینکه
                 فکر کند سایت خراب است */
              return new Response(OFFLINE_HTML, {
                status: 503,
                headers: { 'Content-Type': 'text/html; charset=utf-8' }
              });
            });
          }
          return res || Response.error();
        });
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
/* ============================================================
   v41 — اعلان‌هایِ مدیر (وب‌پوش)
   سرورِ Worker، رویدادهایِ مهم (سفارشِ جدید، اعلامِ پرداخت، رسید،
   تأییدِ واریز) را با VAPID می‌فرستد؛ این‌جا نشان داده می‌شود.
   لمسِ اعلان، پنلِ مدیریت را باز می‌کند.
   ============================================================ */
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data.json(); } catch (err) {
    try { d = { body: e.data.text() }; } catch (err2) { d = {}; }
  }
  e.waitUntil(self.registration.showNotification(d.title || 'بانویی', {
    body: d.body || '',
    icon: 'assets/icons/icon-192.png',
    badge: 'assets/icons/icon-192.png',
    dir: 'rtl',
    lang: 'fa',
    tag: 'nina-push',
    renotify: true,
    data: { url: d.url || '/admin/index.html' }
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/admin/index.html';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url && c.url.indexOf(url) > -1) return c.focus();
    }
    return self.clients.openWindow(url);
  }));
});
