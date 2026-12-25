/* ============================================================
   بانویی — admin/admin.js  (پنلِ مدیریت)
   ویرایش در مرورگر + انتشار با GitHub Contents API
   توکن فقط در localStorageِ همین گوشی می‌ماند.
   ============================================================ */
(function () {
  'use strict';
  /* v51 — نشانِ نسخهٔ پنل: admin/index.html (که همیشه تازه می‌آید) بعد از
     لود این نشان را چک می‌کند؛ اگر admin.js کهنه از کشِ سرویس‌ورکر آمده
     باشد، بنرِ «رفرش کن» بالای پنل می‌آید — دیگر هیچ دکمه‌ای بی‌صدا
     کارنکردنی نمی‌ماند */
  window.__panelVersion = 'v73';
  var R = window.Nina;
  var Pay = window.Nina && window.Nina.Pay;

  var K_TOKEN = 'nina_v1_gh_token', K_USER = 'nina_v1_gh_user', K_REPO = 'nina_v1_gh_repo';
  var K_DATA = 'nina_v1_admin_data';   /* دادهٔ ویرایش‌شدهٔ محلی */
  var K_DIRTY = 'nina_v1_admin_dirty'; /* فهرستِ فایل‌هایِ تغییر‌کردهٔ منتشرنشده */
  var K_PII = 'nina_v1_orders_pii';    /* اطلاعاتِ خریدارِ هر سفارش — فقط در همین مرورگر، هرگز منتشر نمی‌شود */
  var K_ADMIN_TOKEN = 'nina_v1_admin_token'; /* توکنِ APIِ مدیر (ADMIN_TOKEN) — فقط در همین مرورگر */

  /* دادهٔ محلی: {site:…, products:[…], testimonials:[…], posts:[…], faq:[…], orders:[…]} */
  var data = { site: null, products: [], testimonials: [], posts: [], faq: [], categories: [], orders: [] };
  var dirty = {};   /* مسیر → true */
  /* v40 — تغییرِ تایپ‌نشدهٔ ذخیره‌شده در تبِ سایت: تا وقتی مدیر در تبِ سایت
     چیزی نوشته و ذخیره نکرده، همگام‌سازیِ زنده نباید فرم را زیرِ دستش
     عوض کند (مثلِ بقیهٔ کلیدها که editorOpen برایشان نگه می‌دارد).
     v45 — اما با مهلت: قبلاً این نشان برای همیشه می‌ماند (حتی یک changeِ
     بی‌صدا مثلِ پرکردنِ خودکارِ مرورگر آن را روشن می‌کرد) و همگام‌سازیِ
     تبِ سایت تا ابد بلاک می‌شد — شعارِ قدیمی می‌ماند و با انتشارِ بعدی
     رویِ تغییرِ همکار بازنویسی می‌شد. حالا پس از یک ساعتِ بی‌ذخیره،
     محتوایِ زنده دوباره حق دارد فرم را به‌روز کند. */
  var siteDirty = false;
  var siteDirtyAt = 0;
  var SITE_DIRTY_TTL = 60 * 60 * 1000;
  /* v45 — نشانِ «فقط در D1 منتشر شد» (گیت‌هاب قطع بود): برایِ چنین کلیدی
     ویرایشِ منتشرنشده‌ای در کار نیست — دادهٔ همین دستگاه همان است که به
     D1 رفته. پس همگام‌سازیِ زنده باید برایش ادامه داشته باشد تا تغییرِ
     تازهٔ همکار دیده شود؛ نشانِ dirty فقط برایِ یادآوریِ بک‌آپِ گیت‌هاب است. */
  var K_D1ONLY = 'nina_v1_admin_d1only';
  var d1only = {};
  var pendingUploads = [];  /* [{path, base64}] عکس‌هایِ در انتظارِ انتشار */
  /* v59 — صفِ آپلود تا امروز فقط در حافظه بود: اگر بینِ ذخیرهٔ محصول و
     انتشار، پنل رفرش می‌شد، عکس‌ها از صف می‌افتادند؛ انتشار «کامل» گزارش
     می‌شد ولی فایل‌ها هرگز به گیت‌هاب نمی‌رفتند و عکسِ محصول همه‌جا می‌شکست
     (اتفاقِ ۲۳ دسامبر با کرمِ وازلین و عطرِ قلمی اسد). حالا صف در
     localStorage می‌ماند و از رفرش جان سالم به‌در می‌برد. */
  try { pendingUploads = JSON.parse(localStorage.getItem('nina_v1_admin_uploads') || '[]') || []; }
  catch (e) { pendingUploads = []; }
  function saveUploads() {
    try { localStorage.setItem('nina_v1_admin_uploads', JSON.stringify(pendingUploads)); } catch (e) {}
  }
  var editing = null, editingT = null, editingP = null, editingQ = null, editingC = null;
  var pendingImage = null;  /* {base64, name} عکسِ محصولِ در حالِ ویرایش */
  var imageRemoved = false;
  /* گالریِ محصول: [{b64, path, ver}] — b64 برایِ عکسِ تازه، path برایِ منتشرشده.
     ترتیبِ فهرست = ترتیبِ نمایش؛ اولی، عکسِ اصلیِ صفحهٔ هوم است */
  var gallery = [];
  var galleryDirty = false;
  var decodedOrder = null;  /* سفارشِ خوانده‌شده از کدِ مشتری، در انتظارِ ثبت */
  var accExpenses = [];     /* هزینه‌هایِ فروشگاه (فقط در D1، نه ریپو) */
  var accPaid = [];         /* آخرین فروشِ تأییدشده‌ای که از سرور آمد (برایِ CSV) */

  var FILES = {
    site: 'data/site.json',
    products: 'data/products.json',
    testimonials: 'data/testimonials.json',
    posts: 'data/posts.json',
    faq: 'data/faq.json',
    categories: 'data/categories.json',
    orders: 'data/orders.json',
    sitemap: 'sitemap.xml'
  };

  var ORDER_STATUS = {
    created:  'در انتظارِ پرداخت',
    sent:     'پرداخت شد — در انتظارِ بررسی',
    paid:     'تأیید شد',
    shipped:  'ارسال شد',
    mismatch: 'مغایرتِ مبلغ',
    rejected: 'رد شد',
    expired:  'منقضی شد'
  };

  /* ---------- sitemap خودکار: با هر تغییرِ محصول/مقاله/دامنه بازسازی می‌شود ---------- */
  function buildSitemap() {
    var d = ((data.site && data.site.domain) || '').replace(/\/+$/, '') || 'https://example.com';
    var urls = [
      { loc: d + '/', pri: '1.0', freq: 'weekly' },
      { loc: d + '/blog.html', pri: '0.8', freq: 'weekly' },
      { loc: d + '/faq.html', pri: '0.8', freq: 'monthly' }
    ];
    (data.products || []).forEach(function (p) {
      if (p.status === 'hidden') return;
      urls.push({ loc: d + '/product.html?id=' + encodeURIComponent(p.id), pri: p.featured ? '0.9' : '0.8', freq: 'weekly' });
    });
    /* صفحهٔ هر دسته (سئوی ساختاری) */
    var cats = [];
    (data.products || []).forEach(function (p) {
      if (p.status !== 'hidden' && p.category && cats.indexOf(p.category) === -1) cats.push(p.category);
    });
    cats.forEach(function (c) {
      urls.push({ loc: d + '/category.html?id=' + encodeURIComponent(c), pri: '0.8', freq: 'weekly' });
    });
    (data.posts || []).forEach(function (p) {
      urls.push({ loc: d + '/post.html?id=' + encodeURIComponent(p.id), pri: '0.7', freq: 'monthly' });
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls.map(function (u) {
        return '  <url>\n    <loc>' + u.loc + '</loc>\n    <changefreq>' + u.freq + '</changefreq>\n    <priority>' + u.pri + '</priority>\n  </url>';
      }).join('\n') + '\n</urlset>\n';
  }

  /* ---------- ذخیره/خواندنِ محلی ---------- */
  function saveLocal() {
    try { localStorage.setItem(K_DATA, JSON.stringify(data)); } catch (e) {}
  }
  function loadLocal() {
    try {
      var raw = localStorage.getItem(K_DATA);
      if (raw) {
        var d = JSON.parse(raw);
        if (d && d.site) {
          data = d;
          /* کلیدهایِ تازه‌تر را پیش‌فرض بگذار */
          if (!Array.isArray(data.posts)) data.posts = [];
          if (!Array.isArray(data.faq)) data.faq = [];
          if (!Array.isArray(data.categories)) data.categories = [];
          if (!Array.isArray(data.orders)) data.orders = [];
          loadDirty();   /* یادآوریِ اینکه چه چیزهایی هنوز منتشر نشده */
          loadD1only();  /* v45 — کدام‌یک از آن‌ها در D1 رفته و فقط بک‌آپِ گیت‌هاب مانده */
          return true;
        }
      }
    } catch (e) {}
    clearDirty();   /* دادهٔ محلیِ معتبری نیست؛ هر چه در سایت است، منتشر شده */
    return false;
  }
  function markDirty(key) {
    /* v40 — مهرِ زمان: هر «منتشرنشده» با تاریخِ ساخته‌شدنش ذخیره می‌شود تا
       کهنه‌هایِ چندروزه برای همیشه همگام‌سازی را بلاک نکنند و بعداً انتشارِ
       همین دستگاه، تغییرِ تازهٔ همکار را با دادهٔ قدیمی بازنویسی نکند */
    if (!dirty[FILES[key]]) dirty[FILES[key]] = Date.now();
    /* v45 — ویرایشِ تازه یعنی دادهٔ محلی از D1 جلوتر است؛ دیگر «فقط-D1» نیست */
    if (d1only[FILES[key]]) { delete d1only[FILES[key]]; saveD1only(); }
    saveDirty();
    renderDirty();
  }
  /* وضعیتِ «تغییرِ منتشرنشده» هم باید ذخیره شود؛ وگرنه با یک رفرشِ ساده،
     پنل دادهٔ ویرایش‌شده را دارد ولی یادش می‌رود که هنوز منتشر نشده —
     و «انتشار» می‌گوید «تغییری نیست» در حالی که محصول به سایت نرفته است. */
  function saveDirty() {
    try { localStorage.setItem(K_DIRTY, JSON.stringify(dirty)); } catch (e) {}
  }
  /* v45 — نشانِ «فقط در D1 منتشر شد» هم باید بماند تا با رفرش گم نشود */
  function saveD1only() {
    try { localStorage.setItem(K_D1ONLY, JSON.stringify(d1only)); } catch (e) {}
  }
  function loadD1only() {
    try { d1only = JSON.parse(localStorage.getItem(K_D1ONLY) || '{}') || {}; } catch (e) { d1only = {}; }
    var valid = Object.keys(FILES).map(function (k) { return FILES[k]; });
    Object.keys(d1only).forEach(function (p) {
      if (valid.indexOf(p) === -1 || !dirty[p]) delete d1only[p];
    });
    saveD1only();
  }
  /* v40 — انقضایِ «منتشرنشده»هایِ کهنه: ویرایشِ منتشرنشدهٔ بیش از یک شبانه‌روز
     یعنی تقریباً همیشه کارِ رهاشدهٔ قدیمی است؛ اگر بماند، همگام‌سازیِ زندهٔ
     همان کلید برای همیشه بلاک می‌شود (پنلِ همکار «برمی‌گشت به قبل») و انتشارِ
     بعدیِ همین دستگاه، نسخهٔ زندهٔ D1 را با دادهٔ کهنه بازنویسی می‌کرد.
     منقضی‌شده‌ها پاک می‌شوند و محتوایِ زنده جای آن‌ها را می‌گیرد. */
  var DIRTY_TTL = 24 * 60 * 60 * 1000;
  function loadDirty() {
    try {
      var valid = Object.keys(FILES).map(function (k) { return FILES[k]; });
      var raw = JSON.parse(localStorage.getItem(K_DIRTY) || '{}') || {};
      var now = Date.now(), expired = [];
      if (Array.isArray(raw)) {
        /* فرمتِ قدیمی (فهرستِ بدونِ تاریخ): از الان شمارش می‌شوند */
        raw.forEach(function (p) { if (valid.indexOf(p) > -1) dirty[p] = now; });
      } else {
        Object.keys(raw).forEach(function (p) {
          if (valid.indexOf(p) === -1) return;
          if (typeof raw[p] === 'number' && now - raw[p] > DIRTY_TTL) { expired.push(p); return; }
          dirty[p] = raw[p];
        });
      }
      if (expired.length) {
        saveDirty();
        addLog(true, 'تغییرِ منتشرنشدهٔ کهنهٔ ' + expired.join('، ') +
          ' (بیش از یک شبانه‌روز) کنار گذاشته شد؛ محتوایِ زندهٔ سایت جای آن را گرفت.');
      }
    } catch (e) {}
  }
  function clearDirty() {
    dirty = {};
    d1only = {};
    try { localStorage.removeItem(K_DIRTY); } catch (e) {}
    try { localStorage.removeItem(K_D1ONLY); } catch (e) {}
  }

  /* ---------- همگام‌سازیِ محتوایِ پنل با «آنچه سایت واقعاً نشان می‌دهد» ----------
     ریشهٔ باگِ «سایت محتوایِ پیش‌فرض را نشان می‌دهد ولی پنل خالی است»: پنل
     داده‌اش را فقط از کشِ localStorage یا فایل‌هایِ ریپو می‌خواند و هرگز
     محتوایِ منتشرشده در D1 را نمی‌دید؛ کشِ کهنه با آرایه‌هایِ خالی می‌ماند.
     قاعده: برای هر کلید، اگر ویرایشِ منتشرنشدهٔ محلی (dirty) هست، دست نمی‌زنیم؛
     وگرنه ۱) منتشرشدهٔ D1، ۲) اگر منتشر نشده، فایلِ ریپو (همان که سایت نشان می‌دهد). */
  var CONTENT_KEYS = ['site', 'products', 'testimonials', 'posts', 'faq', 'categories'];
  function editorOpen(key) {
    if (key === 'site') return siteDirty && (Date.now() - siteDirtyAt < SITE_DIRTY_TTL);
    if (key === 'products') return !!editing;
    if (key === 'testimonials') return !!editingT;
    if (key === 'posts') return !!editingP;
    if (key === 'faq') return !!editingQ;
    if (key === 'categories') return !!editingC;
    return false;
  }
  /* هر تایپ یا انتخابی در تبِ سایت، siteDirty را روشن می‌کند؛ ذخیره‌هایِ
     تبِ سایت (هویت، کانال‌ها، پرداخت، بنرها) آن را خاموش می‌کنند */
  function markSiteDirty(e) {
    var el = e.target;
    if (el && el.closest && el.closest('#pane-site')) { siteDirty = true; siteDirtyAt = Date.now(); }
  }
  document.addEventListener('input', markSiteDirty);
  document.addEventListener('change', markSiteDirty);
  function adoptContent(key, val, src) {
    if (val == null) return;
    if (JSON.stringify(data[key]) === JSON.stringify(val)) return;
    data[key] = val;
    saveLocal();
    addLog(true, 'به‌روزرسانیِ «' + key + '» از منبعِ زنده (' + src + ')');
    if (key === 'site') fillSiteForm();
    else if (key === 'products') renderProducts();
    else if (key === 'testimonials') renderTestimonials();
    else if (key === 'posts') renderPosts();
    else if (key === 'faq') renderFaq();
    else if (key === 'categories') renderCategories();
  }
  function syncContent() {
    if (!window.NinaAPI) return;
    /* v45 — یک درخواستِ واحد به‌جایِ شش درخواست (رویِ اینترنتِ کندِ اپراتورها
       هر رفت‌وبرگشتِ اضافه یعنی شانسِ بیشترِ قطع شدن). مهم‌تر — ریشهٔ دومِ
       «تغییرها برمی‌گشتند»: قبلاً هر شکستِ خواندنِ D1 (قطعیِ شبکه، مهلتِ
       گذشته، لحظهٔ دیپلویِ ورکر) بی‌صدا به فایلِ پشتیبانِ ریپو برمی‌گشت که
       ممکن بود کهنه باشد (انتشارِ فقط-D1 وقتی گیت‌هاب قطع بود) — پستِ
       حذف‌شده و شعارِ قدیمی «دوباره می‌آمد». حالا فایلِ ریپو فقط وقتی
       جایگزین می‌شود که سرورِ سالمِ خودش بگوید این کلید اصلاً در D1
       منتشر نشده؛ در قطعیِ شبکه دست به داده نمی‌زنیم. */
    window.NinaAPI.contentAll().then(function (r) {
      connTrack.content = true; connRefresh();
      var c = (r && r.content) || {};
      CONTENT_KEYS.forEach(function (key) {
        if (dirty[FILES[key]] && !d1only[FILES[key]]) return;  /* کارِ منتشرنشدهٔ خودت مقدم است */
        if (editorOpen(key)) return;
        if (c[key]) { adoptContent(key, c[key].data, 'منتشرشده در D1'); return; }
        /* کلید در D1 منتشر نشده (جوابِ سالمِ سرور بدونِ این کلید):
           سایت از فایلِ ریپو می‌خواند — همان را بیاور */
        R.fetchJSON('../data/' + key + '.json').then(function (repo) {
          adoptContent(key, repo, 'پشتیبانِ ریپو (در D1 منتشر نشده)');
        }).catch(function () {});
      });
    }).catch(function (e) {
      connTrack.content = false; connTrack.contentWhy = connReason(e); connRefresh();
      /* قطعیِ شبکه: دست به داده نزن؛ دفعهٔ بعد (۱۲ ثانیه بعد یا فوکوسِ بعدی)
         دوباره امتحان می‌شود. دادهٔ محلیِ سالم از قبل سر جایش است. */
    });
  }
  function renderDirty() {
    var el = document.getElementById('dirtyList');
    if (!el) return;
    var keys = Object.keys(dirty);
    var parts = [];
    if (keys.length) parts.push('تغییرِ منتشرنشده: <b>' + keys.map(R.esc).join('، ') + '</b>');
    if (pendingUploads.length) parts.push('<b>' + R.fa(pendingUploads.length) + '</b> عکسِ در انتظارِ آپلود');
    el.innerHTML = parts.length ? parts.join(' — ') : 'همه‌چیز منتشر شده است. ✨';
  }

  /* ---------- GitHub API ---------- */
  function ghCfg() {
    return {
      token: localStorage.getItem(K_TOKEN) || '',
      user: localStorage.getItem(K_USER) || '',
      repo: localStorage.getItem(K_REPO) || ''
    };
  }
  function ghURL(path) {
    var c = ghCfg();
    return 'https://api.github.com/repos/' + c.user + '/' + c.repo + '/contents/' + path;
  }
  function b64(text) {
    return btoa(unescape(encodeURIComponent(text)));
  }
  /* تشخیصِ اینکه پاسخ واقعاً از گیت‌هاب آمده یا از وسطِ راه (فیلترشکن/اپراتور).
     گیت‌هاب همیشه سرصفحه‌هایی مثل x-ratelimit یا x-github-request-id می‌فرستد؛
     اگر هیچ‌کدام نبود، 404 که می‌بینیم کارِ گیت‌هاب نیست و دستِ شبکه است. */
  function fromGithub(r) {
    return !!(r.headers.get('x-ratelimit-limit') || r.headers.get('x-github-request-id') ||
              r.headers.get('x-github-mediatype') || r.headers.get('x-github-api-version'));
  }
  function ghFail(r) {
    var e = new Error('GH' + r.status + '|' + (fromGithub(r) ? 'gh' : 'mid'));
    e.ghStatus = r.status;
    e.fromGithub = fromGithub(r);
    return r.json().catch(function () { return {}; }).then(function (j) {
      e.bodyMsg = j && j.message ? j.message : '';
      throw e;
    });
  }
  /* sha فایل (404ِ گیت‌هاب = فایلِ نو؛ 404ِ غیرِگیت‌هاب = خرابیِ مسیرِ شبکه) */
  function getSha(path) {
    return fetch(ghURL(path), {
      headers: { 'Authorization': 'Bearer ' + ghCfg().token, 'Accept': 'application/vnd.github+json' }
    }).then(function (r) {
      if (r.ok) return r.json().then(function (j) { return j.sha; });
      if (r.status === 404 && fromGithub(r)) return null;
      return ghFail(r);
    });
  }
  function putFile(path, text) {
    return putFileB64(path, b64(text));
  }
  function putFileB64(path, contentB64) {
    return getSha(path).then(function (sha) {
      return fetch(ghURL(path), {
        method: 'PUT',
        headers: {
          'Authorization': 'Bearer ' + ghCfg().token,
          'Accept': 'application/vnd.github+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: 'پنلِ بانویی: به‌روزرسانیِ ' + path,
          content: contentB64,
          sha: sha || undefined
        })
      }).then(function (r) {
        if (!r.ok) return ghFail(r);
      });
    });
  }

  /* ---------- عکس: فشرده‌سازیِ در مرورگر ---------- */
  /* مثلِ compressImage ولی خروجیِ PNG تا شفافیتِ عکسِ بنر از بین نرود */
  function compressImagePNG(file, maxSide) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          var w = Math.round(img.width * scale), h = Math.round(img.height * scale);
          var cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(cv.toDataURL('image/png').split(',')[1]);
        };
        img.onerror = function () { reject(new Error('عکس خوانده نشد')); };
        img.src = fr.result;
      };
      fr.onerror = function () { reject(new Error('فایل خوانده نشد')); };
      fr.readAsDataURL(file);
    });
  }

  /* رنگِ حاشیهٔ عکس: میانگینِ رنگِ پیکسل‌هایِ دورِ عکس (نمونهٔ کوچکِ ۲۴ پیکسلی).
     در سایت، قابِ عکسِ خالص با همین رنگ پشتِ عکس پر می‌شود تا لبه‌هایِ قاب
     همرنگِ زمینهٔ خودِ عکس و یکدست باشد (قبلاً لایهٔ تاری، رویِ عکس‌هایِ
     پس‌زمینه‌سفید لبهٔ سفیدِ ناهموار می‌ساخت) */
  function edgeColorOfCanvas(img) {
    try {
      var w = 24, h = Math.max(1, Math.round(24 * img.height / img.width) || 1);
      var cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      var cx = cv.getContext('2d');
      cx.drawImage(img, 0, 0, w, h);
      var d = cx.getImageData(0, 0, w, h).data;
      var r = 0, g = 0, b = 0, n = 0;
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          if (x !== 0 && x !== w - 1 && y !== 0 && y !== h - 1) continue;
          var i = (y * w + x) * 4;
          if (d[i + 3] < 128) continue;   /* پیکسلِ شفاف: بی‌اثر */
          r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
        }
      }
      if (!n) return '';
      return 'rgb(' + Math.round(r / n) + ',' + Math.round(g / n) + ',' + Math.round(b / n) + ')';
    } catch (err) { return ''; }
  }

  function compressImage(file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          var w = Math.round(img.width * scale), h = Math.round(img.height * scale);
          var cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve({ b64: cv.toDataURL('image/jpeg', quality).split(',')[1], bg: edgeColorOfCanvas(img) });
        };
        img.onerror = function () { reject(new Error('عکس خوانده نشد')); };
        img.src = fr.result;      };
      fr.onerror = function () { reject(new Error('فایل خوانده نشد')); };
      fr.readAsDataURL(file);
    });
  }

  /* ---------- گالریِ عکس‌هایِ محصول ----------
     چند عکس همزمان: انتخابِ چندتایی، فشرده‌سازیِ هرکدام در مرورگر،
     انتخابِ عکسِ اصلی (اولی) با ★ و حذفِ تک‌تک با × */
  /* v40 — ریشهٔ تامنیلِ شکسته: مسیرِ عکس («assets/products/…») نسبت به
     صفحهٔ پنل (banooi.ir/admin/) حل می‌شد و به banooi.ir/admin/assets/…
     می‌رسید که وجود ندارد. مسیرهایِ نسبی باید با ../ به ریشهٔ سایت برگردند */
  function siteSrc(path, ver) {
    if (!path) return '';
    var v = ver ? '?v=' + ver : '';
    if (path.indexOf('data:') === 0 || path.indexOf('http') === 0 || path.indexOf('/') === 0) return path + v;
    return '../' + path + v;
  }
  function galItemSrc(g) {
    if (g.b64) return 'data:image/jpeg;base64,' + g.b64;
    return siteSrc(g.path, g.ver);
  }

  function renderGallery() {
    var strip = document.getElementById('galStrip');
    if (!strip) return;
    var rm = document.getElementById('removeImg');
    if (rm) rm.style.display = gallery.length ? '' : 'none';
    strip.innerHTML = gallery.map(function (g, i) {
      return '<div class="gal-item' + (i === 0 ? ' main' : '') + '">' +
        '<img src="' + galItemSrc(g) + '" alt="">' +
        (i === 0 ? '<span class="gal-main-badge">اصلی — هوم</span>' : '') +
        '<span class="gal-acts">' +
          (i === 0 ? '' : '<button type="button" class="mini-btn" data-gmain="' + i + '" aria-label="عکسِ اصلی کن">★</button>') +
          '<button type="button" class="mini-btn danger" data-gdel="' + i + '" aria-label="حذفِ عکس">✕</button>' +
        '</span>' +
      '</div>';
    }).join('') + (gallery.length ? '' : '');
  }

  function bindGalleryActs() {
    var strip = document.getElementById('galStrip');
    if (!strip) return;
    strip.addEventListener('click', function (e) {
      var m = e.target.closest('[data-gmain]');
      if (m) {
        var i = Number(m.getAttribute('data-gmain'));
        var it = gallery.splice(i, 1)[0];
        gallery.unshift(it);   /* اصلی = اولِ فهرست */
        galleryDirty = true;
        renderGallery();
        return;
      }
      var d = e.target.closest('[data-gdel]');
      if (d) {
        gallery.splice(Number(d.getAttribute('data-gdel')), 1);
        galleryDirty = true;
        renderGallery();
      }
    });
  }

  /* ---------- ردیف‌هایِ رنگ ---------- */
  function addColorRow(name, hex) {
    var box = document.getElementById('colorRows');
    var row = document.createElement('div');
    row.className = 'color-row';
    row.innerHTML =
      '<input type="color" value="' + R.esc(hex || '#f8c8d8') + '" aria-label="رنگ">' +
      '<input type="text" placeholder="نامِ رنگ (مثلاً صورتی)" value="' + R.esc(name || '') + '">' +
      '<button class="mini-btn danger" type="button" aria-label="حذفِ رنگ">' + R.icon('trash') + '</button>';
    row.querySelector('.mini-btn').addEventListener('click', function () { row.remove(); });
    box.appendChild(row);
  }
  function collectColors() {
    var out = [];
    document.querySelectorAll('#colorRows .color-row').forEach(function (row) {
      var name = row.querySelector('input[type="text"]').value.trim();
      var hex = row.querySelector('input[type="color"]').value;
      if (name) out.push({ name: name, hex: hex });
    });
    return out;
  }

  /* ---------- پیام‌ها ---------- */
  var toastTimer = null;
  function toast(text, ok) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.className = 'toast show ' + (ok ? 'ok' : 'err');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, 3500);
  }
  function msg(id, text, ok) {
    toast(text, ok);   /* بازخورد در هر تب دیده می‌شود */
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'msg show ' + (ok ? 'ok' : 'err');
    setTimeout(function () { el.className = 'msg'; }, 6000);
  }

  /* ---------- رندرِ فهرست‌ها ---------- */
  var adminCat = '';   /* فیلترِ دسته در تبِ محصولاتِ پنل */

  function allCatNames() {
    var names = (data.categories || []).map(function (c) { return c.name; });
    (data.products || []).forEach(function (p) {
      if (p.category && names.indexOf(p.category) === -1) names.push(p.category);
    });
    return names;
  }
  function renderAdminCatFilter() {
    var box = document.getElementById('adminCatFilter');
    if (!box) return;
    var names = allCatNames();
    box.innerHTML = '<button class="cat-chip' + (adminCat === '' ? ' on' : '') + '" data-cat="">همه</button>' +
      names.map(function (n) {
        return '<button class="cat-chip' + (adminCat === n ? ' on' : '') + '" data-cat="' + R.esc(n) + '">' + R.esc(n) + '</button>';
      }).join('');
  }

  function renderProducts() {
    var box = document.getElementById('productList');
    if (!box) return;
    var list = data.products;
    if (adminCat) list = list.filter(function (p) { return p.category === adminCat; });
    box.innerHTML = list.map(function (p) {
      var i = data.products.indexOf(p);
      var swatchInner = p.image
        ? '<img src="' + R.esc(siteSrc(p.image, p.imgVer)) + '" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit" onerror="this.closest(\'.admin-item\').classList.add(\'img-broken\')">'
        : R.icon(p.icon || 'heart');
      return '<div class="admin-item">' +
        '<span class="swatch" style="background:linear-gradient(135deg,' +
          R.esc((p.cover && p.cover[0]) || '#f8c8d8') + ',' + R.esc((p.cover && p.cover[1]) || '#fde8ef') + ');overflow:hidden">' +
          swatchInner + '</span>' +
        '<div class="meta"><b>' + R.esc(p.name) + '</b>' +
          '<span>' + R.esc(p.category || '') + ' — ' + R.faG(p.price) + ' تومان</span>' +
          '<span class="img-broken-warn">عکسِ این محصول رویِ سایت پیدا نشد؛ دکمهٔ مداد را بزن و عکس را دوباره انتخاب کن.</span></div>' +
        '<span class="status-pill ' + (p.status !== 'hidden' ? 'on' : 'off') + '">' +
          (p.status !== 'hidden' ? 'نمایش' : 'مخفی') + '</span>' +
        '<div class="acts">' +
          '<button class="mini-btn" data-edit="' + i + '" aria-label="ویرایش">' + R.icon('pen') + '</button>' +
          '<button class="mini-btn" data-share="' + i + '" aria-label="اشتراک‌گذاریِ محصول با عکس و کپشن">' + R.icon('share') + '</button>' +
          '<button class="mini-btn" data-sharelink="' + i + '" aria-label="کپیِ لینکِ محصول">' + R.icon('copy') + '</button>' +
          '<button class="mini-btn danger" data-del="' + i + '" aria-label="حذف">' + R.icon('trash') + '</button>' +
        '</div>' +
      '</div>';
    }).join('') || '<p class="hint">در این دسته محصولی نیست.</p>';
  }

  /* ---------- v67 — تبلیغِ یک‌لمسیِ محصول: کپیِ لینک و اشتراک‌گذاری ----------
     «اشتراک» با Web Share APIِ خودِ گوشی کار می‌کند: عکسِ محصول + کپشن
     (نام، قیمت و لینک) مستقیم در واتساپ/استوری/تلگرام. اگر عکس نخواند یا
     گوشی نپذیرد، متن و لینک می‌رود؛ اگر آن هم نشد، لینک کپی می‌شود. */
  function productLink(p) {
    var base = location.href.replace(/\/admin\/[^\/]*$/, '/');
    return base + 'product.html?id=' + encodeURIComponent(p.id);
  }
  function productCaption(p) {
    return p.name + ' — ' + R.faG(p.price) + ' تومان\n' + productLink(p) + '\n\nپلِ بانویی';
  }
  function copyProductLink(i) {
    var p = data.products[i];
    if (!p) return;
    var url = productLink(p);
    var done = function () { toast('لینکِ «' + p.name + '» کپی شد.', true); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(function () { fallbackCopy(url, done); });
    } else fallbackCopy(url, done);
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('کپی نشد؛ دستی انتخاب و کپی کن.', false); }
    ta.remove();
  }
  function shareProduct(i) {
    var p = data.products[i];
    if (!p) return;
    var text = productCaption(p);
    var url = productLink(p);
    var go = function (files) {
      try {
        if (files && navigator.canShare && navigator.canShare({ files: files })) {
          navigator.share({ files: files, text: text }).catch(function () {});
        } else if (navigator.share) {
          navigator.share({ title: p.name, text: text, url: url }).catch(function () {});
        } else { copyProductLink(i); }
      } catch (e) { copyProductLink(i); }
    };
    if (p.image) {
      fetch(siteSrc(p.image, p.imgVer)).then(function (r) {
        if (!r.ok) throw new Error('img');
        return r.blob();
      }).then(function (blob) {
        var type = blob.type || 'image/jpeg';
        go([new File([blob], (p.id || 'banooi-product') + (type.indexOf('png') > -1 ? '.png' : '.jpg'), { type: type })]);
      }).catch(function () { go(null); });
    } else go(null);
  }

  function renderTestimonials() {    var box = document.getElementById('testimonialList');
    if (!box) return;
    box.innerHTML = data.testimonials.map(function (t, i) {
      return '<div class="admin-item">' +
        '<span class="swatch" style="background:var(--tint);color:var(--accent)">' + R.icon('star') + '</span>' +
        '<div class="meta"><b>' + R.esc(t.name) + '</b><span>' + R.esc((t.text || '').slice(0, 60)) + '…</span></div>' +
        '<div class="acts">' +
          '<button class="mini-btn" data-tedit="' + i + '" aria-label="ویرایش">' + R.icon('pen') + '</button>' +
          '<button class="mini-btn danger" data-tdel="' + i + '" aria-label="حذف">' + R.icon('trash') + '</button>' +
        '</div>' +
      '</div>';
    }).join('') || '<p class="hint">هنوز نظری نیست.</p>';
  }

  /* ---------- ویرایشِ محصول ---------- */
  function openEditor(idx) {
    editing = idx;
    var p = idx === null
      ? { id: 'p' + Date.now(), cover: ['#f8c8d8', '#fde8ef'], icon: 'heart', status: 'active', featured: 0, oldPrice: 0, colors: [], image: '' }
      : JSON.parse(JSON.stringify(data.products[idx]));
    editing = { idx: idx, p: p };
    pendingImage = null; imageRemoved = false;
    /* گالری: عکس‌هایِ منتشرشده با مسیر؛ عکس‌هایِ درونِ داده (base64) هم با
       انتشارِ بعدی خودکار به فایلِ جدا تبدیل و آپلود می‌شوند */
    gallery = ((p.images && p.images.length) ? p.images.slice() : (p.image ? [p.image] : []))
      .filter(Boolean)
      .map(function (x) {
        x = String(x);
        if (x.indexOf('data:') === 0) {
          var b = x.split(',')[1] || '';
          return b ? { b64: b } : null;
        }
        return { path: x, ver: p.imgVer || '' };
      })
      .filter(Boolean);
    galleryDirty = false;
    document.getElementById('editorTitle').textContent = idx === null ? 'محصولِ جدید' : 'ویرایشِ «' + p.name + '»';
    set('f-name', p.name); set('f-category', p.category); set('f-badge', p.badge);
    set('f-price', p.price ? R.faG(p.price) : ''); set('f-oldPrice', p.oldPrice ? R.faG(p.oldPrice) : '۰');
    set('f-weight', p.weightGrams ? R.faG(p.weightGrams) : '');   /* v56 — وزنِ هر واحد (گرم) */
    set('f-desc', p.desc); set('f-fabric', p.fabric); set('f-art', p.art || '');
    set('f-cover1', (p.cover && p.cover[0]) || ''); set('f-cover2', (p.cover && p.cover[1]) || '');
    var c1 = document.getElementById('f-cover1c'), c2 = document.getElementById('f-cover2c');
    if (c1) c1.value = (p.cover && p.cover[0]) || '#f8c8d8';
    if (c2) c2.value = (p.cover && p.cover[1]) || '#fde8ef';
    set('f-sizes', (p.sizes || []).join(', '));
    set('f-status', p.status || 'active'); set('f-featured', p.featured ? '1' : '0');
    set('f-stock', p.stock ? R.faG(p.stock) : '');
    var fBare = document.getElementById('f-bare');
    if (fBare) fBare.checked = !!p.bare;
    /* v69 — راهنمایِ سایز: تیک + تب‌هایِ ذخیره‌شده */
    var fGuide = document.getElementById('f-guide');
    if (fGuide) {
      fGuide.checked = !!(p.guide && p.guide.length);
      document.getElementById('guideRows').innerHTML = '';
      (p.guide || []).forEach(function (g) { addGuideRow(g); });
    }
    /* رنگ‌ها */
    document.getElementById('colorRows').innerHTML = '';
    (p.colors || []).forEach(function (c) {
      if (typeof c === 'string') c = { name: c, hex: '' };
      addColorRow(c.name, c.hex);
    });
    /* عکس‌هایِ فعلی: گالری */
    renderGallery();
    document.getElementById('productEditor').style.display = '';
    document.getElementById('productEditor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function set(id, v) { var el = document.getElementById(id); if (el) el.value = v == null ? '' : String(v); }
  function get(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; }

  /* v69 — سازندهٔ تب‌هایِ راهنمایِ سایز */
  function addGuideRow(g) {
    g = g || {};
    var row = document.createElement('div');
    row.className = 'guide-row';
    row.innerHTML =
      '<div class="gr-head"><b>تبِ راهنما</b>' +
        '<button type="button" class="mini-btn danger gr-del" aria-label="حذفِ تب">' + R.icon('trash') + '</button></div>' +
      '<input class="gr-t" placeholder="عنوانِ تب (مثلاً: جدولِ سایز)">' +
      '<textarea class="gr-b" rows="4" placeholder="متنِ راهنما؛ هر خط یک جمله. خطی که با «-» شروع شود نقطه‌ای می‌شود."></textarea>' +
      '<div class="gr-imgrow"><span>عکس (اختیاری):</span><input type="file" accept="image/*" class="gr-file">' +
      (g.img ? '<span class="gr-have">عکسِ فعلی دارد</span>' : '') + '</div>';
    row.querySelector('.gr-t').value = g.t || '';
    row.querySelector('.gr-b').value = g.b || '';
    row._img = g.img || '';
    row.querySelector('.gr-file').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        row._img = String(rd.result);
        var s = row.querySelector('.gr-have');
        if (!s) { s = document.createElement('span'); s.className = 'gr-have'; row.querySelector('.gr-imgrow').appendChild(s); }
        s.textContent = 'عکسِ تازه انتخاب شد';
      };
      rd.readAsDataURL(f);
    });
    row.querySelector('.gr-del').addEventListener('click', function () { row.remove(); });
    document.getElementById('guideRows').appendChild(row);
  }
  /* ============================================================
     v70 — گفتگوهایِ پشتیبانی: فهرست، پاسخ، پایان
     ============================================================ */
  var chatPollTimer = null;
  var chatOpenId = null;
  var chatImg = '';
  function chatTime(ts) {
    try {
      var d = new Date(ts), now = new Date();
      var hm = d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
      if (d.toDateString() === now.toDateString()) return hm;
      return d.toLocaleDateString('fa-IR', { month: 'numeric', day: 'numeric' }) + '، ' + hm;
    } catch (e) { return ''; }
  }
  function loadChats() {
    var tk = adminToken();
    if (!tk || !window.NinaAPI || !window.NinaAPI.adminChats) return;
    window.NinaAPI.adminChats(tk).then(function (r) {
      var chats = (r && r.chats) || [];
      var list = document.getElementById('chatList');
      var hint = document.getElementById('chatHint');
      if (!list) return;
      var open = chats.filter(function (c) { return c.status === 'open'; });
      var unread = chats.reduce(function (s, c) { return s + (c.unread || 0); }, 0);
      hint.textContent = chats.length
        ? (open.length + ' گفتگویِ باز' + (unread ? '، ' + unread + ' پیامِ خوانده‌نشده' : '') + '. برایِ پاسخ، رویِ گفتگو بزنید.')
        : 'هنوز گفتگویی شروع نشده است.';
      if (chatOpenId) return;   /* صفحهٔ گفتگویِ باز جای فهرست را گرفته */
      list.innerHTML = chats.map(function (c) {
        return '<div class="chat-item' + (c.status === 'ended' ? ' ended' : '') + '" data-chat="' + R.esc(c.id) + '">' +
          '<div class="ci-main">' +
            '<div class="ci-name">' + R.esc(c.name || 'مهمان') + (c.phone ? ' — <span dir="ltr">' + R.esc(c.phone) + '</span>' : '') + '</div>' +
            '<div class="ci-sub">' + R.esc(c.subject || '') + ' · ' + R.esc(chatTime(c.updated)) + '</div>' +
            (c.lastText ? '<div class="ci-last">' + R.esc(c.lastText) + '</div>' : '') +
          '</div>' +
          (c.unread ? '<span class="ci-badge">' + c.unread + '</span>' : '') +
          '<span class="ci-status">' + (c.status === 'open' ? 'باز' : 'پایان') + '</span>' +
        '</div>';
      }).join('');
      list.querySelectorAll('[data-chat]').forEach(function (item) {
        item.addEventListener('click', function () { openChatThread(item.getAttribute('data-chat')); });
      });
    }).catch(function () {});
  }
  function chatMsgHTML(m) {
    if (m.side === 'sys') return '<div class="chat-msg sys"><span>' + R.esc(m.text) + '</span></div>';
    return '<div class="chat-msg ' + R.esc(m.side) + '">' +
      (m.img ? '<img src="' + R.esc(m.img) + '" alt="عکسِ پیام" loading="lazy">' : '') +
      (m.text ? '<p>' + R.esc(m.text) + '</p>' : '') +
      '<time>' + R.esc(chatTime(m.ts)) + '</time></div>';
  }
  function refreshChatThread() {
    if (!chatOpenId) return;
    var tk = adminToken();
    window.NinaAPI.adminChat(tk, chatOpenId).then(function (r) {
      if (!r || !r.thread) return;
      var box = document.getElementById('chatMsgs');
      box.innerHTML = (r.msgs || []).map(chatMsgHTML).join('');
      box.scrollTop = box.scrollHeight;
      var ended = r.thread.status !== 'open';
      document.querySelector('#pane-chat .chat-composer').classList.toggle('disabled', ended);
      document.getElementById('chatEnd').hidden = ended;
    }).catch(function () {});
  }
  function openChatThread(id) {
    chatOpenId = id;
    document.getElementById('chatList').style.display = 'none';
    document.getElementById('chatHint').style.display = 'none';
    document.getElementById('chatThreadView').hidden = false;
    window.NinaAPI.adminChat(adminToken(), id).then(function (r) {
      if (!r || !r.thread) return;
      var t = r.thread;
      document.getElementById('chatThreadHead').innerHTML =
        '<b>' + R.esc(t.name || 'مهمان') + '</b>' +
        (t.phone ? ' — <a href="tel:' + R.esc(t.phone) + '" dir="ltr">' + R.esc(t.phone) + '</a>' : '') +
        ' · موضوع: <b>' + R.esc(t.subject || '') + '</b>' +
        (t.status === 'open' ? ' · <span style="color:#2e9e6b">باز</span>' : ' · <span style="color:#c0392b">پایان‌یافته</span>');
      refreshChatThread();
    }).catch(function () {});
    if (chatPollTimer) clearInterval(chatPollTimer);
    chatPollTimer = setInterval(refreshChatThread, 4000);
  }
  function closeChatThread() {
    chatOpenId = null;
    if (chatPollTimer) { clearInterval(chatPollTimer); chatPollTimer = null; }
    document.getElementById('chatThreadView').hidden = true;
    document.getElementById('chatList').style.display = '';
    document.getElementById('chatHint').style.display = '';
    loadChats();
  }
  function bindChat() {
    var back = document.getElementById('chatBack');
    if (!back) return;
    back.addEventListener('click', closeChatThread);
    var fileIn = document.getElementById('chatFile');
    var thumb = document.getElementById('chatThumb');
    document.getElementById('chatAttach').addEventListener('click', function () { fileIn.click(); });
    fileIn.addEventListener('change', function () {
      var f = fileIn.files && fileIn.files[0];
      fileIn.value = '';
      if (!f) return;
      compressImage(f, 1000, 0.72).then(function (r) {
        chatImg = 'data:image/jpeg;base64,' + r.b64;
        thumb.innerHTML = '<img src="' + chatImg + '" alt="عکسِ پیوست">';
      }).catch(function () { alert('عکس خوانده نشد'); });
    });
    function sendReply() {
      if (!chatOpenId) return;
      var text = document.getElementById('chatText').value.trim();
      if (!text && !chatImg) return;
      var img = chatImg; chatImg = ''; thumb.innerHTML = '';
      document.getElementById('chatText').value = '';
      window.NinaAPI.adminChatReply(adminToken(), chatOpenId, text, img).then(function () {
        refreshChatThread();
      }).catch(function (e) {
        document.getElementById('chatText').value = text;
        if (img) { chatImg = img; thumb.innerHTML = '<img src="' + img + '" alt="عکسِ پیوست">'; }
        alert(e.message || 'ارسال نشد');
      });
    }
    document.getElementById('chatSend').addEventListener('click', sendReply);
    document.getElementById('chatText').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendReply(); });
    document.getElementById('chatEnd').addEventListener('click', function () {
      if (!chatOpenId) return;
      if (!confirm('این گفتگو از سمتِ پشتیبانی پایان یابد؟')) return;
      window.NinaAPI.adminChatEnd(adminToken(), chatOpenId).then(function () {
        refreshChatThread();
      }).catch(function (e) { alert(e.message || 'انجام نشد'); });
    });
  }

  function collectGuide(p) {
    var fGuide = document.getElementById('f-guide');
    if (!fGuide || !fGuide.checked) { delete p.guide; return; }
    var rows = [].slice.call(document.querySelectorAll('#guideRows .guide-row'));
    var guide = [];
    var stampG = Date.now();
    rows.forEach(function (row, gi) {
      var t = row.querySelector('.gr-t').value.trim();
      var b = row.querySelector('.gr-b').value.trim();
      var img = row._img || '';
      if (img && img.indexOf('data:') === 0) {
        var gp = 'assets/products/' + p.id + '-guide' + (gi + 1) + '-' + stampG + '.jpg';
        pendingUploads.push({ path: gp, base64: img.split(',')[1] || '', key: 'products' });
        saveUploads();
        img = gp;
      }
      if (t || b || img) guide.push({ t: t, b: b, img: img });
    });
    if (guide.length) p.guide = guide; else delete p.guide;
  }

  function saveProduct() {
    if (!editing) return;
    var p = editing.p;
    p.name = get('f-name');
    if (!p.name) { msg('pubMsg', 'نامِ محصول خالی است.', false); return; }
    p.category = get('f-category');
    p.badge = get('f-badge');
    p.price = Number(R.normDigits(get('f-price')).replace(/[^\d]/g, '')) || 0;
    p.oldPrice = Number(R.normDigits(get('f-oldPrice')).replace(/[^\d]/g, '')) || 0;
    /* v56 — وزنِ هر واحد (گرم): برایِ هزینهٔ ارسالِ تعرفه‌ایِ دقیق؛ خالی = بدونِ وزن */
    var wv = Number(R.normDigits(get('f-weight')).replace(/[^\d]/g, ''));
    if (isFinite(wv) && wv > 0) p.weightGrams = wv; else delete p.weightGrams;
    p.desc = get('f-desc');
    p.fabric = get('f-fabric');
    p.art = get('f-art');
    p.cover = [get('f-cover1') || '#f8c8d8', get('f-cover2') || '#fde8ef'];
    p.sizes = get('f-sizes') ? get('f-sizes').split(/[,،]/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
    p.colors = collectColors();
    p.status = get('f-status') || 'active';
    p.featured = get('f-featured') === '1' ? 1 : 0;
    p.stock = Number(R.normDigits(get('f-stock')).replace(/[^\d]/g, '')) || '';
    var fBare = document.getElementById('f-bare');
    p.bare = (fBare && fBare.checked) ? 1 : 0;
    collectGuide(p);   /* v69 — راهنمایِ سایز */
    /* عکس‌ها: گالری — اولی، عکسِ اصلیِ صفحهٔ هوم است */
    if (imageRemoved) { gallery = []; }
    var galPaths = [];
    var stamp = Date.now();
    gallery.forEach(function (g, i) {
      if (g.path) { galPaths.push(g.path); return; }
      /* عکسِ تازه: مسیرِ یکتا تا فایلِ قبلی بازنویسی نشود */
      var imgPath = 'assets/products/' + p.id + '-' + (i + 1) + '-' + stamp + '.jpg';
      pendingUploads.push({ path: imgPath, base64: g.b64, key: 'products' });
      saveUploads();
      galPaths.push(imgPath);
    });
    p.images = galPaths;
    p.image = galPaths[0] || '';
    /* رنگِ زمینهٔ عکسِ اصلی: قابِ پست در سایت همرنگِ حاشیهٔ خودِ عکس می‌شود */
    if (gallery.length && gallery[0] && gallery[0].bg) p.bg = gallery[0].bg;
    if (galleryDirty || imageRemoved) p.imgVer = stamp;   /* کشِ عکسِ قدیمی در سایت دور زده می‌شود */
    if (editing.idx === null) data.products.push(p);
    else data.products[editing.idx] = p;
    saveLocal(); markDirty('products');
    renderProducts(); renderAdminCatFilter();
    document.getElementById('productEditor').style.display = 'none';
    editing = null;
    msg('pubMsg', 'ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
    generateOgs(p.id).then(function () { autoPublish('products', 'محصول «' + p.name + '»'); });
  }

  /* ---------- ویرایشِ نظر ---------- */
  function openTEditor(idx) {
    var t = idx === null
      ? { id: 't' + Date.now(), name: '', text: '', stars: 5 }
      : JSON.parse(JSON.stringify(data.testimonials[idx]));
    editingT = { idx: idx, t: t };
    set('t-name', t.name); set('t-text', t.text); set('t-stars', R.fa(t.stars || 5));
    document.getElementById('testimonialEditor').style.display = '';
  }
  function saveTestimonial() {
    if (!editingT) return;
    var t = editingT.t;
    t.name = get('t-name');
    t.text = get('t-text');
    t.stars = Math.min(5, Math.max(1, Number(R.normDigits(get('t-stars'))) || 5));
    if (!t.name || !t.text) { msg('pubMsg', 'نام و متنِ نظر لازم است.', false); return; }
    if (editingT.idx === null) data.testimonials.push(t);
    else data.testimonials[editingT.idx] = t;
    saveLocal(); markDirty('testimonials');
    renderTestimonials();
    document.getElementById('testimonialEditor').style.display = 'none';
    editingT = null;
    msg('pubMsg', 'ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
    autoPublish('testimonials', 'نظرِ مشتری');
  }

  /* ---------- وبلاگ ---------- */
  function renderPosts() {
    var box = document.getElementById('postList');
    if (!box) return;
    box.innerHTML = data.posts.map(function (p, i) {
      return '<div class="admin-item">' +
        '<span class="swatch" style="background:var(--tint);color:var(--accent)">' + R.icon('pen') + '</span>' +
        '<div class="meta"><b>' + R.esc(p.title) + '</b><span>' + R.esc((p.excerpt || '').slice(0, 60)) + '…</span></div>' +
        '<div class="acts">' +
          '<button class="mini-btn" data-pedit="' + i + '" aria-label="ویرایش">' + R.icon('pen') + '</button>' +
          '<button class="mini-btn danger" data-pdel="' + i + '" aria-label="حذف">' + R.icon('trash') + '</button>' +
        '</div>' +
      '</div>';
    }).join('') || '<p class="hint">هنوز مقاله‌ای نیست.</p>';
  }

  function fillRelatedSelect(selected) {
    var sel = document.getElementById('p-related');
    sel.innerHTML = '<option value="">— هیچ —</option>' + data.products.map(function (p) {
      return '<option value="' + R.esc(p.id) + '"' + (p.id === selected ? ' selected' : '') + '>' + R.esc(p.name) + '</option>';
    }).join('');
  }

  function openPEditor(idx) {
    var p = idx === null
      ? { id: 'post' + Date.now(), title: '', excerpt: '', date: new Date().toISOString().slice(0, 10), related: '', body: [] }
      : JSON.parse(JSON.stringify(data.posts[idx]));
    editingP = { idx: idx, p: p };
    set('p-title', p.title); set('p-excerpt', p.excerpt); set('p-date', p.date);
    set('p-body', (p.body || []).join('\n\n'));
    fillRelatedSelect(p.related);
    document.getElementById('postEditor').style.display = '';
  }

  function savePost() {
    if (!editingP) return;
    var p = editingP.p;
    p.title = get('p-title');
    p.excerpt = get('p-excerpt');
    p.date = get('p-date') || new Date().toISOString().slice(0, 10);
    p.related = get('p-related');
    p.body = get('p-body').split(/\n\s*\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!p.title || !p.body.length) { msg('pubMsg', 'عنوان و متنِ مقاله لازم است.', false); return; }
    if (editingP.idx === null) data.posts.push(p);
    else data.posts[editingP.idx] = p;
    saveLocal(); markDirty('posts');
    renderPosts();
    document.getElementById('postEditor').style.display = 'none';
    editingP = null;
    msg('pubMsg', 'ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
    generateOgs().then(function () { autoPublish('posts', 'پست «' + p.title + '»'); });
  }

  /* ---------- پرسش‌هایِ پرتکرار ---------- */
  function renderFaq() {
    var box = document.getElementById('faqList');
    if (!box) return;
    box.innerHTML = data.faq.map(function (f, i) {
      return '<div class="admin-item">' +
        '<span class="swatch" style="background:var(--tint);color:var(--accent)">' + R.icon('message') + '</span>' +
        '<div class="meta"><b>' + R.esc(f.q) + '</b><span>' + R.esc((f.a || '').slice(0, 60)) + '…</span></div>' +
        '<div class="acts">' +
          '<button class="mini-btn" data-qedit="' + i + '" aria-label="ویرایش">' + R.icon('pen') + '</button>' +
          '<button class="mini-btn danger" data-qdel="' + i + '" aria-label="حذف">' + R.icon('trash') + '</button>' +
        '</div>' +
      '</div>';
    }).join('') || '<p class="hint">هنوز پرسشی نیست.</p>';
  }

  function openQEditor(idx) {
    var f = idx === null
      ? { q: '', a: '' }
      : JSON.parse(JSON.stringify(data.faq[idx]));
    editingQ = { idx: idx, f: f };
    set('q-q', f.q); set('q-a', f.a);
    document.getElementById('faqEditor').style.display = '';
  }

  function saveFaq() {
    if (!editingQ) return;
    var f = editingQ.f;
    f.q = get('q-q');
    f.a = get('q-a');
    if (!f.q || !f.a) { msg('pubMsg', 'پرسش و پاسخ لازم است.', false); return; }
    if (editingQ.idx === null) data.faq.push(f);
    else data.faq[editingQ.idx] = f;
    saveLocal(); markDirty('faq');
    renderFaq();
    document.getElementById('faqEditor').style.display = 'none';
    editingQ = null;
    msg('pubMsg', 'ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
    autoPublish('faq', 'پرسشِ متداول');
  }

  /* ---------- دسته‌ها ---------- */
  function renderCategories() {
    var box = document.getElementById('catList');
    if (!box) return;
    box.innerHTML = (data.categories || []).map(function (c, i) {
      var n = (data.products || []).filter(function (p) { return p.category === c.name; }).length;
      return '<div class="admin-item">' +
        '<span class="swatch" style="background:var(--tint);color:var(--accent)">' + R.icon('gem') + '</span>' +
        '<div class="meta"><b>' + R.esc(c.name) + '</b><span>' + R.esc((c.intro || '').slice(0, 60)) + '…</span></div>' +
        '<div class="acts">' +
          '<span class="hint">' + R.fa(n) + ' محصول</span>' +
          '<button class="mini-btn" data-cedit="' + i + '" aria-label="ویرایش">' + R.icon('pen') + '</button>' +
          '<button class="mini-btn danger" data-cdel="' + i + '" aria-label="حذف">' + R.icon('trash') + '</button>' +
        '</div>' +
      '</div>';
    }).join('') || '<p class="hint">هنوز دسته‌ای نیست.</p>';
    /* پیشنهادِ نامِ دسته در فرمِ محصول */
    renderAdminCatFilter();
  }

  function openCEditor(idx) {
    var c = idx === null ? { name: '', intro: '' } : JSON.parse(JSON.stringify(data.categories[idx]));
    editingC = { idx: idx, c: c };
    set('c-name', c.name); set('c-intro', c.intro);
    pendingCatImg = null; catImgRemoved = false;
    var prev = document.getElementById('c-img-prev');
    if (prev) {
      if (c.image) { prev.src = siteSrc(c.image, c.imgVer); prev.hidden = false; }
      else { prev.hidden = true; prev.removeAttribute('src'); }
    }
    var fi = document.getElementById('c-img');
    if (fi) fi.value = '';
    document.getElementById('catEditor').style.display = '';
  }

  function saveCategory() {
    if (!editingC) return;
    var c = editingC.c;
    c.name = get('c-name').trim();
    c.intro = get('c-intro').trim();
    if (!c.name) { msg('pubMsg', 'نامِ دسته لازم است.', false); return; }
    var dup = (data.categories || []).filter(function (x) { return x.name === c.name; })[0];
    if (dup && data.categories[editingC.idx] !== dup) { msg('pubMsg', 'دسته‌ای با این نام هست.', false); return; }
    if (catImgRemoved) { c.image = ''; c.imgVer = ''; }
    if (pendingCatImg) {
      var path = 'assets/cats/cat-' + (editingC.idx === null ? data.categories.length : editingC.idx) + '.png';
      pendingUploads.push({ path: path, base64: pendingCatImg, key: 'categories' });
      saveUploads();
      c.image = path; c.imgVer = Date.now();
    }
    pendingCatImg = null; catImgRemoved = false;
    if (editingC.idx === null) data.categories.push(c);
    else data.categories[editingC.idx] = c;
    saveLocal(); markDirty('categories');
    renderCategories();
    document.getElementById('catEditor').style.display = 'none';
    editingC = null;
    msg('pubMsg', 'ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
    autoPublish('categories', 'دستهٔ «' + c.name + '»');
  }

  /* ---------- سایت و کانال‌ها ---------- */
  function fillSiteForm() {
    var s = data.site;
    set('s-name', s.name); set('s-tagline', s.tagline); set('s-about', s.about);
    set('s-domain', s.domain); set('s-shipping', s.shipping); set('s-guarantee', s.guarantee);
    var nb = document.getElementById('s-noindex');
    if (nb) nb.checked = !!s.noindex;
    var c = s.channels || {};
    set('s-instagram', c.instagram); set('s-telegram', c.telegram);
    set('s-whatsapp', c.whatsapp); set('s-phone', c.phone);
    fillPaymentsForm();
    fillShippingCard();
    fillPostexForm();
    fillBanners();
    renderGfx();   /* v71 — مدیرِ گرافیکِ سایت */
    var gb = document.getElementById('gfxBg'), gh = document.getElementById('gfxBgHex');
    if (gb && gh) {
      var cur = data.site.gfxBg || '#ff96d5';
      gb.value = cur; gh.value = cur;
    }
  }

  /* ============================================================
     v71 — گرافیکِ سایت: آیکون‌هایِ پکِ بانویی؛ جایگزینی، بازنشانی،
     حذفِ جایگزین. جایگزین‌ها در site.gfx ذخیره و با انتشارِ سایت
     به data/site.json می‌روند؛ عکس‌ها در assets/gfx آپلود می‌شوند.
     ============================================================ */
  var GFX_LIST = [
    { k: 'home', t: 'خانه' }, { k: 'shop', t: 'فروشگاه' }, { k: 'hanger', t: 'لباس' }, { k: 'search', t: 'جستجو' },
    { k: 'heart', t: 'علاقه‌مندی' }, { k: 'cart', t: 'سبد خرید' }, { k: 'account', t: 'حسابِ نوارِ پایین' }, { k: 'package', t: 'بسته‌بندیِ محرمانه' },
    { k: 'truck', t: 'ارسالِ سریع' }, { k: 'returns', t: 'بازگشتِ کالا' }, { k: 'fabric', t: 'پارچهٔ لطیف' }, { k: 'headset', t: 'پشتیبانی' },
    { k: 'chat', t: 'گفتگو' }, { k: 'blog', t: 'وبلاگ' }, { k: 'faq', t: 'پرسش‌هایِ متداول' }, { k: 'contact', t: 'تماس' },
    { k: 'menu', t: 'منویِ همبرگری' }, { k: 'moon', t: 'حالتِ شب' }, { k: 'account2', t: 'حسابِ کاربری (هدر)' },
    { k: 'insta', t: 'اینستاگرام' }, { k: 'telegram', t: 'تلگرام' }, { k: 'whatsapp', t: 'واتساپ' }
  ];
  var GFX_CAT_LIST = [
    { k: 'short', t: 'شورتِ زنانه' }, { k: 'atr', t: 'عطر و ادکلن' }, { k: 'shoeyande', t: 'شوینده' }, { k: 'ghadai', t: 'موادِ غذایی' },
    { k: 'shal', t: 'شال و روسری' }, { k: 'kafsh', t: 'کفش و صندل' }, { k: 'majlesi', t: 'لباسِ مجلسی' },
    { k: 'tishirt', t: 'تیشرت' }, { k: 'sutin', t: 'سوتین و ست' }, { k: 'jurab', t: 'جوراب' }
  ];
  var gfxTab = 'icons';
  function gfxCatPath(name) { return 'assets/icons/cats/' + name + '.png'; }
  function gfxPreviewSrc(k) {
    var over = (data.site.gfx || {})[k];
    if (k === 'logo') return over ? ('../' + over) : '../assets/icons/logo.png';
    return over ? ('../' + over) : ('../assets/icons/' + k + '.png');
  }
  function renderGfx() {
    var grid = document.getElementById('gfxGrid');
    if (!grid) return;
    document.querySelectorAll('.gfx-tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-gtab') === gfxTab);
    });
    var g = data.site.gfx || {};
    if (gfxTab === 'logo') {
      var over = !!g.logo;
      grid.innerHTML = '<div class="gfx-item gfx-logo' + (over ? ' custom' : '') + '">' +
        '<img src="' + gfxPreviewSrc('logo') + '" alt="لوگو" width="96" height="96" draggable="false">' +
        '<b>لوگویِ بانویی</b>' +
        '<span class="gfx-state">' + (over ? 'جایگزین‌شده' : 'پیش‌فرضِ پک') + '</span>' +
        '<span class="gfx-acts">' +
          '<button type="button" class="btn btn-ghost btn-sm gfx-up" data-gk="logo"><i data-ic="image"></i> جایگزینی</button>' +
          (over ? '<button type="button" class="btn btn-ghost btn-sm gfx-reset" data-gk="logo"><i data-ic="rotate"></i> بازنشانی</button>' : '') +
        '</span></div>';
      R.paintIcons();
      return;
    }
    if (gfxTab === 'cats') {
      var cats = data.categories || [];
      grid.innerHTML = GFX_CAT_LIST.map(function (it) {
        var path = gfxCatPath(it.k);
        var owner = cats.filter(function (c) { return c && c.image === path; })[0];
        var opts = cats.map(function (c) { return '<option value="' + R.esc(c.name) + '">' + R.esc(c.name) + '</option>'; }).join('');
        return '<div class="gfx-item' + (owner ? ' custom' : '') + '" data-gk="' + it.k + '">' +
          '<img src="../' + path + '" alt="' + R.esc(it.t) + '" width="72" height="72" draggable="false">' +
          '<b>' + R.esc(it.t) + '</b>' +
          '<span class="gfx-state">' + (owner ? ('رویِ «' + R.esc(owner.name) + '»') : 'بدونِ انتساب') + '</span>' +
          '<span class="gfx-acts">' +
            (owner
              ? '<button type="button" class="btn btn-ghost btn-sm gfx-unassign" data-gk="' + it.k + '"><i data-ic="trash"></i> حذفِ انتساب</button>'
              : (opts
                ? '<select class="gfx-cat-sel" data-gk="' + it.k + '">' + opts + '</select>' +
                  '<button type="button" class="btn btn-ghost btn-sm gfx-assign" data-gk="' + it.k + '"><i data-ic="check"></i> انتساب</button>'
                : '<span class="gfx-state">اول در تبِ دسته‌ها دسته بساز</span>')) +
          '</span></div>';
      }).join('');
      R.paintIcons();
      return;
    }
    grid.innerHTML = GFX_LIST.map(function (it) {
      var over = !!g[it.k];
      return '<div class="gfx-item' + (over ? ' custom' : '') + '" data-gk="' + it.k + '">' +
        '<img src="' + gfxPreviewSrc(it.k) + '" alt="' + R.esc(it.t) + '" width="48" height="48" draggable="false">' +
        '<b>' + R.esc(it.t) + '</b>' +
        '<span class="gfx-state">' + (over ? 'جایگزین‌شده' : 'پیش‌فرض') + '</span>' +
        '<span class="gfx-acts">' +
          '<button type="button" class="btn btn-ghost btn-sm gfx-up" data-gk="' + it.k + '"><i data-ic="image"></i> جایگزینی</button>' +
          (over ? '<button type="button" class="btn btn-ghost btn-sm gfx-reset" data-gk="' + it.k + '"><i data-ic="rotate"></i> بازنشانی</button>' : '') +
        '</span>' +
        '</div>';
    }).join('');
    R.paintIcons();
  }
  function gfxScale(file, done) {
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () {
        var s = Math.max(im.width, im.height);
        if (s <= 512) return done(String(fr.result));
        var k = 512 / s;
        var cv = document.createElement('canvas');
        cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        done(cv.toDataURL('image/png'));   /* شفافیت حفظ می‌شود */
      };
      im.onerror = function () { done(String(fr.result)); };
      im.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  }
  function bindGfx() {
    var grid = document.getElementById('gfxGrid');
    if (!grid) return;
    /* v73 — تب‌هایِ مدیرِ گرافیک */
    document.querySelectorAll('.gfx-tab').forEach(function (b) {
      b.addEventListener('click', function () {
        gfxTab = b.getAttribute('data-gtab') || 'icons';
        renderGfx();
      });
    });
    /* v72 — رنگِ پس‌زمینهٔ دایره‌ها */
    var gb = document.getElementById('gfxBg'), gh = document.getElementById('gfxBgHex');
    if (gb && gh) {
      gb.addEventListener('input', function () { gh.value = gb.value; });
      gh.addEventListener('input', function () { if (/^#[0-9a-fA-F]{6}$/.test(gh.value.trim())) gb.value = gh.value.trim(); });
      var gbs = document.getElementById('gfxBgSave');
      if (gbs) gbs.addEventListener('click', function () {
        var v = (gh.value || '').trim().toLowerCase();
        if (!/^#[0-9a-f]{6}$/.test(v)) { msg('pubMsg', 'کدِ رنگ را مثلِ #ff96d5 بنویس.', false); return; }
        data.site.gfxBg = v;
        saveLocal(); markDirty('site');
        msg('pubMsg', 'رنگ ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
        autoPublish('site', 'رنگِ دایره‌ها');
      });
    }
    grid.addEventListener('click', function (ev) {
      /* v73 — انتسابِ آیکونِ پک به دسته‌بندی */
      var asg = ev.target.closest('.gfx-assign');
      var unas = ev.target.closest('.gfx-unassign');
      if (asg) {
        var k3 = asg.getAttribute('data-gk');
        var sel = grid.querySelector('.gfx-cat-sel[data-gk="' + k3 + '"]');
        var cname = sel ? sel.value : '';
        var cat = (data.categories || []).filter(function (c) { return c && c.name === cname; })[0];
        if (!cat) { msg('pubMsg', 'دسته را انتخاب کن.', false); return; }
        cat.image = gfxCatPath(k3); delete cat.imgVer;
        saveLocal(); markDirty('categories');
        msg('pubMsg', 'آیکون به دسته منتسب شد؛ در حالِ انتشارِ خودکار…', true);
        autoPublish('categories', 'آیکونِ دسته‌بندی‌ها');
        renderGfx();
        return;
      }
      if (unas) {
        var k4 = unas.getAttribute('data-gk');
        var path4 = gfxCatPath(k4);
        (data.categories || []).forEach(function (c) {
          if (c && c.image === path4) { delete c.image; delete c.imgVer; }
        });
        saveLocal(); markDirty('categories');
        msg('pubMsg', 'انتساب حذف شد؛ در حالِ انتشارِ خودکار…', true);
        autoPublish('categories', 'آیکونِ دسته‌بندی‌ها');
        renderGfx();
        return;
      }
      var up = ev.target.closest('.gfx-up');
      var rs = ev.target.closest('.gfx-reset');
      if (up) {
        var k = up.getAttribute('data-gk');
        var inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'image/png,image/webp,image/*';
        inp.onchange = function () {
          var f = inp.files && inp.files[0];
          if (!f) return;
          gfxScale(f, function (durl) {
            var path = 'assets/gfx/' + k + '-' + Date.now() + '.png';
            pendingUploads.push({ path: path, base64: (durl.split(',')[1] || ''), key: 'site' });
            saveUploads();
            data.site.gfx = data.site.gfx || {};
            data.site.gfx[k] = path;
            saveLocal(); markDirty('site');
            msg('pubMsg', 'آیکون جایگزین شد؛ در حالِ انتشارِ خودکار…', true);
            autoPublish('site', 'گرافیکِ سایت');
            renderGfx();
          });
        };
        inp.click();
      } else if (rs) {
        var k2 = rs.getAttribute('data-gk');
        if (data.site.gfx) delete data.site.gfx[k2];
        saveLocal(); markDirty('site');
        msg('pubMsg', 'به پیش‌فرض برگشت؛ در حالِ انتشارِ خودکار…', true);
        autoPublish('site', 'گرافیکِ سایت');
        renderGfx();
      }
    });
  }

  /* ---------- بنرهایِ صفحهٔ اصلی: ۳ کارتِ رنگی با عکس و متنِ قابلِ تنظیم ---------- */
  var pendingBannerImg = [null, null, null];
  var pendingCatImg = null;      /* عکسِ کاورِ دسته (base64) */
  var catImgRemoved = false;
  var bannerImgRemoved = [false, false, false];

  function fillBanners() {
    var box = document.getElementById('bannerBlocks');
    if (!box) return;
    var list = (data.site.banners || []);
    var html = '';
    for (var i = 0; i < 3; i++) {
      var b = list[i] || {};
      var n = i + 1;
      html += '<div class="banner-edit">' +
        '<div class="field-row">' +
          '<div class="field"><label>عنوانِ کارتِ ' + R.fa(n) + '</label><input id="b-title-' + n + '"></div>' +
          '<div class="field"><label>متنِ کوچک</label><input id="b-sub-' + n + '"></div>' +
        '</div>' +
        '<div class="field"><label>لینک (مثلِ category.html?id=شُرت زنانه)</label><input id="b-link-' + n + '" dir="ltr"></div>' +
        '<div class="field"><label>عکسِ کارت (محصولات رویِ قفسه — PNGِ شفاف بهتر است)</label>' +
          '<div class="banner-img-row">' +
            '<img id="b-prev-' + n + '" class="banner-prev" alt="" hidden>' +
            '<label class="banner-upload"><i data-ic="upload"></i> انتخابِ عکس' +
              '<input type="file" id="b-image-' + n + '" accept="image/*" style="position:absolute;inset:0;opacity:0;cursor:pointer">' +
            '</label>' +
            '<button type="button" class="btn btn-sm" id="b-remove-' + n + '">حذفِ عکس</button>' +
          '</div></div>' +
        '</div>';
    }
    box.innerHTML = html;
    for (var j = 0; j < 3; j++) {
      var bb = list[j] || {};
      var nn = j + 1;
      set('b-title-' + nn, bb.title); set('b-sub-' + nn, bb.sub); set('b-link-' + nn, bb.link);
      pendingBannerImg[j] = null; bannerImgRemoved[j] = false;
      setBannerPreview(j, bb.image, bb.imgVer);
      (function (idx) {
        var n2 = idx + 1;
        on('b-image-' + n2, 'change', function (e) {
          var f = e.target.files[0];
          if (!f) return;
          if (!/^image\//.test(f.type)) { msg('pubMsg', 'فقط فایلِ عکس.', false); return; }
          compressImagePNG(f, 1200).then(function (b64) {
            pendingBannerImg[idx] = b64; bannerImgRemoved[idx] = false;
            setBannerPreview(idx, b64, null, true);
          }).catch(function (err) { msg('pubMsg', err.message, false); });
        });
        on('b-remove-' + n2, 'click', function () {
          pendingBannerImg[idx] = null; bannerImgRemoved[idx] = true;
          setBannerPreview(idx, null);
        });
      })(j);
    }
  }
  function setBannerPreview(idx, src, ver, isB64) {
    var img = document.getElementById('b-prev-' + (idx + 1));
    if (!img) return;
    if (!src) { img.hidden = true; img.removeAttribute('src'); return; }
    img.src = isB64 ? src : siteSrc(src, ver);
    img.hidden = false;
  }
  function saveBanners() {
    var cur = (data.site.banners || []);
    var arr = [];
    for (var i = 0; i < 3; i++) {
      var n = i + 1;
      var b = {
        title: get('b-title-' + n),
        sub: get('b-sub-' + n),
        link: get('b-link-' + n),
        image: (cur[i] && cur[i].image) || '',
        imgVer: (cur[i] && cur[i].imgVer) || ''
      };
      if (bannerImgRemoved[i]) { b.image = ''; b.imgVer = ''; }
      if (pendingBannerImg[i]) {
        var path = 'assets/banners/banner-' + n + '.png';
        pendingUploads.push({ path: path, base64: pendingBannerImg[i], key: 'site' });
        saveUploads();
        b.image = path; b.imgVer = Date.now();
      }
      arr.push(b);
    }
    data.site.banners = arr;
    saveLocal(); markDirty('site'); siteDirty = false;
    msg('pubMsg', 'ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
    autoPublish('site', 'بنرها');
  }
  function saveSite() {
    data.site.name = get('s-name') || 'بانویی';
    data.site.tagline = get('s-tagline');
    data.site.about = get('s-about');
    data.site.domain = get('s-domain').replace(/\/+$/, '');
    var nb = document.getElementById('s-noindex');
    data.site.noindex = !!(nb && nb.checked);
    data.site.shipping = get('s-shipping');
    data.site.guarantee = get('s-guarantee');
    saveLocal(); markDirty('site'); siteDirty = false;
    msg('pubMsg', 'ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
    autoPublish('site', 'هویتِ سایت');
  }
  function saveChannels() {
    data.site.channels = {
      instagram: get('s-instagram'),
      telegram: get('s-telegram'),
      whatsapp: get('s-whatsapp'),
      phone: get('s-phone')
    };
    saveLocal(); markDirty('site'); siteDirty = false;
    msg('pubMsg', 'ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
    autoPublish('site', 'کانال‌ها');
  }

  /* ---------- پرداختِ کارت به کارت (تنظیمات) ---------- */
  function fillPaymentsForm() {
    var c = (data.site.payments && data.site.payments.cardToCard) || {};
    set('p-card', c.cardNumber); set('p-holder', c.cardHolder);
    set('p-bank', c.bank); set('p-expire', c.expireHours);
    set('p-ship', c.shippingFee); set('p-note', c.note);
    set('p-enabled', c.enabled === false ? '0' : '1');
  }
  function savePayments() {
    data.site.payments = data.site.payments || {};
    data.site.payments.cardToCard = {
      enabled: get('p-enabled') !== '0',
      cardNumber: get('p-card').replace(/[\s٬-]/g, ''),
      cardHolder: get('p-holder'),
      bank: get('p-bank'),
      expireHours: Math.max(1, Number(R.normDigits(get('p-expire'))) || 6),
      shippingFee: Math.max(0, Number(R.normDigits(get('p-ship'))) || 0),
      note: get('p-note')
    };
    saveLocal(); markDirty('site'); siteDirty = false;
    msg('pubMsg', 'ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
    autoPublish('site', 'تنظیماتِ پرداخت');
  }

  /* ---------- هزینهٔ پست بر اساسِ استان/شهر (v41) ----------
     نرخ‌ها در site.shippingRates می‌روند و با همان «انتشار» به D1 و
     ریپو می‌روند؛ سرورِ Worker همین نرخ‌ها را مرجع می‌داند و مبلغِ
     پستِ هر سفارش را خودش حساب می‌کند. وقتی نرخ‌نامهٔ پست عوض شد
     فقط همین‌جا به‌روز کن و انتشار بزن. */
  var PROVINCES = ['آذربایجان شرقی', 'آذربایجان غربی', 'اردبیل', 'اصفهان', 'البرز', 'ایلام',
    'بوشهر', 'تهران', 'چهارمحال و بختیاری', 'خراسان جنوبی', 'خراسان رضوی', 'خراسان شمالی',
    'خوزستان', 'زنجان', 'سمنان', 'سیستان و بلوچستان', 'فارس', 'قزوین', 'قم', 'کردستان',
    'کرمان', 'کرمانشاه', 'کهگیلویه و بویراحمد', 'گلستان', 'گیلان', 'لرستان', 'مازندران',
    'مرکزی', 'هرمزگان', 'همدان', 'یزد'];
  function fillShippingCard() {
    var r = (data.site && data.site.shippingRates) || {};
    set('ship-mode', (r.enabled === false) ? 'flat' : 'province');
    set('ship-default', (r.default != null) ? r.default : 100000);
    set('ship-free', r.freeAbove || 0);
    var grid = document.getElementById('ship-prov-grid');
    if (grid && !grid.children.length) {
      PROVINCES.forEach(function (p) {
        var l = document.createElement('label');
        var t = document.createElement('span'); t.textContent = p;
        var i = document.createElement('input');
        i.type = 'number'; i.min = '0'; i.step = '1000'; i.inputMode = 'numeric';
        i.id = 'ship-p-' + p; i.dataset.prov = p;
        l.appendChild(t); l.appendChild(i);
        grid.appendChild(l);
      });
    }
    var def = (r.default != null) ? r.default : 100000;
    PROVINCES.forEach(function (p) {
      var i = document.getElementById('ship-p-' + p);
      if (i) i.value = (r.byProvince && r.byProvince[p] != null) ? r.byProvince[p] : def;
    });
  }
  function saveShipping() {
    data.site.shippingRates = data.site.shippingRates || {};
    var r = data.site.shippingRates;
    r.enabled = get('ship-mode') !== 'flat';
    r.default = Math.max(0, Number(R.normDigits(get('ship-default'))) || 0);
    r.freeAbove = Math.max(0, Number(R.normDigits(get('ship-free'))) || 0);
    r.byProvince = r.byProvince || {};
    r.byCity = r.byCity || {};
    PROVINCES.forEach(function (p) {
      var i = document.getElementById('ship-p-' + p);
      if (i) r.byProvince[p] = Math.max(0, Number(R.normDigits(i.value)) || 0);
    });
    saveLocal(); markDirty('site'); siteDirty = false;
    msg('pubMsg', 'ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
    autoPublish('site', 'نرخ‌هایِ پست');
  }

  /* ---------- v44 — نرخِ زندهٔ پست (پستکس) ----------
     پیکربندی در site.postex نگه‌داری می‌شود و مثلِ بقیهٔ سایت با
     «انتشار» به data/site.json می‌رود. توکن هرگز این‌جا نیست؛ در
     Secret کلودفلر (POSTEX_TOKEN) است و دکمهٔ آزمایش فقط از سرور
     می‌پرسد که اتصال برقرار است یا نه. */
  /* v55 — هزینهٔ ارسال از تعرفهٔ رسمیِ پست ۱۴۰۵ (پستکس کامل حذف شد).
     فیلدها: سرویس، استانِ مبدأ، وزن، حاشیهٔ احتیاط و دو اضافه‌نرخِ رسمی. */
  var PX_PROVINCES = ['آذربایجان شرقی', 'آذربایجان غربی', 'اردبیل', 'اصفهان', 'البرز', 'ایلام', 'بوشهر', 'تهران', 'چهارمحال و بختیاری', 'خراسان جنوبی', 'خراسان رضوی', 'خراسان شمالی', 'خوزستان', 'زنجان', 'سمنان', 'سیستان و بلوچستان', 'فارس', 'قزوین', 'قم', 'کردستان', 'کرمان', 'کرمانشاه', 'کهگیلویه و بویراحمد', 'گلستان', 'گیلان', 'لرستان', 'مازندران', 'مرکزی', 'هرمزگان', 'همدان', 'یزد'];
  function fillPostexForm() {
    var p = (data.site && data.site.postex) || {};
    var sel = document.getElementById('px-origin-prov');
    if (sel && !sel.options.length) {
      sel.innerHTML = PX_PROVINCES.map(function (n) { return '<option value="' + R.esc(n) + '">' + R.esc(n) + '</option>'; }).join('');
    }
    set('px-mode', p.enabled ? 'on' : 'off');
    set('px-service', p.service === 'base' ? 'base' : 'pishtaz');
    set('px-origin-prov', p.originProvince || 'اصفهان');
    set('px-weight', p.weightGrams || 500);
    set('px-packaging', (p.packagingGrams != null ? p.packagingGrams : 50));
    set('px-packcost', (p.packagingCostToman != null ? p.packagingCostToman : 0));
    set('px-boxcost', (p.boxCostToman != null ? p.boxCostToman : 0));   /* v58 */
    set('px-buffer', (p.bufferPct != null ? p.bufferPct : 5));
    var w = document.getElementById('px-wide'); if (w) w.checked = p.surchargeWide !== false;
    var m = document.getElementById('px-metro'); if (m) m.checked = p.surchargeMetro !== false;
    var v = document.getElementById('px-vat'); if (v) v.checked = p.vatPct !== 0;   /* v56 — پیش‌فرضِ روشن */
  }
  function savePostex() {
    /* v56 — شیءِ تازه: کلیدهایِ کهنهٔ پستکس (fromCity، boxId و…) از پیکربندی پاک می‌مانند */
    var w = document.getElementById('px-wide'), m = document.getElementById('px-metro'), v = document.getElementById('px-vat');
    data.site.postex = {
      enabled: get('px-mode') === 'on',
      service: get('px-service') === 'base' ? 'base' : 'pishtaz',
      originProvince: get('px-origin-prov') || 'اصفهان',
      weightGrams: Math.max(100, Number(R.normDigits(get('px-weight'))) || 500),
      packagingGrams: (function () { var x = Number(R.normDigits(get('px-packaging'))); return (isFinite(x) && x >= 0) ? x : 50; })(),
      packagingCostToman: (function () { var x = Number(R.normDigits(get('px-packcost'))); return (isFinite(x) && x >= 0) ? x : 0; })(),
      boxCostToman: (function () { var x = Number(R.normDigits(get('px-boxcost'))); return (isFinite(x) && x >= 0) ? x : 0; })(),   /* v58 */
      bufferPct: (function () { var x = Number(R.normDigits(get('px-buffer'))); return (isFinite(x) && x >= 0 && x <= 50) ? x : 5; })(),
      vatPct: (v && v.checked) ? 10 : 0,
      surchargeWide: !!(w && w.checked),
      surchargeMetro: !!(m && m.checked)
    };
    saveLocal(); markDirty('site'); siteDirty = false;
    msg('pubMsg', 'ذخیره شد؛ در حالِ انتشارِ خودکار…', true);
    autoPublish('site', 'تنظیماتِ هزینهٔ ارسال');
  }

  function testPostex() {
    var st = document.getElementById('postexStatus');
    if (st) st.textContent = 'در حالِ آزمایش…';
    NinaAPI.adminPostexTest(adminToken()).then(function (r) {
      if (r && r.ok) {
        var t = 'محاسبهٔ داخلی کار می‌کند ✓ — ' + (r.engine || 'تعرفهٔ رسمیِ پست ۱۴۰۵');
        if (r.samples && r.samples.length) {
          t += ' — نرخ‌هایِ نمونه: ' + r.samples.map(function (s) {
            return s.province + ': ' + (s.ok ? R.faG(Math.round(Number(s.cost) || 0)) + ' تومان' : (s.message || 'خطا'));
          }).join('، ');
        }
        if (r.quoteTest) {
          if (r.quoteTest.ok) {
            t += ' — نرخِ آزمایشی به ' + (r.quoteTest.dest || 'تهران') + ': ' +
              R.faG(Math.round(Number(r.quoteTest.cost) || 0)) + ' تومان ✓';
            if (r.quoteTest.note) t += ' (' + r.quoteTest.note + ')';
          } else {
            t += ' — نرخِ آزمایشی نیامد: ' + (r.quoteTest.error || 'خطا');
          }
        }
        if (st) st.textContent = t;
      } else {
        if (st) st.textContent = (r && r.error) || 'آزمایش برقرار نشد.';
      }
    }).catch(function (e) {
      var t = 'اتصال به سرور برقرار نشد';
      if (e && e.status === 404) t = 'ورکرِ Cloudflare نسخهٔ قدیمی است: مسیرِ postex در آن نیست؛ ورکر را دوباره منتشر کن (کدِ تازه از worker/src/index.js).';
      else if (e && e.message) t += ' — ' + e.message;
      if (st) st.textContent = t + '.';
    });
  }

  /* ---------- اعلان‌هایِ مدیر (وب‌پوش، v41) ----------
     هر مدیر رویِ دستگاهِ خودش «فعال‌سازی اعلان‌ها» را می‌زند؛ مرورگرِ او
     اشتراکِ پوش می‌سازد و در D1 ثبت می‌شود. از آن پس هر رویدادِ مهم
     (سفارشِ جدید، اعلامِ پرداخت، رسید، تأییدِ واریز) به همهٔ مدیران
     اعلان می‌رود، حتی وقتی پنل بسته است. */
  function pushMsg(t, ok) {
    var m = document.getElementById('pushMsg');
    if (!m) return;
    m.textContent = t; m.style.display = '';
    m.style.color = ok ? 'var(--ok, #2e9e6b)' : '#e8536f';
  }
  function pushStatusText() {
    var el = document.getElementById('pushStatus');
    if (!el || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      if (el) el.textContent = 'وضعیت: این مرورگر از اعلانِ وب پشتیبانی نمی‌کند.';
      return;
    }
    navigator.serviceWorker.getRegistration('../sw.js').then(function (reg) {
      if (!reg) { el.textContent = 'وضعیت: اعلان‌ها خاموش است.'; return; }
      return reg.pushManager.getSubscription().then(function (sub) {
        el.textContent = sub ? 'وضعیت: اعلان‌ها رویِ این دستگاه فعال است ✓'
                             : 'وضعیت: اعلان‌ها خاموش است.';
      });
    }).catch(function () {
      if (el) el.textContent = 'وضعیت: اعلان‌ها خاموش است.';
    });
  }
  function fillPushCard() { pushStatusText(); }
  function enablePush() {
    if (!window.NinaAPI) { pushMsg('پلِ API (js/api.js) بارگذاری نشده است.', false); return; }
    var tk = adminToken();
    if (!tk) { pushMsg('اول توکنِ مدیر (ADMIN_TOKEN) را در تبِ سفارش‌ها ذخیره کن.', false); return; }
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      pushMsg('این مرورگر از اعلانِ وب پشتیبانی نمی‌کند.', false); return;
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
      pushMsg('اعلان‌ها در تنظیماتِ مرورگر مسدود شده؛ از آیکنِ قفلِ کنارِ آدرس اجازهٔ اعلان بده.', false);
      return;
    }
    navigator.serviceWorker.register('../sw.js').then(function (reg) {
      return (typeof Notification !== 'undefined' && Notification.permission !== 'granted'
        ? Notification.requestPermission()
        : Promise.resolve(Notification ? Notification.permission : 'granted')
      ).then(function (perm) {
        if (perm !== 'granted') { pushMsg('اجازهٔ اعلان داده نشد.', false); return null; }
        return window.NinaAPI.pushKey().then(function (k) {
          return reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlB64ToUint8(k.publicKey)
          });
        });
      });
    }).then(function (sub) {
      if (!sub) return;
      var j = sub.toJSON();
      return window.NinaAPI.adminPushSubscribe(tk, {
        endpoint: j.endpoint, keys: j.keys, label: 'پنلِ مدیر'
      }).then(function () {
        pushMsg('اعلان‌ها فعال شد ✓ — از این پس رویدادهایِ فروشگاه را می‌بینی. با «اعلانِ آزمایشی» امتحان کن.', true);
        pushStatusText();
      });
    }).catch(function (e) {
      pushMsg('فعال‌سازی نشد: ' + (e && e.message ? e.message : 'خطایِ نامشخص'), false);
    });
  }
  function urlB64ToUint8(b64) {
    var s = String(b64).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function testPush() {
    var tk = adminToken();
    if (!tk) { pushMsg('اول توکنِ مدیر (ADMIN_TOKEN) را ذخیره کن.', false); return; }
    window.NinaAPI.adminPushTest(tk).then(function (r) {
      var res = r && r.result || {};
      pushMsg(res.sent ? 'اعلانِ آزمایشی فرستاده شد به ' + R.fa(res.sent) + ' دستگاه ✓'
        : ('فرستاده نشد: ' + (res.skipped || res.error || 'هیچ دستگاهی ثبت نشده')), !!res.sent);
    }).catch(function (e) {
      pushMsg('فرستاده نشد: ' + (e && e.message), false);
    });
  }

  /* ---------- سفارش‌ها (کارت به کارت) ----------
     حریمِ خصوصی: اطلاعاتِ خریدار (نام، تلفن، نشانی) هرگز در orders.json
     عمومی نمی‌رود؛ فقط در همین مرورگر (K_PII) می‌ماند و از دلِ پیامِ
     واتساپِ مشتری خوانده می‌شود. در ریپو فقط کد، اقلام، مبلغ و وضعیت. */
  function piiLoad() {
    try { return JSON.parse(localStorage.getItem(K_PII) || '{}'); } catch (e) { return {}; }
  }
  function piiSave(p) {
    try { localStorage.setItem(K_PII, JSON.stringify(p)); } catch (e) {}
  }

  /* توکنِ مدیر: از کادر می‌خواند و یک‌بار در همین مرورگر ذخیره می‌کند */
  function adminToken() {
    var el = document.getElementById('o-token');
    var v = el ? el.value.trim() : '';
    if (v) { try { localStorage.setItem(K_ADMIN_TOKEN, v); } catch (e) {} return v; }
    try { return localStorage.getItem(K_ADMIN_TOKEN) || ''; } catch (e) { return ''; }
  }

  /* ---------- هم‌گام‌سازی با سرور (D1 از راهِ Worker) ----------
     سرور منبعِ حقیقتِ وضعیت است: وضعیتِ سرور جای وضعیتِ محلی می‌نشیند و
     سفارش‌هایِ تازه‌یِ سرور اضافه می‌شوند؛ سفارشِ فقط-محلی حذف نمی‌شود.
     اطلاعاتِ خریدارِ سرور به K_PII می‌رود و هرگز واردِ data.orders نمی‌شود،
     تا با انتشارِ orders.json به ریپویِ عمومی درز نکند. */
  /* ---------- v66 — نشانگرِ زندهٔ اتصال به سرور ----------
     هر همگام‌سازی (خودکارِ هر ۱۲ ثانیه، فوکوسِ صفحه، یا دستی) نتیجه‌اش
     اینجا ثبت می‌شود؛ بالای پنل همیشه معلوم است اتصال سبز است یا قرمز
     و اگر قرمز است علتش چیست. لمسِ خودِ نشانگر هم همگام‌سازی می‌کند. */
  var connTrack = { orders: null, content: null };
  function connReason(e) {
    if (e && e.network) return 'شبکه به سرور نمی‌رسد (اینترنت یا اپراتور)';
    if (e && e.status === 401) return 'توکنِ مدیر درست نیست';
    if (e && e.status === 404) return 'مسیر رویِ سرور نیست (ورکر کهنه است)';
    if (e && e.status) return 'خطایِ ' + e.status + ' سرور';
    return (e && e.message) || 'خطایِ نامشخص';
  }
  function connClock() {
    var d = new Date();
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function connRefresh() {
    var pill = document.getElementById('connPill');
    if (!pill) return;
    var unknown = connTrack.orders === null && connTrack.content === null;
    var ok = connTrack.orders !== false && connTrack.content !== false;
    var text;
    if (unknown) text = 'در حالِ بررسیِ اتصال…';
    else if (ok) text = 'متصل · ' + connClock();
    else text = 'قطع — ' + (connTrack.orders === false ? connTrack.ordersWhy : connTrack.contentWhy);
    pill.classList.toggle('conn-on', !unknown && ok);
    pill.classList.toggle('conn-off', !unknown && !ok);
    var t = document.getElementById('connText');
    if (t) t.textContent = text;
  }

  function syncOrders(silent) {
    var m = document.getElementById('o-sync-msg');
    function say(t, ok) {
      if (!m || silent) return;
      m.textContent = t; m.style.display = '';
      m.style.color = ok ? 'var(--ok, #2e9e6b)' : '#e8536f';
    }
    if (!window.NinaAPI) { say('پلِ API (js/api.js) بارگذاری نشده است.', false); return Promise.resolve(false); }
    var tk = adminToken();
    if (!tk) { say('توکنِ مدیر (ADMIN_TOKEN) را در کادرِ بالا بنویس؛ یک‌بار ذخیره می‌شود.', false); return Promise.resolve(false); }
    return window.NinaAPI.adminList(tk).then(function (res) {
      var remote = (res && res.orders) || [];
      var byCode = {};
      remote.forEach(function (o) { byCode[o.code] = o; });
      var pii = piiLoad();
      (data.orders || []).forEach(function (o) {
        var r = byCode[o.code];
        if (!r) return;
        o.status = r.status; o.note = r.note || ''; o.tracking = r.tracking || '';
        o.items = r.items || o.items; o.pricing = r.pricing || o.pricing;
        o.created = r.created || o.created; o.expiresAt = r.expiresAt || o.expiresAt;
        o.updated = r.updated || o.updated; o.stockDone = r.stockDone || o.stockDone;
        o.receiptText = r.receiptText || ''; o.receiptImg = r.receiptImg || '';
        o.paidVia = r.paidVia || ''; o.paidAt = r.paidAt || 0;
        o.archived = r.archived || o.archived || false;
        if (r.buyer && (r.buyer.name || r.buyer.phone) && !pii[o.code]) {
          pii[o.code] = { buyer: r.buyer, registered: Date.now(), fromServer: true };
        }
        delete byCode[o.code];
      });
      Object.keys(byCode).forEach(function (k) {
        var r = byCode[k];
        if (r.buyer && (r.buyer.name || r.buyer.phone)) {
          pii[r.code] = { buyer: r.buyer, registered: Date.now(), fromServer: true };
        }
        delete r.buyer; /* اطلاعاتِ خریدار هرگز به data.orders نمی‌رود */
        data.orders.push(r);
      });
      piiSave(pii);
      /* v63 — سفارش‌هایِ ردشده یا منقضیِ قدیمی (بیش از ۳۰ روز) خودکار
         بایگانی می‌شوند تا لیستِ فعال تمیز بماند؛ یک‌بار به سرور هم می‌رود. */
      try {
        var cutoff = Date.now() - 30 * 86400000;
        var tk2 = adminToken();
        (data.orders || []).forEach(function (o) {
          if (!o.archived && (o.status === 'rejected' || o.status === 'expired') &&
              (o.updated || o.created || 0) < cutoff) {
            o.archived = true;
            if (window.NinaAPI && tk2) {
              window.NinaAPI.adminPatch(tk2, o.code, { archived: 1 }).catch(function () {});
            }
          }
        });
      } catch (e) {}
      /* نوتیفیکیشنِ تأییدِ پرداخت: سفارش‌هایی که از دفعهٔ قبل تازه paid شده‌اند */
      try {
        if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
      } catch (e) {}
      try {
        var nowPaid = remote.filter(function (o) { return o.status === 'paid'; }).map(function (o) { return o.code; });
        var prev = null;
        try { prev = JSON.parse(sessionStorage.getItem('nina_seen_paid') || 'null'); } catch (e) {}
        if (prev) {
          nowPaid.forEach(function (c) { if (prev.indexOf(c) === -1) notifyPaid(c); });
        }
        try { sessionStorage.setItem('nina_seen_paid', JSON.stringify(nowPaid)); } catch (e) {}
      } catch (e) {}
      /* v61 — سفارشِ تازه، همان لحظه در گوشیِ مدیر: همگام‌سازیِ خودکارِ
         هر ۱۲ ثانیه هر سفارشِ تازه را با یک اعلانِ کوچک نشان می‌دهد؛
         دیگر لازم نیست دکمه را بزنی. */
      try {
        var prevCodes = null;
        try { prevCodes = JSON.parse(sessionStorage.getItem('nina_seen_orders') || 'null'); } catch (e) {}
        var allCodes = remote.map(function (o) { return o.code; });
        if (prevCodes && prevCodes.length) {
          var fresh = allCodes.filter(function (c) { return prevCodes.indexOf(c) === -1; });
          if (fresh.length === 1) toast('🛎 سفارشِ تازه: ' + fresh[0], true);
          else if (fresh.length > 1) toast('🛎 ' + R.fa(fresh.length) + ' سفارشِ تازه رسید', true);
        }
        try { sessionStorage.setItem('nina_seen_orders', JSON.stringify(allCodes)); } catch (e) {}
      } catch (e) {}
      saveLocal(); renderOrders();
      connTrack.orders = true; connRefresh();
      say(R.fa(remote.length) + ' سفارش از سرور خوانده و هم‌گام شد.', true);
      return true;
    }).catch(function (e) {
      connTrack.orders = false; connTrack.ordersWhy = connReason(e); connRefresh();
      say('هم‌گام‌سازی با سرور نشد: ' + connReason(e), false);
      return false;
    });
  }

  /* نوتیفیکیشنِ تأییدِ پرداخت: پیامِ شناور در پنل + نوتیفیکیشنِ مرورگر */
  function notifyPaid(code) {
    var o = findOrder(code);
    var amount = o && o.pricing && o.pricing.payAmount ? R.faG(o.pricing.payAmount) : '';
    var t = 'پرداختِ سفارشِ ' + code + (amount ? ' به مبلغِ ' + amount + ' تومان' : '') + ' تأیید شد.';
    try {
      var d = document.getElementById('nina-toast');
      if (!d) {
        d = document.createElement('div');
        d.id = 'nina-toast';
        d.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:9999;background:#1f2937;color:#fff;padding:10px 14px;border-radius:10px;font-size:14px;max-width:280px;box-shadow:0 4px 14px rgba(0,0,0,.25);line-height:1.8;';
        document.body.appendChild(d);
      }
      d.textContent = t;
      d.style.display = '';
      clearTimeout(d.__t);
      d.__t = setTimeout(function () { d.style.display = 'none'; }, 6000);
    } catch (e) {}
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('بانویی — تأییدِ پرداخت', { body: t, dir: 'rtl', lang: 'fa' });
      }
    } catch (e) {}
  }

  function statusFilePath(code) { return 'data/order-status/' + encodeURIComponent(code) + '.json'; }

  /* ---------- حسابداری: فروشِ تأییدشده و انبار ---------- */
  function accSum(paid, from, to) {
    var s = 0, n = 0;
    (paid || []).forEach(function (p) {
      if (p.paidAt >= from && (!to || p.paidAt < to)) { s += p.amount; n++; }
    });
    return { sum: s, n: n };
  }

  function loadAccounting(silent) {
    var m = document.getElementById('acc-msg');
    function say(t, ok) {
      if (!m || silent) return;
      m.textContent = t; m.style.display = '';
      m.style.color = ok ? 'var(--ok, #2e9e6b)' : '#e8536f';
    }
    if (!window.NinaAPI) { say('پلِ API بارگذاری نشده است.', false); return; }
    var tk = adminToken();
    if (!tk) { say('توکنِ مدیر را در تبِ سفارش‌ها ذخیره کن.', false); return; }
    say('در حالِ خواندن…', true);
    window.NinaAPI.adminAccounting(tk).then(function (j) {
      if (!j || !j.ok) { say((j && j.error) || 'خواندن از سرور نشد.', false); return; }
      renderAccounting(j);
      say('به‌روز شد.', true);
    }).catch(function (e) { say('نشد: ' + e.message, false); });
  }

  /* ---------- ظاهرِ تازه: کاشیِ آمار، نمودارِ خطیِ SVG و تاریخ‌ها (الگویِ اپِ پیشخوان) ---------- */
  var accLast = null;         /* آخرین دادهٔ حسابداری — برایِ تغییرِ حالتِ نمودار بدونِ دوباره‌خوانی */
  var accChartMode = 'week';  /* «week» یا «month» */

  /* کاشیِ آمارِ عمودی — آیکن و برچسب بالا، عدد پایین؛ در عرضِ کمِ گوشی هم
     هیچ سطر نمی‌شکند و اگر متنی جا نشود سه‌نقطه می‌خورد، نه بیرونِ باکس */
  function statTile(icon, label, valueHtml, sub, subClass) {
    return '<div class="stat-tile">' +
      '<div class="stat-head"><div class="stat-bubble"><i data-ic="' + icon + '"></i></div>' +
      '<div class="lbl">' + label + '</div></div>' +
      '<div class="val">' + valueHtml + '</div>' +
      (sub ? '<div class="sub' + (subClass ? ' ' + subClass : '') + '">' + sub + '</div>' : '') +
      '</div>';
  }

  /* عددِ فشرده برایِ محورِ عمودیِ نمودار: ۱۲٫۵ م / ۸۰۰ ه / ۷۵۰ */
  function faCompact(v) {
    if (v >= 1e6) return R.fa(String(Math.round(v / 1e5) / 10)).replace('.', '٫') + ' م';
    if (v >= 1e3) return R.faG(Math.round(v / 1e3)) + ' ه';
    return R.faG(Math.round(v));
  }

  /* بزرگ‌ترین عددِ «خوش‌قیما» برایِ محورِ عمودی: ۱ / ۲ / ۲٫۵ / ۵ × ۱۰^k */
  function niceMax(v) {
    if (!(v > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log(v) / Math.log(10)));
    var n = v / p;
    var m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
    return m * p;
  }

  /* نمودارِ خطیِ SVG بدونِ هیچ کتابخانه‌ای — مثلِ اپِ پیشخوان، با محورِ Y و برچسبِ روزها */
  function lineChartSVG(series, xLabels, W, H) {
    var padL = 48, padR = 10, padT = 12, padB = 24;
    var maxV = 1;
    series.forEach(function (s) { s.points.forEach(function (p) { if (p.v > maxV) maxV = p.v; }); });
    maxV = niceMax(maxV);
    var iw = W - padL - padR, ih = H - padT - padB;
    function X(i, n) { return n <= 1 ? padL + iw / 2 : padL + i * iw / (n - 1); }
    function Y(v) { return padT + ih - (v / maxV) * ih; }
    var o = '';
    for (var g = 0; g <= 3; g++) {
      var gv = maxV * g / 3, gy = Y(gv);
      o += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="var(--border)" stroke-width="1"/>';
      o += '<text x="' + (padL - 6) + '" y="' + (gy + 3).toFixed(1) + '" text-anchor="end" font-size="9" fill="var(--muted)">' + faCompact(gv) + '</text>';
    }
    xLabels.forEach(function (lb, i) {
      o += '<text x="' + X(i, xLabels.length).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="middle" font-size="9" fill="var(--muted)">' + lb + '</text>';
    });
    series.forEach(function (s) {
      var pts = s.points.map(function (p, i) { return X(i, s.points.length).toFixed(1) + ',' + Y(p.v).toFixed(1); }).join(' ');
      o += '<polyline points="' + pts + '" fill="none" stroke="' + s.color + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"' +
        (s.dash ? ' stroke-dasharray="5 4" opacity=".5"' : '') + '/>';
      if (!s.dash) s.points.forEach(function (p, i) {
        o += '<circle cx="' + X(i, s.points.length).toFixed(1) + '" cy="' + Y(p.v).toFixed(1) + '" r="3.2" fill="' + s.color + '"><title>' + R.esc(p.t) + '</title></circle>';
      });
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block" role="img">' + o + '</svg>';
  }

  /* جمعِ فروشِ یک روزِ تقویمی */
  function daySum(paid, d) {
    return accSum(paid, d.getTime(), d.getTime() + 86400000).sum;
  }

  function renderChart() {
    var box = document.getElementById('acc-chart');
    if (!box || !accLast) return;
    var paid = accLast.paid || [];
    var legend = '';
    if (accChartMode === 'month') {
      var months = [], labels = [];
      var cur = new Date(); cur.setDate(1); cur.setHours(0, 0, 0, 0);
      for (var k = 5; k >= 0; k--) {
        var d0 = new Date(cur); d0.setMonth(d0.getMonth() - k);
        var d1 = new Date(d0); d1.setMonth(d1.getMonth() + 1);
        months.push({ v: accSum(paid, d0.getTime(), d1.getTime()).sum, t: d0.toLocaleDateString('fa-IR', { month: 'long', year: 'numeric' }) + ': ' + R.faG(accSum(paid, d0.getTime(), d1.getTime()).sum) + ' تومان' });
        labels.push(d0.toLocaleDateString('fa-IR', { month: 'short' }));
      }
      box.innerHTML = lineChartSVG([{ color: 'var(--accent)', points: months }], labels, 340, 170) +
        '<div class="chart-legend"><span><i style="background:var(--accent)"></i>۶ ماهِ اخیر</span></div>';
    } else {
      var tw = [], pw = [], labels2 = [];
      for (var i = 6; i >= 0; i--) {
        var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
        tw.push({ v: daySum(paid, d), t: d.toLocaleDateString('fa-IR', { weekday: 'long', day: 'numeric', month: 'long' }) + ': ' + R.faG(daySum(paid, d)) + ' تومان' });
        labels2.push(d.toLocaleDateString('fa-IR', { day: 'numeric' }));
      }
      for (var q = 13; q >= 7; q--) {
        var d2 = new Date(); d2.setHours(0, 0, 0, 0); d2.setDate(d2.getDate() - q);
        pw.push({ v: daySum(paid, d2), t: d2.toLocaleDateString('fa-IR', { weekday: 'long', day: 'numeric', month: 'long' }) + ': ' + R.faG(daySum(paid, d2)) + ' تومان' });
      }
      box.innerHTML = lineChartSVG([
        { color: 'var(--accent)', points: tw },
        { color: 'var(--muted)', dash: true, points: pw }
      ], labels2, 340, 170) +
        '<div class="chart-legend"><span><i style="background:var(--accent)"></i>این هفته</span>' +
        '<span><i style="background:var(--muted);opacity:.5"></i>هفتهٔ قبل</span></div>';
    }
  }

  /* دو کاشیِ «فروشِ امروز» و «فروشِ دیروز» با درصدِ تغییر — مثلِ اپِ پیشخوان */
  function renderMini() {
    var box = document.getElementById('acc-mini');
    if (!box || !accLast) return;
    var paid = accLast.paid || [];
    var t = new Date(); t.setHours(0, 0, 0, 0);
    var today = daySum(paid, t);
    var yd = new Date(t); yd.setDate(yd.getDate() - 1);
    var yest = daySum(paid, yd);
    var delta = yest ? Math.round((today - yest) / yest * 100) : null;
    var dSub, dCls = '';
    if (delta === null) { dSub = today ? 'اولین فروشِ امروز' : 'هنوز فروشی ثبت نشده'; }
    else if (delta > 0) { dSub = '↑ ' + R.fa(delta) + '٪ بیشتر از دیروز'; dCls = 'up'; }
    else if (delta < 0) { dSub = '↓ ' + R.fa(-delta) + '٪ کمتر از دیروز'; dCls = 'down'; }
    else { dSub = 'هم‌قیمتِ دیروز'; }
    box.innerHTML =
      statTile('wallet', 'فروشِ امروز', R.faG(today) + ' <small>تومان</small>', dSub, dCls) +
      statTile('clock', 'فروشِ دیروز', R.faG(yest) + ' <small>تومان</small>', yest ? '' : 'هنوز فروشی ثبت نشده');
  }

  /* دو کارتِ تاریخِ بالای صفحه: شمسیِ کامل + میلادی */
  function paintAccDates() {
    var d = new Date();
    var j = document.getElementById('acc-date-j'), g = document.getElementById('acc-date-g');
    if (j) j.textContent = d.toLocaleDateString('fa-IR', { day: 'numeric', month: 'long', year: 'numeric' });
    if (g) g.textContent = d.toLocaleDateString('en-GB'); /* مثلِ 01/12/2026 */
  }

  function renderAccounting(j) {
    accLast = j;
    paintAccDates();
    var paid = j.paid || [];
    var now = Date.now();
    var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    var t0 = dayStart.getTime(), t1 = t0 + 86400000;

    /* خلاصهٔ امروز: چهار کاشیِ آیکن‌دار (فروش، سفارش، هزینه، سودِ از ساعتِ ۰ امروز) */
    var todaySum = accSum(paid, t0, t1);
    var expToday = (j.expenses || []).filter(function (e) { return e.at >= t0 && e.at < t1; })
      .reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
    var todayProfit = todaySum.sum - expToday;
    document.getElementById('acc-today').innerHTML =
      statTile('wallet', 'فروشِ امروز', R.faG(todaySum.sum) + ' <small>تومان</small>') +
      statTile('box', 'سفارشِ امروز', R.fa(todaySum.n) + ' <small>سفارش</small>') +
      statTile('truck', 'هزینهٔ امروز', R.faG(expToday) + ' <small>تومان</small>') +
      statTile('gem', 'سودِ امروز', R.faG(todayProfit) + ' <small>تومان</small>',
        todayProfit < 0 ? 'سودِ منفی' : '', todayProfit < 0 ? 'down' : '');

    /* کارت‌هایِ بازه‌ای: امروز / ۷ روز / ۳۰ روز / کلِ ۹۰ روز */
    var cards = [
      ['sparkles', 'امروز', accSum(paid, t0)],
      ['clock', '۷ روزِ اخیر', accSum(paid, now - 7 * 86400000)],
      ['star', '۳۰ روزِ اخیر', accSum(paid, now - 30 * 86400000)],
      ['gem', 'کلِ ۹۰ روز', accSum(paid, 0)]
    ];
    document.getElementById('acc-cards').innerHTML = cards.map(function (c) {
      return statTile(c[0], c[1], R.faG(c[2].sum) + ' <small>تومان</small>', R.fa(c[2].n) + ' سفارش');
    }).join('');

    renderChart();
    renderMini();

    /* هزینه‌ها و سودِ ناخالص (فروشِ ۹۰ روزِ اخیر منهایِ هزینه‌هایِ ثبت‌شده) */
    accPaid = paid;
    accExpenses = j.expenses || [];
    var sumPaid = accSum(paid, 0).sum;
    var sumExp = accExpenses.reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
    var profit = sumPaid - sumExp;
    document.getElementById('acc-profit').innerHTML =
      statTile('wallet', 'فروشِ ۹۰ روز', R.faG(sumPaid) + ' <small>تومان</small>') +
      statTile('trash', 'هزینه‌ها', R.faG(sumExp) + ' <small>تومان</small>') +
      statTile('gem', 'سودِ ناخالص', R.faG(profit) + ' <small>تومان</small>',
        profit >= 0 ? '' : 'زیان', profit >= 0 ? 'up' : 'down');
    renderExpenses();
    R.paintIcons();

    /* انبار: همهٔ محصولات با فروخته‌شده و موجودیِ فعلیِ قابلِ ویرایش */
    var stock = j.stock || [];
    var soldMap = {};
    stock.forEach(function (s) { soldMap[s.id] = s.qty; });
    var stockBox = document.getElementById('acc-stock');
    var prods = (data.products || []).filter(function (p) { return p.status !== 'hidden'; });
    /* محصولِ فروخته‌شده‌ای که دیگر در فهرست نیست هم فقط با شمارش نشان بده */
    Object.keys(soldMap).forEach(function (id) {
      var inList = prods.some(function (p) { return p.id === id; });
      if (!inList) prods.push({ id: id, name: id });
    });
    if (!prods.length) { stockBox.innerHTML = '<p class="hint">هنوز محصولی نساخته‌ای.</p>'; return; }
    /* v64 — جدولِ انبار به کارت‌هایِ لطیف تبدیل شد تا در هر عرضی، حتی گوشی،
       بدونِ اسکرولِ افقی و با چینشِ مرتب جا شود */
    stockBox.innerHTML = '<div class="inv-list">' +
      prods.map(function (p) {
        var canEdit = (data.products || []).some(function (x) { return x.id === p.id; });
        var stockIn = canEdit
          ? '<input type="number" inputmode="numeric" class="acc-stock-in" data-pid="' + R.esc(p.id) + '" value="' + (p.stock !== undefined && p.stock !== null ? R.esc(p.stock) : '') + '" placeholder="—" dir="ltr">'
          : '<span class="hint">—</span>';
        return '<div class="inv-row">' +
          '<div class="inv-name">' + R.esc(p.name || p.id) + '</div>' +
          '<div class="inv-meta">' +
            '<span class="hint">فروخته‌شده: <b>' + R.fa(soldMap[p.id] || 0) + '</b></span>' +
            '<span class="hint">موجودیِ فعلی: ' + stockIn + '</span>' +
          '</div></div>';
      }).join('') + '</div>' +
      '<p class="hint">موجودی را که بنویسی، با دکمهٔ «انتشار» در products.json ذخیره می‌شود.</p>';
  }

  /* اعدادِ فارسی/عربیِ فرم را به لاتین تبدیل کن تا محاسبه درست باشد */
  function toEn(s) {
    return String(s == null ? '' : s)
      .replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); })
      .replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); });
  }

  function expMsg(t, ok) {
    var m = document.getElementById('exp-msg');
    if (!m) return;
    m.textContent = t; m.style.display = '';
    m.style.color = ok ? 'var(--ok, #2e9e6b)' : '#e8536f';
  }

  function renderExpenses() {
    var box = document.getElementById('exp-list');
    if (!box) return;
    if (!accExpenses.length) { box.innerHTML = '<p class="hint">هنوز هزینه‌ای ثبت نشده.</p>'; return; }
    /* v64 — هزینه‌ها هم مثل انبار: کارت‌هایِ ردیفی، بدونِ اسکرولِ افقی */
    box.innerHTML = '<div class="inv-list">' +
      accExpenses.map(function (e, i) {
        return '<div class="inv-row">' +
          '<div class="inv-name">' + R.esc(e.label) + '</div>' +
          '<div class="inv-meta">' +
            '<span>' + R.faG(e.amount) + ' <span class="hint">تومان</span></span>' +
            '<span class="hint">' + (e.at ? new Date(e.at).toLocaleDateString('fa-IR') : '') + '</span>' +
            '<button class="mini-btn" data-expdel="' + i + '" title="حذف"><i data-ic="trash"></i></button>' +
          '</div></div>';
      }).join('') + '</div>';
    R.paintIcons();
  }

  /* خروجیِ CSV که اکسل مستقیم باز می‌کند (BOM برایِ فارسیِ درست) */
  function downloadCsv(name, rows) {
    var csv = '\uFEFF' + rows.map(function (r) {
      return r.map(function (c) {
        c = String(c == null ? '' : c);
        return (c.indexOf('"') > -1 || c.indexOf(',') > -1 || c.indexOf('\n') > -1 || c.indexOf('\r') > -1)
          ? '"' + c.replace(/"/g, '""') + '"' : c;
      }).join(',');
    }).join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  function exportSalesCsv() {
    var rows = [['کدِ سفارش', 'تاریخِ پرداخت', 'مبلغ (تومان)', 'اقلام']];
    var any = false;
    (accPaid || []).forEach(function (p) {
      any = true;
      var o = findOrder(p.code);
      var items = o ? (o.items || []).map(function (it) { return it.name + ' × ' + it.qty; }).join(' | ') : '—';
      rows.push([p.code, p.paidAt ? new Date(p.paidAt).toLocaleDateString('fa-IR') : '—', p.amount, items]);
    });
    if (!any) {
      var m = document.getElementById('acc-msg');
      if (m) { m.textContent = 'هنوز فروشِ تأییدشده‌ای برایِ خروجی نیست.'; m.style.display = ''; m.style.color = '#e8536f'; }
      return;
    }
    downloadCsv('nina-sales-' + new Date().toISOString().slice(0, 10) + '.csv', rows);
  }

  function exportExpensesCsv() {
    var rows = [['عنوان', 'مبلغ (تومان)', 'تاریخ']];
    accExpenses.forEach(function (e) {
      rows.push([e.label, e.amount, e.at ? new Date(e.at).toLocaleDateString('fa-IR') : '—']);
    });
    downloadCsv('nina-expenses-' + new Date().toISOString().slice(0, 10) + '.csv', rows);
  }


  function findOrder(code) {
    return (data.orders || []).filter(function (o) { return o.code === code; })[0] || null;
  }

  /* خواندنِ کدِ سفارشِ مشتری و پیش‌نمایش */
  function decodeOrder() {
    var m = document.getElementById('o-decode-msg');
    var box = document.getElementById('o-preview');
    decodedOrder = null;
    box.style.display = 'none';
    function say(t, ok) { m.textContent = t; m.style.display = ''; m.style.color = ok ? 'var(--ok, #2e9e6b)' : '#e8536f'; }
    try {
      var o = Pay.decodePayload(get('o-payload'));
      if (findOrder(o.code)) { say('این سفارش (' + R.fa(o.code) + ') قبلاً ثبت شده — در فهرستِ پایین است.', false); return; }
      decodedOrder = o;
      var lines = (o.items || []).map(function (it) {
        return '<div class="opv-line"><b>' + R.esc(it.name) + '</b>' +
          (it.size ? ' · سایزِ ' + R.esc(it.size) : '') + (it.color ? ' · ' + R.esc(it.color) : '') +
          ' — ' + R.fa(it.qty) + ' عدد</div>';
      }).join('');
      var b = o.buyer || {};
      box.innerHTML =
        '<div class="opv">' +
          '<div class="opv-head">سفارشِ <b>' + R.esc(o.code) + '</b> — مبلغِ انتظارِداشته: <b>' + R.faG(o.pricing && o.pricing.payAmount) + ' تومان</b></div>' +
          lines +
          '<div class="opv-pii"><b>خریدار:</b> ' + R.esc(b.name || '—') + ' · ' + R.esc(b.phone || '—') + '<br>' +
          '<b>نشانی:</b> ' + R.esc((b.city || '') + '، ' + (b.address || '—')) +
          (b.note ? '<br><b>یادداشت:</b> ' + R.esc(b.note) : '') + '</div>' +
          '<p class="hint">اطلاعاتِ خریدار فقط همین‌جا می‌ماند؛ در ریپو منتشر نمی‌شود.</p>' +
          '<button class="btn btn-primary btn-sm" id="registerOrder"><i data-ic="save"></i> ثبتِ سفارش</button>' +
        '</div>';
      box.style.display = '';
      say('سفارش خوانده شد — بررسی کن و ثبت کن.', true);
      R.paintIcons();
      document.getElementById('registerOrder').addEventListener('click', registerDecoded);
    } catch (e) {
      say('خواندن نشد: ' + e.message, false);
    }
  }

  function registerDecoded() {
    if (!decodedOrder) return;
    var o = decodedOrder;
    var p = piiLoad();
    p[o.code] = { buyer: o.buyer || {}, payload: Pay.encodePayload(o), registered: Date.now() };
    piiSave(p);
    /* نسخهٔ عمومی: بدونِ هیچ اطلاعاتِ خریدار */
    data.orders.push({
      code: o.code,
      created: o.created,
      expiresAt: o.expiresAt,
      items: o.items,
      pricing: o.pricing,
      status: 'sent',
      note: '',
      tracking: '',
      stockDone: false,
      updated: Date.now()
    });
    decodedOrder = null;
    document.getElementById('o-preview').style.display = 'none';
    set('o-payload', '');
    document.getElementById('o-decode-msg').style.display = 'none';
    saveLocal(); markDirty('orders');
    renderOrders();
    msg('pubMsg', 'سفارشِ ' + R.fa(o.code) + ' ثبت شد. برای رسیدنِ وضعیت به مشتری، «انتشار» را بزن.', true);
  }

  /* اعمالِ وضعیت/یادداشت: تأییدِ پرداخت موجودی را کم می‌کند و فایلِ وضعیت را می‌سازد */
  /* ---------- v64 — گزارشِ فروش ----------
     بر اساسِ سفارش‌هایِ پرداخت‌شده (تأییدشده و ارسال‌شده)؛
     «۷ روزِ گذشته» و «۳۰ روزِ گذشته»، بر اساسِ زمانِ تأییدِ پرداخت. */
  function renderRevenue() {
    var box = document.getElementById('orders-revenue');
    if (!box) return;
    var now = Date.now();
    var sum = function (from) {
      var t = 0, n = 0;
      (data.orders || []).forEach(function (o) {
        if (o.status !== 'paid' && o.status !== 'shipped') return;
        var at = o.paidAt || o.updated || o.created || 0;
        if (at >= from) { t += (o.pricing && o.pricing.payAmount) || 0; n++; }
      });
      return { t: t, n: n };
    };
    var w = sum(now - 7 * 86400000), m = sum(now - 30 * 86400000);
    box.innerHTML = 'فروشِ ۷ روزِ گذشته: <b>' + R.faG(w.t) + ' تومان</b> (' + R.fa(w.n) + ' سفارش) · ' +
      '۳۰ روزِ گذشته: <b>' + R.faG(m.t) + ' تومان</b> (' + R.fa(m.n) + ' سفارش)';
  }

  /* ---------- v64 — خروجیِ اکسلِ سفارش‌ها ----------
     همان نمایِ فعلی (تب، جستجو، مرتب‌سازی) به CSV با BOM؛ سازگار با اکسلِ فارسی.
     مقادیری که با = یا + شروع می‌شوند با ' ایمن می‌شوند تا فرمولِ خطرناک اجرا نشود. */
  function csvCell(v) {
    var s = (v == null ? '' : String(v));
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function exportOrdersCsv() {
    var pii = piiLoad();
    var list = filteredOrders(pii);
    if (!list.length) { msg('pubMsg', 'در این نما سفارشی نیست.', false); return; }
    var rows = [['کدِ سفارش', 'زمانِ ثبت', 'وضعیت', 'کالاها', 'مبلغِ پرداخت (تومان)', 'خریدار', 'شماره', 'شهر', 'نشانی', 'کدِ رهگیری', 'یادداشت']];
    list.forEach(function (o) {
      var p = (pii[o.code] && pii[o.code].buyer) || {};
      rows.push([
        o.code || '',
        new Date(o.created || 0).toLocaleString('fa-IR'),
        ORDER_STATUS[o.status] || o.status || '',
        (o.items || []).map(function (it) { return it.name + (it.size ? ' (' + it.size + ')' : '') + ' ×' + it.qty; }).join(' | '),
        (o.pricing && o.pricing.payAmount) || 0,
        p.name || '', p.phone || '', p.city || '', p.address || '',
        o.tracking || '', o.note || ''
      ]);
    });
    var csv = '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'orders-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    msg('pubMsg', 'خروجیِ ' + R.fa(list.length) + ' سفارش دانلود شد.', true);
  }

  /* ---------- v64 — فاکتور و برچسبِ پستی ----------
     یک برگهٔ تمیزِ فارسی که در مرورگر باز می‌شود؛ از منویِ چاپِ مرورگر
     (گوشی یا کامپیوتر) «ذخیره به‌صورت PDF» یا چاپِ کاغذی. */
  function openOrderDoc(o, kind) {
    if (!o) return;
    var pii = piiLoad();
    var p = (pii[o.code] && pii[o.code].buyer) || {};
    var st = ORDER_STATUS[o.status] || o.status || '';
    var rows = (o.items || []).map(function (it) {
      return '<tr><td>' + R.esc(it.name) + (it.size ? ' — سایزِ ' + R.esc(it.size) : '') + '</td><td style="text-align:center">' + R.fa(it.qty) + '</td></tr>';
    }).join('');
    var pay = (o.pricing && o.pricing.payAmount) || 0;
    var d = new Date(o.created || Date.now());
    var head = '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #d81b60;padding-bottom:10px;margin-bottom:14px">' +
      '<div style="font-size:22px;font-weight:800;color:#d81b60">پلِ بانویی</div>' +
      '<div style="text-align:left;font-size:13px;line-height:1.9">' + (kind === 'label' ? 'برچسبِ مرسولهٔ پست' : 'فاکتورِ فروش') +
      '<br>سفارش: <b>' + R.esc(o.code) + '</b><br>تاریخ: ' + d.toLocaleDateString('fa-IR') + ' — وضعیت: ' + st + '</div></div>';
    var body;
    if (kind === 'label') {
      body = '<div style="border:2px dashed #d81b60;border-radius:12px;padding:16px;font-size:16px;line-height:2.2">' +
        '<div><b>گیرنده:</b> ' + R.esc(p.name || '—') + '</div>' +
        '<div><b>تلفن:</b> ' + R.esc(p.phone || '—') + '</div>' +
        '<div><b>نشانی:</b> ' + R.esc(p.city || '') + '، ' + R.esc(p.address || '—') + '</div>' +
        '<div><b>کدِ مرسوله:</b> ' + R.esc(o.code) + (o.tracking ? ' — رهگیری: ' + R.esc(o.tracking) : '') + '</div>' +
        '</div><p class="hint" style="margin-top:10px">کالاهای داخلِ بسته: ' + R.esc((o.items || []).map(function (it) { return it.name + ' ×' + it.qty; }).join('، ')) + '</p>';
    } else {
      body = '<table style="width:100%;border-collapse:collapse;font-size:14px">' +
        '<tr style="background:#fce4ec"><th style="text-align:right;padding:8px;border:1px solid #f0c8d4">کالا</th><th style="padding:8px;border:1px solid #f0c8d4">تعداد</th></tr>' +
        rows + '</table>' +
        '<p style="text-align:left;font-size:16px;margin-top:12px">مبلغِ قابلِ پرداخت: <b>' + R.faG(pay) + ' تومان</b></p>' +
        (o.note ? '<p class="hint">یادداشت: ' + R.esc(o.note) + '</p>' : '') +
        (o.tracking ? '<p class="hint">کدِ رهگیری: ' + R.esc(o.tracking) + '</p>' : '');
    }
    var html = '<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + (kind === 'label' ? 'برچسبِ پستی' : 'فاکتور') + ' ' + R.esc(o.code) + '</title>' +
      '<style>body{font-family:Vazirmatn,Tahoma,sans-serif;max-width:720px;margin:24px auto;padding:0 16px;color:#1a1a1a;background:#fff}</style>' +
      '</head><body>' + head + body +
      '<script>window.onload=function(){setTimeout(function(){window.print()},500)}<\/script>' +
      '</body></html>';
    var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    var w = window.open(URL.createObjectURL(blob), '_blank');
    if (!w) msg('pubMsg', 'مرورگر برگهٔ جدید را باز نکرد؛ اجازهٔ پنجرهٔ باز (Pop-up) را بده.', false);
  }

  /* ---------- v64 — اعلانِ پیامکیِ مدیر: خواندن/ذخیرهٔ تنظیم ---------- */
  function loadNotifyCfg() {
    var tk = adminToken();
    if (!tk || !window.NinaAPI || !window.NinaAPI.adminNotifyGet) return;
    window.NinaAPI.adminNotifyGet(tk).then(function (r) {
      var c = (r && r.settings) || {};
      document.getElementById('notifyOn').checked = !!c.on;
      document.getElementById('notifyOff').checked = !c.on;
      document.getElementById('notifyPhone').value = c.phone || '';
    }).catch(function () { /* ساکت؛ تنظیمِ اختیاری است */ });
  }
  function saveNotifyCfg() {
    var tk = adminToken();
    var m = document.getElementById('notifyMsg');
    if (!tk || !window.NinaAPI || !window.NinaAPI.adminNotifySet) {
      msg('notifyMsg', 'اول توکنِ مدیر را در بالا ذخیره کن.', false); return;
    }
    var on = document.getElementById('notifyOn').checked;
    var phone = document.getElementById('notifyPhone').value.trim();
    window.NinaAPI.adminNotifySet(tk, { on: on, phone: on ? phone : '' }).then(function (r) {
      msg('notifyMsg', on ? 'اعلانِ پیامکی روشن شد؛ از این پس هر سفارشِ تازه و پرداختِ تأییدشده پیامک می‌آید.' : 'اعلانِ پیامکی خاموش شد.', true);
      if (on) loadNotifyCfg();
    }).catch(function (e) {
      msg('notifyMsg', ((e && e.message) || 'ذخیره نشد'), false);
    });
  }

  function applyOrder(code) {
    var o = findOrder(code);
    if (!o) return;
    var sel = document.getElementById('st-' + code);
    var note = document.getElementById('nt-' + code);
    var tk = document.getElementById('tk-' + code);
    var st = sel ? sel.value : o.status;
    o.status = st;
    o.note = note ? note.value.trim() : o.note;
    o.tracking = tk ? tk.value.trim() : (o.tracking || '');
    o.updated = Date.now();
    /* v63 — سفارشی که به «ارسال شد» رسید، همهٔ مراحلش تمام است؛ خودکار
       بایگانی می‌شود تا صفحهٔ سفارش‌ها شلوغ نماند. در تبِ بایگانی با
       جستجو پیدا می‌شود و «بازگردانی» دارد. */
    var autoArch = false;
    if (st === 'shipped' && !o.archived) { o.archived = true; autoArch = true; }

    /* کسرِ موجودی: فقط یک‌بار، در گذرِ سفارش به «تأیید شد» یا «ارسال شد» */
    if ((st === 'paid' || st === 'shipped') && !o.stockDone) {
      var changed = false;
      (o.items || []).forEach(function (it) {
        var prod = (data.products || []).filter(function (x) { return x.id === it.id; })[0];
        if (prod && prod.stock !== undefined && prod.stock !== '') {
          prod.stock = Math.max(0, Number(prod.stock) - Number(it.qty));
          changed = true;
        }
      });
      o.stockDone = true;
      if (changed) markDirty('products');
    }

    saveLocal(); markDirty('orders');
    renderOrders();
    /* سرور هم همین وضعیت را بگیرد؛ صفحهٔ پرداختِ مشتری وضعیت را از D1 می‌خواند */
    if (window.NinaAPI) {
      var tk = adminToken();
      if (tk) {
        window.NinaAPI.adminPatch(tk, code, { status: st, note: o.note, tracking: o.tracking, archived: o.archived ? 1 : 0 })
          .catch(function () {
            msg('pubMsg', 'وضعیت رویِ سرور ذخیره نشد؛ بعداً «هم‌گام‌سازی با سرور» را بزن.', false);
          });
      }
    }
    msg('pubMsg', 'وضعیتِ ' + R.fa(code) + ' شد: «' + ORDER_STATUS[st] + '».' + (autoArch ? ' چون همهٔ مراحلش تمام شد، خودکار به بایگانی هم رفت.' : '') + ' مشتری همان را در صفحهٔ پرداخت می‌بیند (منبعِ حقیقت D1 است).', true);
  }

  /* v63 — بایگانی/بازگردانیِ یک سفارش: رویِ خودِ سفارش در D1 ذخیره
     می‌شود تا همهٔ مدیرها همان را ببینند */
  function toggleOrderArch(code) {
    var o = findOrder(code);
    if (!o) return;
    o.archived = !o.archived;
    o.updated = Date.now();
    saveLocal(); renderOrders();
    var tk = adminToken();
    if (window.NinaAPI && tk) {
      window.NinaAPI.adminPatch(tk, code, { archived: o.archived ? 1 : 0 })
        .catch(function () { msg('pubMsg', 'بایگانی رویِ سرور ذخیره نشد؛ دوباره تلاش می‌شود.', false); });
    }
    msg('pubMsg', o.archived ? 'سفارش به بایگانی رفت.' : 'سفارش از بایگانی برگشت.', true);
  }

  /* v63 — نوارِ ابزارِ سفارش‌ها: تبِ فعال/بایگانی، جستجو، مرتب‌سازی */
  /* v68 — جزئیاتِ مبلغِ سفارش: لمسِ مبلغ، تفکیکِ کالا/ارسال/بسته‌بندی/کدِ یکتا را باز و بسته می‌کند */
  function toggleOrderPrice(code, btn) {
    var o = (data.orders || []).find(function (x) { return x && x.code === code; });
    if (!o) return;
    var card = btn.closest('.order-item');
    if (!card) return;
    var old = card.querySelector('.oi-price');
    if (old) { old.remove(); return; }
    var pr = o.pricing || {};
    var rows = [['کالاها', pr.itemsTotal || 0]];
    if (Number(pr.shipping) > 0) rows.push(['هزینهٔ ارسال (علی‌الحساب)', pr.shipping]);
    if (Number(pr.packaging) > 0) rows.push(['بسته‌بندی', pr.packaging]);
    if (Number(pr.offset) > 0) rows.push(['کدِ یکتا (شناساییِ واریزی)', pr.offset]);
    var html = '<div class="oi-price">' +
      rows.map(function (r) { return '<div class="sum-row"><span>' + r[0] + '</span><b>' + R.faG(r[1]) + ' تومان</b></div>'; }).join('') +
      '<div class="sum-row total"><span>مبلغِ قابلِ پرداخت</span><b>' + R.faG(pr.payAmount) + ' تومان</b></div>' +
      '</div>';
    var head = btn.closest('.oi-head');
    (head || btn).insertAdjacentHTML('afterend', html);
  }

  function bindOrderToolbar() {
    var box = document.getElementById('ordersList');
    if (!box) return;
    box.querySelectorAll('[data-price]').forEach(function (b) {
      b.addEventListener('click', function () { toggleOrderPrice(b.getAttribute('data-price'), b); });
    });
    box.querySelectorAll('[data-ordtab]').forEach(function (b) {
      b.addEventListener('click', function () {
        ordArchived = b.getAttribute('data-ordtab') === 'arch';
        renderOrders();
      });
    });
    var s = document.getElementById('ordSort');
    if (s) s.addEventListener('change', function () { ordSort = s.value; renderOrders(); });
    var csv = document.getElementById('ordCsv');
    if (csv) csv.addEventListener('click', exportOrdersCsv);
    var q = document.getElementById('ordSearch');
    if (q) {
      var t = null;
      q.addEventListener('input', function () {
        clearTimeout(t);
        t = setTimeout(function () {
          ordQuery = q.value;
          var pos = q.selectionStart;
          renderOrders();
          var q2 = document.getElementById('ordSearch');
          if (q2) { q2.focus(); q2.setSelectionRange(pos, pos); }
        }, 250);
      });
    }
  }

  var ordFilter = 'all'; /* تبِ فعالِ سفارش‌ها: همه یا یک وضعیت */

  /* v63 — بایگانی، جستجو و مرتب‌سازیِ سفارش‌ها */
  var ordArchived = false; /* نمایِ فعلی: سفارش‌هایِ فعال یا بایگانی */
  var ordQuery = '';
  var ordSort = 'new';     /* new | old | exp */

  function orderMatches(o, pii) {
    if (!ordQuery) return true;
    var q = ordQuery.trim().toLowerCase();
    if (!q) return true;
    var p = (pii[o.code] && pii[o.code].buyer) || {};
    var hay = [o.code || '', (o.items || []).map(function (it) { return it.name; }).join(' '),
      p.name || '', p.phone || '', p.city || ''].join(' ').toLowerCase();
    return hay.indexOf(q) > -1;
  }

  /* v64 — لیستِ فیلترشده و مرتب‌شدهٔ نمایِ فعلی؛ هم برایِ نمایش، هم برایِ خروجیِ اکسل */
  function filteredOrders(pii) {
    var list = (data.orders || []).filter(function (o) { return !!o.archived === ordArchived; });
    if (ordFilter !== 'all') list = list.filter(function (o) { return o.status === ordFilter; });
    if (ordQuery) list = list.filter(function (o) { return orderMatches(o, pii); });
    return list.slice().sort(function (a, b) {
      if (ordSort === 'old') return (a.created || 0) - (b.created || 0);
      if (ordSort === 'exp') return ((b.pricing && b.pricing.payAmount) || 0) - ((a.pricing && a.pricing.payAmount) || 0);
      return (b.created || 0) - (a.created || 0);
    });
  }

  /* چهار کاشیِ شمارندهٔ بالای لیستِ سفارش‌ها — بایگانی‌شده‌ها حساب نمی‌شوند */
  function renderOrderCounts() {
    var box = document.getElementById('orders-counts');
    if (!box) return;
    var os = (data.orders || []).filter(function (o) { return !o.archived; });
    renderRevenue();
    var t0 = new Date(); t0.setHours(0, 0, 0, 0);
    var today = os.filter(function (o) { return o.created >= t0.getTime(); }).length;
    var by = function (st) { return os.filter(function (o) { return o.status === st; }).length; };
    var pending = by('sent');
    box.innerHTML =
      statTile('sparkles', 'سفارشِ امروز', R.fa(today) + ' <small>سفارش</small>') +
      statTile('clock', 'در انتظارِ بررسی', R.fa(pending) + ' <small>سفارش</small>', pending ? 'نیاز به تأیید' : '', pending ? 'down' : '') +
      statTile('check', 'تأییدشده', R.fa(by('paid')) + ' <small>سفارش</small>') +
      statTile('truck', 'ارسال‌شده', R.fa(by('shipped')) + ' <small>سفارش</small>');
  }

  function renderOrders() {
    var box = document.getElementById('ordersList');
    if (!box) return;
    renderOrderCounts();
    var pii = piiLoad();
    /* v64 — فقط سفارش‌هایِ همین نما (فعال یا بایگانی)، همیشه مرتب بر اساس
       تاریخِ ثبت: جدیدترین بالا؛ جستجو و مرتب‌سازی هم کار می‌کند. */
    var list = filteredOrders(pii);
    var toolbar =
      '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px 0;">' +
        '<button class="btn btn-sm' + (!ordArchived ? ' btn-primary' : '') + '" data-ordtab="active">فعال</button>' +
        '<button class="btn btn-sm' + (ordArchived ? ' btn-primary' : '') + '" data-ordtab="arch">بایگانی</button>' +
        '<input id="ordSearch" type="search" placeholder="جستجو: کدِ سفارش، نام، شماره، کالا…" value="' + R.esc(ordQuery) + '" style="flex:1;min-width:160px;padding:8px 12px;border:1px solid var(--line,#e5d5dc);border-radius:10px;">' +
        '<select id="ordSort" style="padding:8px 10px;border:1px solid var(--line,#e5d5dc);border-radius:10px;">' +
          '<option value="new"' + (ordSort === 'new' ? ' selected' : '') + '>جدیدترین</option>' +
          '<option value="old"' + (ordSort === 'old' ? ' selected' : '') + '>قدیمی‌ترین</option>' +
          '<option value="exp"' + (ordSort === 'exp' ? ' selected' : '') + '>گران‌ترین</option>' +
        '</select>' +
        '<button class="btn btn-sm" id="ordCsv" title="همان چیزی که در این نما می‌بینی، به‌صورتِ فایلِ اکسل">خروجیِ اکسل</button>' +
      '</div>';
    if (!list.length) {
      box.innerHTML = toolbar + '<p class="hint">' + (ordArchived ? 'بایگانی خالی است.' : 'سفارشی در این نما نیست.') + '</p>';
      bindOrderToolbar();
      return;
    }
    var opts = Object.keys(ORDER_STATUS).map(function (k) {
      return '<option value="' + k + '">' + ORDER_STATUS[k] + '</option>';
    }).join('');
    box.innerHTML = toolbar + list.map(function (o) {
      var p = (pii[o.code] && pii[o.code].buyer) || {};
      var lines = (o.items || []).map(function (it) {
        return R.esc(it.name) + (it.size ? ' (' + R.esc(it.size) + ')' : '') + ' ×' + R.fa(it.qty);
      }).join('، ');
      /* v64 — سفارشِ بیش از یک روز بدونِ پرداخت: برچسبِ نارنجی */
      var staleUnpaid = (o.status === 'created' && (Date.now() - (o.created || 0)) > 86400000);
      /* v64 — شمارهٔ خریدار قابلِ لمس: تماس و پیامک از خودِ گوشی */
      var phoneLinks = p.phone
        ? '<a href="tel:' + R.esc(p.phone) + '" style="color:inherit">' + R.esc(p.phone) + '</a> · ' +
          '<a href="sms:' + R.esc(p.phone) + '" style="color:inherit">پیامک</a>'
        : '';
      return '<div class="order-item' + (o.status === 'sent' ? ' needs-review' : '') + '">' +
        '<div class="oi-head"><b>' + R.esc(o.code) + '</b>' +
          '<span class="oi-amount" data-price="' + R.esc(o.code) + '" title="جزئیاتِ مبلغ">' + R.faG(o.pricing && o.pricing.payAmount) + ' تومان</span>' +
          '<span class="oi-date">' + R.fa(new Date(o.created).toLocaleDateString('fa-IR')) + '</span></div>' +
        (staleUnpaid ? '<p><span style="background:#fff3e0;border:1px solid #e8c48a;color:#8a5a00;border-radius:999px;padding:2px 10px;font-size:12px">⏰ بیش از یک روز بدونِ پرداخت — تماس بگیر یا یادآوری کن</span></p>' : '') +
        '<div class="oi-items">' + lines + '</div>' +
        (o.paidVia === 'sms' ? '<p><span class="chip-sms">تأییدِ خودکارِ پیامکی</span></p>' : '') +
        (o.receiptText ? '<p class="hint"><b>متنِ رسیدِ مشتری:</b> ' + R.esc(o.receiptText) + '</p>' : '') +
        (o.receiptImg ? '<p class="hint"><b>عکسِ رسیدِ مشتری:</b><br><img class="receipt-img" src="' + o.receiptImg + '" alt="رسیدِ پرداخت"></p>' : '') +
        (p.name ? '<div class="oi-pii"><b>خریدار:</b> ' + R.esc(p.name) + ' · ' + phoneLinks +
          '<br><b>نشانی:</b> ' + R.esc(((p.city || '') + '، ' + (p.address || '')).replace(/^، /, '')) + '</div>' : '') +
        '<div class="oi-actions">' +
          '<select id="st-' + R.esc(o.code) + '">' + opts + '</select>' +
          '<input id="nt-' + R.esc(o.code) + '" placeholder="یادداشت برایِ مشتری (اختیاری)">' +
          '<button class="btn btn-primary btn-sm" data-apply="' + R.esc(o.code) + '">اعمال</button>' +
          '<button class="btn btn-sm" data-arch="' + R.esc(o.code) + '">' + (ordArchived ? 'بازگردانی' : 'بایگانی') + '</button>' +
          '<button class="btn btn-sm" data-doc="invoice" data-code="' + R.esc(o.code) + '">فاکتور</button>' +
          '<button class="btn btn-sm" data-doc="label" data-code="' + R.esc(o.code) + '">برچسبِ پستی</button>' +
        '</div>' +
        '<div class="oi-actions">' +
          '<input id="tk-' + R.esc(o.code) + '" class="oi-track" placeholder="کدِ رهگیریِ مرسولهٔ پست (اختیاری)" value="' + R.esc(o.tracking || '') + '">' +
        '</div>' +
        (o.note ? '<p class="hint">یادداشتِ فعلی: ' + R.esc(o.note) + '</p>' : '') +
        (o.tracking ? '<p class="hint">رهگیریِ فعلی: ' + R.esc(o.tracking) + '</p>' : '') +
      '</div>';
    }).join('');
    box.querySelectorAll('[data-apply]').forEach(function (b) {
      b.addEventListener('click', function () { applyOrder(b.getAttribute('data-apply')); });
    });
    box.querySelectorAll('[data-arch]').forEach(function (b) {
      b.addEventListener('click', function () { toggleOrderArch(b.getAttribute('data-arch')); });
    });
    box.querySelectorAll('[data-doc]').forEach(function (b) {
      b.addEventListener('click', function () {
        openOrderDoc(findOrder(b.getAttribute('data-code')), b.getAttribute('data-doc'));
      });
    });
    bindOrderToolbar();
    /* انتخابگرِ وضعیت رویِ وضعیتِ فعلی بنشیند */
    list.forEach(function (o) {
      var sel = document.getElementById('st-' + o.code);
      if (sel) sel.value = o.status;
    });
    R.paintIcons();
  }

  /* فایل‌هایِ وضعیتِ عمومی: با هر انتشارِ سفارش‌ها، هم‌گامِ orders.json می‌شوند */
  function buildStatusFiles() {
    return (data.orders || []).map(function (o) {
      return {
        path: statusFilePath(o.code),
        text: JSON.stringify({ code: o.code, status: o.status, note: o.note || '', tracking: o.tracking || '', updated: o.updated || o.created }, null, 2) + '\n'
      };
    });
  }

  /* ---------- پشتیبان ---------- */
  function exportJSON() {
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'roya-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function importJSON(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var d = JSON.parse(fr.result);
        if (!d || !d.site || !d.products) throw new Error('ساختارِ فایل درست نیست');
        data = d;
        if (!Array.isArray(data.categories)) data.categories = [];
        if (!Array.isArray(data.orders)) data.orders = [];
        saveLocal(); fillSiteForm(); renderProducts(); renderTestimonials(); renderPosts(); renderFaq(); renderCategories();
        /* دادهٔ درون‌ریزی‌شده جای دادهٔ فعلی را می‌گیرد؛ تا منتشر نشود، باید «کثیف» شمرده شود */
        Object.keys(FILES).forEach(function (k) { if (k !== 'sitemap') markDirty(k); });
        msg('backupMsg', 'درون‌ریزی شد. برای اعمال در سایت، منتشر کن.', true);
      } catch (e) {
        msg('backupMsg', 'خطا: ' + e.message, false);
      }
    };
    fr.readAsText(file);
  }

  /* ---------- تصویرِ اشتراکِ اختصاصیِ هر محصول (og) ----------
     با هر انتشار، برایِ هر محصولی که عکس دارد یک og ۱۲۰۰×۶۳۰ ساخته می‌شود:
     عکسِ محصول + نامِ برند + نامِ محصول + قیمت، تا پیش‌نمایشِ واتساپ و تلگرام زیبا باشد. */
  function productImageB64(p) {
    var up = pendingUploads.filter(function (u) { return u.path === p.image; })[0];
    if (up) return Promise.resolve(up.base64);
    return fetch('../' + p.image).then(function (r) { return r.blob(); }).then(function (b) {
      return new Promise(function (resolve) {
        var fr = new FileReader();
        fr.onload = function () { resolve(String(fr.result).split(',')[1]); };
        fr.onerror = function () { resolve(''); };
        fr.readAsDataURL(b);
      });
    }).catch(function () { return ''; });
  }

  function makeOg(p) {
    return productImageB64(p).then(function (b64) {
      var W = 1200, H = 630;
      var cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      var ctx = cv.getContext('2d');
      var c1 = (p.cover && p.cover[0]) || '#f8c8d8', c2 = (p.cover && p.cover[1]) || '#fde8ef';
      var g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, c1); g.addColorStop(1, c2);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      function overlay() {
        var fade = ctx.createLinearGradient(0, H * 0.42, 0, H);
        fade.addColorStop(0, 'rgba(255,255,255,0)');
        fade.addColorStop(1, 'rgba(255,255,255,0.94)');
        ctx.fillStyle = fade;
        ctx.fillRect(0, H * 0.42, W, H * 0.58);
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(120,60,90,.8)';
        ctx.font = '500 30px Vazirmatn, sans-serif';
        ctx.fillText((data.site && data.site.name) || 'بانویی', W - 48, 64);
        ctx.fillStyle = '#3d2430';
        ctx.font = '700 56px Vazirmatn, sans-serif';
        ctx.fillText(p.name || '', W - 48, H - 116);
        ctx.fillStyle = '#a14868';
        ctx.font = '600 40px Vazirmatn, sans-serif';
        ctx.fillText(R.faPrice(p.price) + ' تومان', W - 48, H - 50);
        return cv.toDataURL('image/jpeg', 0.85).split(',')[1];
      }
      if (!b64) return overlay();
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () {
          var s = Math.max(W / img.width, H / img.height);
          ctx.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
          resolve(overlay());
        };
        img.onerror = function () { resolve(overlay()); };
        img.src = 'data:image/jpeg;base64,' + b64;
      });
    });
  }

  function generateOgs(onlyPid) {
    var list = (data.products || []).filter(function (p) { return p.image && p.status !== 'hidden'; });
    if (onlyPid) list = list.filter(function (p) { return p.id === onlyPid; });
    if (!list.length || !document.fonts) return Promise.resolve();
    return Promise.all([
      document.fonts.load('700 56px Vazirmatn'),
      document.fonts.load('600 40px Vazirmatn'),
      document.fonts.load('500 30px Vazirmatn')
    ]).catch(function () {}).then(function () {
      return list.reduce(function (chain, p) {
        return chain.then(function () {
          return makeOg(p).then(function (b64) {
            var path = 'assets/og/' + p.id + '.jpg';
            var ex = pendingUploads.filter(function (u) { return u.path === path; })[0];
            if (ex) ex.base64 = b64;
            else pendingUploads.push({ path: path, base64: b64, key: 'products' });
            saveUploads();
          });
        });
      }, Promise.resolve());
    });
  }

  /* ---------- انتشار ---------- */
  var K_LOG = 'nina_v1_publog';

  /* تاریخِ شمسی + ساعت، برایِ گزارشِ ارسال */
  function jalaliStr(ts) {
    var d = new Date(ts);
    var gy = d.getFullYear(), gm = d.getMonth() + 1, gd = d.getDate();
    var g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    var jy = (gy <= 1600) ? 0 : 979;
    gy -= (gy <= 1600) ? 621 : 1600;
    var gy2 = (gm > 2) ? (gy + 1) : gy;
    var days = (365 * gy) + parseInt((gy2 + 3) / 4, 10) - parseInt((gy2 + 99) / 100, 10) +
      parseInt((gy2 + 399) / 400, 10) - 80 + gd + g_d_m[gm - 1];
    jy += 33 * parseInt(days / 12053, 10);
    days %= 12053;
    jy += 4 * parseInt(days / 1461, 10);
    days %= 1461;
    if (days > 365) { jy += parseInt((days - 1) / 365, 10); days = (days - 1) % 365; }
    var jm = (days < 186) ? 1 + parseInt(days / 31, 10) : 7 + parseInt((days - 186) / 30, 10);
    var jd = 1 + ((days < 186) ? (days % 31) : ((days - 186) % 30));
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return R.fa(jy + '/' + p(jm) + '/' + p(jd)) + ' — ' + R.fa(p(d.getHours()) + ':' + p(d.getMinutes()));
  }

  /* خطایِ گیت‌هاب به زبانِ آدمیزاد */
  function ghErrText(e) {
    var m = (e && e.message) || String(e);
    var st = e && e.ghStatus;
    var extra = (e && e.bodyMsg) ? ' (پیامِ گیت‌هاب: ' + e.bodyMsg + ')' : '';
    /* پاسخِ HTTP آمد ولی از گیت‌هاب نبود: وسطِ راه دستکاری/جواب شده */
    if (st && e.fromGithub === false)
      return 'پاسخِ ' + st + ' از گیت‌هاب نیامده — چیزی در مسیرِ شبکهٔ شما (فیلترشکن، اپراتور یا قطعیِ موقت) به‌جای گیت‌هاب جواب می‌دهد. یک‌بار با فیلترشکن و یک‌بار بدونِ آن امتحان کن، بعد دوباره «انتشار» را بزن. توکن و اطلاعاتِ ورود درست‌اند؛ مشکل از مسیرِ شبکه است.';
    if (st === 401 || /401/.test(m)) return 'توکنِ گیت‌هاب نامعتبر یا باطل شده (401). توکنِ تازه بساز و در تبِ ورود وارد کن.' + extra;
    if (st === 403 || /403/.test(m)) {
      if (/rate/i.test(m)) return 'محدودیتِ موقتِ گیت‌هاب (403 rate limit). چند دقیقه صبر کن و دوباره «انتشار» را بزن.';
      return 'دسترسی رد شد (403). توکن باید مجوزِ «Contents: Read and write» روی همین مخزن داشته باشد.' + extra;
    }
    if (st === 404 || /404|not found/i.test(m)) return 'گیت‌هاب گفت پیدا نشد (404). دو علتِ رایج: ۱) نامِ کاربری یا نامِ مخزن در تبِ ورود اشتباه است. ۲) توکنِ Fine-grained به این مخزن دسترسی ندارد — در بخشِ Repository access باید مخزنِ ninashop انتخاب شده باشد و در Permissions گزینهٔ «Contents: Read and write» فعال باشد. بعد از اصلاح، توکن را در تبِ ورود دوباره وارد کن.' + extra;
    if (st === 409 || st === 422 || /409|422/.test(m)) return 'تداخلِ نسخهٔ فایل (409/422). دوباره «انتشار» را بزن؛ معمولاً خودکار حل می‌شود.' + extra;
    if (/fetch|network|Network/i.test(m)) return 'شبکه قطع بود یا گیت‌هاب پاسخ نداد. اینترنت را چک کن و دوباره «انتشار» را بزن.';
    return m;
  }

  /* تلاشِ مجددِ خودکار: ۳ بار، با فاصله — دیگر لازم نیست چند بار دستی بزنی */
  function withRetry(fn, tries) {
    tries = tries || 3;
    return fn().catch(function (e) {
      if (tries <= 1) throw e;
      return new Promise(function (res) { setTimeout(res, 1800); })
        .then(function () { return withRetry(fn, tries - 1); });
    });
  }

  /* اجرایِ پشت‌سرِ هم (نه موازی) — گیت‌هاب با درخواستِ همزمانِ زیاد اذیت می‌کند */
  function runSeq(items, fn) {
    return items.reduce(function (chain, it) {
      return chain.then(function () { return fn(it); });
    }, Promise.resolve());
  }

  /* جعبهٔ نتیجه: تا وقتی خودت نبندی، باز می‌ماند؛ متنش قابلِ کپی است */
  function showResult(ok, title, lines) {
    var box = document.getElementById('pubResult');
    if (!box) return;
    document.getElementById('pubResultTitle').textContent = title;
    document.getElementById('pubResultBody').textContent = lines.join('\n');
    box.className = 'pub-result ' + (ok ? 'ok' : 'err');
    box.style.display = '';
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ---------- v61 — ذخیره = انتشار ----------
     از این نسخه، هر «ذخیره» در پنل بلافاصله به D1 (سایتِ زنده) و
     گیت‌هاب (بک‌آپ) می‌رود و دیگر نیازی به دکمهٔ «انتشار» نیست.
     «انتشار» فقط برایِ بازیابیِ کارهایِ ناتمام می‌ماند (مثلاً وقتی
     اینترنت قطع شده و چند ذخیره ناقص مانده). عکس‌ها هم در همان
     لحظهٔ ذخیره آپلود می‌شوند؛ دیگر صفِ در انتظارِ انتشار معنا
     ندارد و باگِ «شکستنِ عکس» از ریشه حذف می‌شود. */

  var toastT = null;
  function toast(text, ok) {
    var t = document.getElementById('ninaToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'ninaToast';
      t.style.cssText = 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:9999;max-width:92%;padding:10px 16px;border-radius:12px;font-size:14px;color:#fff;box-shadow:0 4px 16px rgba(0,0,0,.25);text-align:center;';
      document.body.appendChild(t);
    }
    t.style.background = ok ? '#2e9e6b' : '#e8536f';
    t.textContent = text;
    t.style.display = '';
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.style.display = 'none'; }, 3500);
  }

  /* انتشارِ فقط یک کلیدِ محتوا: D1 + گیت‌هاب + عکس‌هایِ همان کلید +
     sitemap (برایِ products/posts/site). برمی‌گرداند: {d1, gh} —
     d1 خطایِ مسیرِ سایتِ زنده (یا null)، gh آرایهٔ خطاهایِ بک‌آپ. */
  function publishKey(key) {
    var path = FILES[key];
    if (!path || data[key] == null) return Promise.resolve({ d1: 'داده‌ای برایِ انتشار نیست', gh: [] });
    var ghErrs = [];
    var d1Err = null;
    var sitemapToo = (key === 'products' || key === 'posts' || key === 'site');
    if (sitemapToo) data.sitemap = buildSitemap();
    var uploads = pendingUploads.filter(function (u) { return u.key === key; });
    var tk = localStorage.getItem('nina_v1_admin_token');
    var d1p = (window.NinaAPI && tk)
      ? withRetry(function () { return window.NinaAPI.adminPutContent(tk, key, data[key]); }, 4)
        .then(function () { return null; }, function (e) { return ((e && e.message) || 'خطا'); })
      : Promise.resolve(window.NinaAPI ? 'توکنِ مدیر تنظیم نشده' : null);
    var ghp = withRetry(function () { return putFile(path, JSON.stringify(data[key], null, 2) + '\n'); }, 3)
      .then(function () { return null; }, function (e) { return ghErrText(e); });
    return Promise.all([d1p, ghp]).then(function (r) {
      d1Err = r[0];
      if (!r[0] && !r[1]) { delete dirty[path]; delete d1only[path]; saveD1only(); }
      else if (!r[0]) { d1only[path] = true; dirty[path] = Date.now(); saveD1only(); saveDirty(); ghErrs.push(key + ' ← گیت‌هاب: ' + r[1]); }
      return runSeq(uploads, function (u) {
        return withRetry(function () { return putFileB64(u.path, u.base64); }, 3)
          .then(function () {
            var i = pendingUploads.indexOf(u);
            if (i > -1) pendingUploads.splice(i, 1);
            saveUploads();
          })
          .catch(function (e) { ghErrs.push(u.path + ' ← ' + ghErrText(e)); });
      });
    }).then(function () {
      if (sitemapToo && data.sitemap) {
        return withRetry(function () { return putFile(FILES.sitemap, String(data.sitemap)); }, 2)
          .catch(function () { /* sitemap خطایش کشنده نیست */ });
      }
    }).then(function () { return { d1: d1Err, gh: ghErrs }; });
  }

  /* صفِ انتشارهایِ خودکار: ذخیره‌هایِ پشت‌سرهم صف می‌شوند و تداخل نمی‌کنند */
  var pubChain = Promise.resolve();
  function autoPublish(key, label) {
    pubChain = pubChain.then(function () {
      return publishKey(key).then(function (r) {
        saveLocal(); saveDirty(); renderDirty();
        if (r.d1 == null && !r.gh.length) {
          toast('✓ ' + label + ' ذخیره و همین حالا در سایت منتشر شد', true);
          addLog(true, label + ' ذخیره و خودکار منتشر شد (D1 + گیت‌هاب)');
        } else if (r.d1 == null) {
          /* سایتِ زنده به‌روز است؛ فقط بک‌آپِ گیت‌هاب مانده — خودکار جبران می‌شود */
          toast('✓ ' + label + ' در سایت منتشر شد؛ بک‌آپِ گیت‌هاب خودکار می‌رود', true);
          addLog(false, label + ': در D1 (سایتِ زنده) رفت، بک‌آپِ گیت‌هاب نرفت', r.gh);
        } else {
          toast('⚠️ ' + label + ' ذخیره شد؛ هنوز به سایت نرفته — خودکار تلاش می‌شود', false);
          addLog(false, label + ' ذخیره شد؛ مسیرِ سایتِ زنده (D1) خطا خورد', [r.d1].concat(r.gh));
        }
      });
    }).catch(function () {});
  }

  /* ---------- v62 — خودترمیمی: هیچ ذخیره‌ای گم نمی‌شود ----------
     هر کلیدِ محتوایی که منتشرنشده مانده (یا عکسِ درصفِ مانده دارد)،
     هر ۱۲ ثانیه — و هر بار که پنل دوباره دیده شود — خودکار دوباره
     تلاش می‌شود، تا وقتی که برود. این یعنی: حتی اگر اینترنت وسطِ
     ذخیره قطع شود یا پنل بسته شود، تغییرِ شما با بازگشتنِ اینترنت
     خودش را به سایت و گیت‌هاب می‌رساند. هیچ دکمه‌ای لازم نیست. */
  var healBusy = false;
  function editorOpenNow() {
    return ['productEditor', 'postEditor', 'faqEditor', 'catEditor', 'testimonialEditor'].some(function (id) {
      var el = document.getElementById(id);
      return el && el.style.display !== 'none';
    });
  }
  function autoHeal() {
    if (healBusy || editorOpenNow()) return;
    var keys = {};
    Object.keys(dirty).forEach(function (p) {
      var k = Object.keys(FILES).filter(function (x) { return FILES[x] === p; })[0];
      if (CONTENT_KEYS.indexOf(k) > -1) keys[k] = true;
    });
    pendingUploads.forEach(function (u) {
      if (u.key && CONTENT_KEYS.indexOf(u.key) > -1) keys[u.key] = true;
    });
    var list = Object.keys(keys);
    if (!list.length) return;
    healBusy = true;
    var chain = Promise.resolve();
    list.forEach(function (k) { chain = chain.then(function () { return publishKey(k); }); });
    chain.then(function () {
      healBusy = false;
      var still = Object.keys(dirty).filter(function (p) {
        var k = Object.keys(FILES).filter(function (x) { return FILES[x] === p; })[0];
        return CONTENT_KEYS.indexOf(k) > -1;
      });
      if (!still.length && !pendingUploads.length) {
        toast('✓ همهٔ تغییراتِ عقب‌افتاده منتشر شد', true);
        addLog(true, 'خودترمیمی: تغییراتِ ناتمامِ قبلی کامل منتشر شد');
      }
      saveLocal(); saveDirty(); renderDirty();
    }).catch(function () { healBusy = false; });
  }

  /* ============================================================
     v72 — معاینهٔ رانش (ریشهٔ درستِ «عکس‌ها و محصولاتِ گم‌شده»):
     تا حالا خودترمیم فقط تغییراتِ خودش را به یاد داشت؛ اگر انتشارِ
     گیت‌هاب وسط راه می‌افتاد یا حافظهٔ پنل پاک می‌شد، دیتابیس سبز
     می‌ماند ولی سایتِ گیت‌هابی قدیمی می‌شد و عکس‌ها می‌شکستند.
     حالا هر دقیقه محتوایِ واقعیِ گیت‌هاب با دیتابیس مقایسه می‌شود؛
     هر رانشی پیدا شد، خودکار بازمنتشر می‌شود.
     ============================================================ */
  var driftTick = 0;
  function canon(v) {
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') {
      var o = {}; Object.keys(v).sort().forEach(function (k) { o[k] = canon(v[k]); }); return o;
    }
    return v;
  }
  function driftCheck() {
    var u = localStorage.getItem('nina_v1_gh_user'), r = localStorage.getItem('nina_v1_gh_repo');
    if (!u || !r || healBusy) return;
    CONTENT_KEYS.forEach(function (k) {
      var path = FILES[k];
      if (!path || data[k] == null || dirty[path]) return;
      fetch('https://raw.githubusercontent.com/' + u + '/' + r + '/main/' + path + '?t=' + Date.now())
        .then(function (res) {
          if (res.status === 404) return null;   /* فایل اصلاً در گیت‌هاب نیست = رانشِ کامل */
          return res.ok ? res.text() : undefined;
        })
        .then(function (txt) {
          if (txt === undefined) return;
          var remote = null;
          if (txt !== null) { try { remote = JSON.parse(txt); } catch (e) { return; } }
          var a = JSON.stringify(canon(data[k]));
          var b = remote === null ? '' : JSON.stringify(canon(remote));
          if (a !== b) {
            dirty[path] = Date.now(); saveDirty();
            addLog(true, 'خودترمیمیِ رانش: «' + k + '» در گیت‌هاب با دیتابیس فرق داشت؛ بازنشرِ خودکار انجام شد');
            autoHeal();
          }
        })
        .catch(function () { /* شبکه: دورِ بعد دوباره */ });
    });
  }
  window.__driftNow = driftCheck;   /* برایِ تست و اجرایِ دستی */

  function addLog(ok, summary, errors) {
    var log = [];
    try { log = JSON.parse(localStorage.getItem(K_LOG)) || []; } catch (e) {}
    log.unshift({ t: Date.now(), ok: ok, s: summary, e: errors || [] });
    if (log.length > 30) log.length = 30;
    try { localStorage.setItem(K_LOG, JSON.stringify(log)); } catch (e) {}
    renderLog();
  }
  function renderLog() {
    var box = document.getElementById('pubLog');
    if (!box) return;
    var log = [];
    try { log = JSON.parse(localStorage.getItem(K_LOG)) || []; } catch (e) {}
    box.innerHTML = log.map(function (l, i) {
      return '<div class="log-item ' + (l.ok ? 'ok' : 'err') + '">' +
        '<div class="log-body">' +
          '<div class="log-date">' + (l.ok ? '✅ ' : '❌ ') + jalaliStr(l.t) + '</div>' +
          '<div>' + R.esc(l.s) + '</div>' +
          (l.e && l.e.length ? '<div style="color:#c74e4e">' + l.e.map(R.esc).join('<br>') + '</div>' : '') +
        '</div>' +
        '<button class="mini-btn danger" data-logdel="' + i + '" aria-label="حذفِ این گزارش">' + R.icon('trash') + '</button>' +
      '</div>';
    }).join('') || '<p class="hint">هنوز ارسالی ثبت نشده.</p>';
  }

  /* پیش‌پرواز: قبل از فرستادنِ فایل‌ها، یک درخواستِ سبک به خودِ مخزن.
     اگر اتصال/دسترسی مشکل داشت، همین‌جا با یک گزارشِ روشن می‌ایستد
     و پنج فایل، سه‌بارِ تکراری، خطایِ گیج‌کننده نمی‌گیرند. */
  function preflight() {
    var c = ghCfg();
    return fetch('https://api.github.com/repos/' + c.user + '/' + c.repo, {
      headers: { 'Authorization': 'Bearer ' + c.token, 'Accept': 'application/vnd.github+json' }
    }).then(function (r) {
      if (r.ok) return null;
      return ghFail(r);
    });
  }

  function publish() {
    /* sitemap خودکار: هرگاه محصول، مقاله یا دامنه عوض شد، با انتشار تازه می‌شود */
    if (dirty[FILES.products] || dirty[FILES.posts] || dirty[FILES.site]) {
      data.sitemap = buildSitemap();
      markDirty('sitemap');
    }
    var begin = dirty[FILES.products] ? generateOgs() : Promise.resolve();
    begin.then(function () {
      var paths = Object.keys(dirty);
      var uploads = pendingUploads.slice();
      if (!paths.length && !uploads.length) { msg('pubMsg', 'تغییری برای انتشار نیست.', true); return; }
      var btn = document.getElementById('publishBtn');
      btn.disabled = true;
      msg('pubMsg', 'در حالِ بررسیِ اتصال به گیت‌هاب…', true);
      var okItems = [], errItems = [];

      function sendFile(path) {
        var key = Object.keys(FILES).filter(function (k) { return FILES[k] === path; })[0];
        var text = key === 'site' ? data.site : data[key];
        /* سپرِ حریمِ خصوصی: هر چه شد، orders.jsonِ عمومی هرگز buyer ندارد */
        if (key === 'orders') {
          text = (text || []).map(function (o) {
            var c = {}; Object.keys(o).forEach(function (k) { if (k !== 'buyer') c[k] = o[k]; }); return c;
          });
        }
        var body = key === 'sitemap' ? String(text) : JSON.stringify(text, null, 2) + '\n';
        /* انتشارِ دومسیره (فاز ۲): اول D1 (زنده و آنی برای سایت)، بعد گیت‌هاب (بک‌آپ).
           فقط وقتی هر دو سبز شدند، «منتشرنشده» پاک می‌شود؛ هر خطا جداگانه گزارش می‌شود. */
        var tk = localStorage.getItem('nina_v1_admin_token');
        var d1p = (key !== 'sitemap' && window.NinaAPI && tk)
          ? withRetry(function () { return window.NinaAPI.adminPutContent(tk, key, text); })
            .then(function () { return null; }, function (e) { return 'D1: ' + ((e && e.message) || 'خطا'); })
          : Promise.resolve(null);
        return Promise.all([
          d1p,
          withRetry(function () { return putFile(path, body); })
            .then(function () { return null; }, function (e) { return 'گیت‌هاب: ' + ghErrText(e); })
        ]).then(function (errs) {
          if (!errs[0] && !errs[1]) { okItems.push(path); delete dirty[path]; delete d1only[path]; saveD1only(); }
          else if (!errs[0]) {
            /* v45 — D1 رفت، گیت‌هاب نرفت: دادهٔ محلی همان است که در D1 است،
               پس همگام‌سازیِ زنده باید ادامه داشته باشد (تغییرِ تازهٔ همکار
               دیده شود)؛ فقط یادداشت می‌ماند که بک‌آپِ گیت‌هاب هنوز مانده */
            d1only[path] = true; dirty[path] = Date.now(); saveD1only(); saveDirty();
            errItems.push(path + ' ← ' + errs.filter(Boolean).join(' | '));
          }
          else errItems.push(path + ' ← ' + errs.filter(Boolean).join(' | '));
        });
      }
      function sendUpload(u) {
        return withRetry(function () { return putFileB64(u.path, u.base64); })
          .then(function () {
            okItems.push(u.path);
            var i = pendingUploads.indexOf(u);
            if (i > -1) pendingUploads.splice(i, 1);
            saveUploads();
          })
          .catch(function (e) { errItems.push(u.path + ' ← ' + ghErrText(e)); });
      }
      /* فایل‌هایِ وضعیتِ سفارش‌ها: هرگاه سفارش‌ها منتشر می‌شوند، هم‌گام می‌روند */
      var statusFiles = dirty[FILES.orders] ? buildStatusFiles() : [];

      preflight().then(function () {
        msg('pubMsg', 'در حالِ انتشار… (' + R.fa(paths.length + uploads.length + statusFiles.length) + ' فایل)', true);
        return runSeq(paths, sendFile)
          .then(function () { return runSeq(uploads, sendUpload); })
          .then(function () {
            return runSeq(statusFiles, function (sf) {
              return withRetry(function () { return putFile(sf.path, sf.text); })
                .then(function () { okItems.push(sf.path); })
                .catch(function (e) { errItems.push(sf.path + ' ← ' + ghErrText(e)); });
            });
          })
          .then(function () {
            btn.disabled = false;
            saveLocal(); saveDirty(); renderDirty();
            var okMsg = okItems.length
              ? R.fa(okItems.length) + ' فایل منتشر شد: ' + okItems.join('، ')
              : 'هیچ فایلی منتشر نشد.';
            if (!errItems.length) {
              addLog(true, okMsg, []);
              showResult(true, '✨ انتشار کامل شد', [okMsg, 'سایتِ تازه را با یک رفرش ببین.']);
              msg('pubMsg', '✨ منتشر شد!', true);
            } else {
              addLog(false,
                R.fa(okItems.length) + ' فایل منتشر شد، ' + R.fa(errItems.length) + ' مورد خطا خورد.',
                errItems);
              showResult(false, '⚠️ انتشار ناقص ماند', errItems.concat(['', 'متنِ بالا با دکمهٔ کپی برداشته می‌شود. بعد از رفعِ مشکل، دوباره «انتشار» را بزن؛ فقط فایل‌هایِ ناتمام دوباره فرستاده می‌شوند.']));
              msg('pubMsg', 'انتشار ناقص ماند — جزئیات در جعبهٔ زیر.', false);
            }
          });
      }).catch(function (e) {
        /* گیت‌هاب در دسترس نیست: مسیرِ زندهٔ D1 را کامل بفرست تا سایتِ فوری
           به‌روز شود؛ فقط بک‌آپِ گیت‌هاب برای دفعهٔ بعد می‌ماند. قبلاً اینجا
           همه‌چیز متوقف می‌شد و ویرایش‌ها با تأخیرِ طولانی می‌رسیدند. */
        var d1paths = paths.filter(function (p) {
          var k = Object.keys(FILES).filter(function (x) { return FILES[x] === p; })[0];
          return k !== 'sitemap';
        });
        if (!d1paths.length || !window.NinaAPI || !localStorage.getItem('nina_v1_admin_token')) {
          btn.disabled = false;
          addLog(false, 'اتصال به گیت‌هاب برقرار نشد — هیچ فایلی فرستاده نشد', [ghErrText(e)]);
          showResult(false, '⚠️ انتشار متوقف شد: اتصال به گیت‌هاب', [ghErrText(e), '', 'متنِ بالا با دکمهٔ کپی برداشته می‌شود.']);
          msg('pubMsg', 'انتشار متوقف شد — جزئیات در جعبهٔ زیر.', false);
          return;
        }
        msg('pubMsg', 'گیت‌هاب قطع است؛ انتشارِ زندهٔ D1…', true);
        return runSeq(d1paths, function (path) {
          var key = Object.keys(FILES).filter(function (k) { return FILES[k] === path; })[0];
          var text = key === 'site' ? data.site : data[key];
          /* سپرِ حریمِ خصوصی اینجا هم برقرار است: ordersِ عمومی هرگز buyer ندارد */
          if (key === 'orders') {
            text = (text || []).map(function (o) {
              var c = {}; Object.keys(o).forEach(function (k) { if (k !== 'buyer') c[k] = o[k]; }); return c;
            });
          }
          var tk = localStorage.getItem('nina_v1_admin_token');
          return withRetry(function () { return window.NinaAPI.adminPutContent(tk, key, text); })
            .then(function () {
              okItems.push(path + ' (D1)');
              /* v45 — فقط-D1 منتشر شد: همگام‌سازیِ زنده برای این کلید ادامه
                 دارد؛ dirty با مهرِ تازه فقط بک‌آپِ گیت‌هاب را یادآوری می‌کند */
              d1only[path] = true; dirty[path] = Date.now(); saveD1only(); saveDirty();
            },
                  function (er) { errItems.push(path + ' ← D1: ' + ((er && er.message) || 'خطا')); });
        }).then(function () {
          btn.disabled = false;
          saveLocal(); renderDirty();
          /* dirty عمداً پاک نمی‌شود: بک‌آپِ گیت‌هاب هنوز نرفته و انتشارِ بعدی
             باید دوباره بفرستد (ارسالِ دوباره به D1 بی‌ضرر است) */
          addLog(!errItems.length,
            'گیت‌هاب قطع بود؛ ' + R.fa(okItems.length) + ' فایل فقط در D1 منتشر شد — سایت فوری به‌روز است',
            errItems);
          showResult(!errItems.length,
            errItems.length ? '⚠️ فقط D1 منتشر شد' : '✨ در D1 منتشر شد (گیت‌هاب قطع بود)',
            ['سایت همین حالا به‌روز است؛ بازدیدکننده‌ها با یک رفرش نسخهٔ تازه را می‌بینند.',
             'بک‌آپِ گیت‌هاب هنوز نرفته: بعداً که اینترنت درست شد، دوباره «انتشار» را بزن تا به گیت‌هاب هم برود.']
            .concat(errItems));
          msg('pubMsg', errItems.length ? 'انتشارِ D1 ناقص ماند' : 'در D1 منتشر شد — گیت‌هاب قطع بود', !errItems.length);
        });
      });
    }).catch(function (e) {
      /* هر خطایِ پیش‌بینی‌نشده هم به‌جای سکوت، در جعبهٔ گزارش نمایش داده می‌شود */
      var btn = document.getElementById('publishBtn');
      if (btn) btn.disabled = false;
      showResult(false, '⚠️ انتشار متوقف شد', [ghErrText(e), '', 'متنِ بالا با دکمهٔ کپی برداشته می‌شود.']);
      msg('pubMsg', 'انتشار متوقف شد — جزئیات در جعبهٔ زیر.', false);
    });
  }

  /* ---------- ورود/خروج ---------- */
  function loggedIn() { return !!localStorage.getItem(K_TOKEN); }
  function showPanel() {
    document.getElementById('loginBox').style.display = 'none';
    document.getElementById('panelBox').style.display = '';
    var bn = document.querySelector('.bottom-nav');
    if (bn) bn.style.display = '';
    var mb = document.getElementById('menuBtn');
    if (mb) mb.style.display = '';
  }
  function showLogin() {
    document.getElementById('loginBox').style.display = '';
    document.getElementById('panelBox').style.display = 'none';
    var bn = document.querySelector('.bottom-nav');
    if (bn) bn.style.display = 'none';
    var mb = document.getElementById('menuBtn');
    if (mb) mb.style.display = 'none';
  }

  /* ---------- اتصالِ رویدادها ---------- */
  /* اتصالِ امنِ رویداد: نبودنِ یک عنصر هرگز بقیهٔ اتصال‌ها را نمی‌شکند */
  function on(id, evt, fn) {
    var el = document.getElementById(id);
    if (el) el.addEventListener(evt, fn);
  }
  function q(sel, evt, fn) {
    var el = document.querySelector(sel);
    if (el) el.addEventListener(evt, fn);
  }

  function bind() {
    on('loginBtn', 'click', function () {
      var u = get('ghUser'), r = get('ghRepo'), t = get('ghToken');
      if (!u || !r || !t) { msg('loginMsg', 'هر سه فیلد را پر کن.', false); return; }
      localStorage.setItem(K_USER, u);
      localStorage.setItem(K_REPO, r);
      localStorage.setItem(K_TOKEN, t);
      showPanel();
    });
    on('logoutBtn', 'click', function () {
      localStorage.removeItem(K_TOKEN);
      showLogin();
    });

    function activatePane(name) {
      if (!name || !document.getElementById('pane-' + name)) return;
      document.querySelectorAll('.admin-tab').forEach(function (t) {
        t.classList.toggle('active', t.dataset.pane === name);
      });
      document.querySelectorAll('.admin-pane').forEach(function (p) {
        p.classList.toggle('active', p.id === 'pane-' + name);
      });
      var bn = document.querySelectorAll('.bottom-nav a');
      bn.forEach(function (a) { a.classList.toggle('active', a.dataset.pane === name); });
      if (name === 'orders') renderOrders();
      if (name === 'accounting') loadAccounting(true);
      document.getElementById('pane-' + name).scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    document.querySelectorAll('.admin-tab').forEach(function (tab) {
      tab.addEventListener('click', function () { activatePane(tab.dataset.pane); });
    });
    var bnav = document.querySelector('.bottom-nav');
    if (bnav) bnav.addEventListener('click', function (e) {
      var a = e.target.closest('a');
      if (a) { e.preventDefault(); activatePane(a.dataset.pane); }
    });

    on('addProduct', 'click', function () { openEditor(null); });
    on('saveProduct', 'click', saveProduct);
    /* فیلترِ دسته در تبِ محصولات */
    on('adminCatFilter', 'click', function (e) {
      var b = e.target.closest('[data-cat]');
      if (!b) return;
      adminCat = b.dataset.cat;
      renderAdminCatFilter(); renderProducts();
    });
    /* منویِ بازشویِ دسته در فرمِ محصول: لمس یا تمرکز = پنجرهٔ انتخابِ تمیز */
    var catInp = document.getElementById('f-category'), catMenu = document.getElementById('catMenu');
    function openCatMenu() {
      if (!catMenu) return;
      var names = allCatNames();
      catMenu.innerHTML = names.map(function (n) {
        return '<button type="button" data-pick="' + R.esc(n) + '">' + R.esc(n) + '</button>';
      }).join('') || '<div class="hint" style="padding:8px 12px">هنوز دسته‌ای نساخته‌ای؛ اسمش را بنویس.</div>';
      catMenu.hidden = false;
    }
    function closeCatMenu() { if (catMenu) catMenu.hidden = true; }
    if (catInp && catMenu) {
      catInp.addEventListener('focus', openCatMenu);
      catInp.addEventListener('click', openCatMenu);
      catMenu.addEventListener('pointerdown', function (e) {
        var b = e.target.closest('[data-pick]');
        if (!b) return;
        e.preventDefault();   /* تا blur قبل از انتخاب، منو نبندد */
        catInp.value = b.dataset.pick;
        closeCatMenu();
        catInp.blur();
      });
      catInp.addEventListener('blur', function () { setTimeout(closeCatMenu, 160); });
    }
    /* پالتِ رنگِ کاور: هم‌گامِ دوسویه با فیلدِ متنی */
    function bindColorPair(cId, tId) {
      var c = document.getElementById(cId), t = document.getElementById(tId);
      if (!c || !t) return;
      c.addEventListener('input', function () { t.value = c.value; });
      t.addEventListener('input', function () {
        var v = t.value.trim();
        if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) c.value = v;
      });
    }
    bindColorPair('f-cover1c', 'f-cover1');
    bindColorPair('f-cover2c', 'f-cover2');
    /* عکس‌ها: انتخابِ چندتایی — هر عکس در مرورگر کوچک و فشرده می‌شود
       (حداکثر ۱۴۰۰ پیکسل، JPEG با کیفیتِ ۰٫۷۸: حجمِ به‌شدت کمتر بدونِ
       افتِ محسوسِ کیفیت — کمکِ بزرگ به لودِ سایت رویِ اینترنتِ اپراتور) */
    on('f-image', 'change', function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      e.target.value = '';   /* انتخابِ دوبارهٔ همان فایل هم کار کند */
      if (!files.length) return;
      var bad = files.filter(function (f) { return !/^image\//.test(f.type); });
      if (bad.length) { msg('pubMsg', 'فقط فایلِ عکس.', false); return; }
      msg('pubMsg', 'در حالِ فشرده‌سازیِ ' + R.fa(files.length) + ' عکس…', true);
      files.reduce(function (chain, f) {
        return chain.then(function () {
          return compressImage(f, 1400, 0.78).then(function (r) {
            gallery.push({ b64: r.b64, bg: r.bg });
            galleryDirty = true;
            renderGallery();
          });
        });
      }, Promise.resolve()).then(function () {
        msg('pubMsg', R.fa(files.length) + ' عکس اضافه شد. اولی، عکسِ اصلیِ هوم است.', true);
      }).catch(function (err) { msg('pubMsg', err.message, false); });
    });
    on('removeImg', 'click', function () {
      gallery = []; galleryDirty = true; imageRemoved = true;
      renderGallery();
    });
    bindGalleryActs();
    /* رنگ‌ها */
    on('addColor', 'click', function () { addColorRow('', '#f8c8d8'); });
    on('cancelEdit', 'click', function () {
      document.getElementById('productEditor').style.display = 'none'; editing = null;
    });
    on('productList', 'click', function (e) {
      var b = e.target.closest('[data-edit]');
      if (b) { openEditor(Number(b.dataset.edit)); return; }
      var s = e.target.closest('[data-share]');
      if (s) { shareProduct(Number(s.dataset.share)); return; }
      var c = e.target.closest('[data-sharelink]');
      if (c) { copyProductLink(Number(c.dataset.sharelink)); return; }
      var d = e.target.closest('[data-del]');
      if (d) {
        var i = Number(d.dataset.del);
        if (confirm('«' + data.products[i].name + '» حذف شود؟')) {
          data.products.splice(i, 1);
          saveLocal(); markDirty('products'); renderProducts();
        }
      }
    });

    on('addTestimonial', 'click', function () { openTEditor(null); });
    on('saveTestimonial', 'click', saveTestimonial);
    on('cancelT', 'click', function () {
      document.getElementById('testimonialEditor').style.display = 'none'; editingT = null;
    });
    on('testimonialList', 'click', function (e) {
      var b = e.target.closest('[data-tedit]');
      if (b) { openTEditor(Number(b.dataset.tedit)); return; }
      var d = e.target.closest('[data-tdel]');
      if (d) {
        var i = Number(d.dataset.tdel);
        if (confirm('این نظر حذف شود؟')) {
          data.testimonials.splice(i, 1);
          saveLocal(); markDirty('testimonials'); renderTestimonials();
        }
      }
    });

    on('saveSite', 'click', saveSite);
    on('saveChannels', 'click', saveChannels);
    on('savePayments', 'click', savePayments);
    on('saveShipping', 'click', saveShipping);
    on('savePostex', 'click', savePostex);
    on('postexTest', 'click', testPostex);
    /* v55 — پستکس حذف شد؛ جعبه/ابعاد/cities دیگر وجود ندارند */
    on('saveBanners', 'click', saveBanners);
    on('pushEnable', 'click', enablePush);
    on('pushTest', 'click', testPush);
    on('decodeOrder', 'click', decodeOrder);
    on('syncOrders', 'click', function () { syncOrders(false); });
    /* زیرِ تب‌هایِ حسابداری: فروش / هزینه و سود / انبار
       نکته: انتخابگر باید به پنلِ حسابداری محدود باشد؛ وقتی تب‌هایِ وضعیتِ
       سفارش‌ها هم کلاسِ acc-subtabs گرفتند، querySelector سراسری اولینِ آن‌ها
       (تب‌هایِ سفارش‌ها) را برمی‌داشت و دکمه‌هایِ حسابداری بی‌هندلر می‌ماندند. */
    var subtabs = document.querySelector('#pane-accounting .acc-subtabs');
    if (subtabs) subtabs.addEventListener('click', function (e) {
      var b = e.target.closest('.acc-subtab');
      if (!b) return;
      subtabs.querySelectorAll('.acc-subtab').forEach(function (x) { x.classList.toggle('active', x === b); });
      var map = { sales: 'acc-sec-sales', expenses: 'acc-sec-expenses', stock: 'acc-sec-stock' };
      Object.keys(map).forEach(function (k) {
        var el = document.getElementById(map[k]);
        if (el) el.style.display = (k === b.dataset.accsub) ? '' : 'none';
      });
    });

    /* کلیدِ هفتگی/ماهانهٔ نمودارِ فروش — بدونِ دوباره‌خوانی از سرور */
    var tog = document.getElementById('acc-chart-toggle');
    if (tog) tog.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-chartmode]');
      if (!b) return;
      accChartMode = b.getAttribute('data-chartmode');
      tog.querySelectorAll('button').forEach(function (x) { x.classList.toggle('active', x === b); });
      renderChart();
    });

    /* تب‌هایِ وضعیتِ سفارش‌ها: همه / در انتظارِ بررسی / تأییدشده / ارسال‌شده */
    var osub = document.getElementById('orders-subtabs');
    if (osub) osub.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-ofilter]');
      if (!b) return;
      ordFilter = b.getAttribute('data-ofilter');
      osub.querySelectorAll('button').forEach(function (x) { x.classList.toggle('active', x === b); });
      renderOrders();
    });

    /* به‌روزرسانیِ خودکارِ حسابداری هر ۶۰ ثانیه (وقتی تب باز و صفحه دیده می‌شود) */
    var accTimer = setInterval(function () {
      var pane = document.getElementById('pane-accounting');
      if (pane && pane.classList.contains('active') && document.visibilityState === 'visible' && adminToken()) loadAccounting(true);
    }, 60000);

    /* منویِ همبرگری: باز و بسته شدنِ کشو */
    function closeMenu() { var o = document.getElementById('menuOverlay'); if (o) o.style.display = 'none'; }
    on('menuBtn', 'click', function () { var o = document.getElementById('menuOverlay'); if (o) o.style.display = ''; });
    on('menuClose', 'click', closeMenu);
    var mo = document.getElementById('menuOverlay');
    if (mo) mo.addEventListener('click', function (e) { if (e.target === mo) closeMenu(); });
    document.querySelectorAll('#menuDrawer .admin-tab').forEach(function (tab) {
      tab.addEventListener('click', closeMenu);
    });

    on('syncAccounting', 'click', function () { loadAccounting(false); });
    on('salesCsv', 'click', exportSalesCsv);
    on('expCsv', 'click', exportExpensesCsv);
    on('expAdd', 'click', function () {
      var label = (get('exp-label') || '').trim();
      var amount = Math.round(Number(toEn(get('exp-amount'))) || 0);
      if (!label) { expMsg('عنوانِ هزینه را بنویس.', false); return; }
      if (!amount || amount <= 0) { expMsg('مبلغ را درست بنویس (تومان).', false); return; }
      accExpenses.push({ label: label, amount: amount, at: Date.now() });
      set('exp-label', ''); set('exp-amount', '');
      renderExpenses();
      expMsg('اضافه شد — برایِ ماندگاری، «ذخیرهٔ هزینه‌ها» را بزن.', true);
    });
    on('expSave', 'click', function () {
      var tk = adminToken();
      if (!tk) { expMsg('توکنِ مدیر را در تبِ سفارش‌ها ذخیره کن.', false); return; }
      expMsg('در حالِ ذخیره…', true);
      window.NinaAPI.adminPutContent(tk, 'expenses', accExpenses).then(function () {
        expMsg('هزینه‌ها ذخیره شد. ✅', true);
      }).catch(function (e) { expMsg('نشد: ' + e.message, false); });
    });
    /* حذفِ یک هزینه (تفویضِ رویداد، چون فهرست هر بار ساخته می‌شود) */
    var expList = document.getElementById('exp-list');
    if (expList) expList.addEventListener('click', function (e) {
      var b = e.target.closest('[data-expdel]');
      if (!b) return;
      var i = Number(b.dataset.expdel);
      if (i > -1 && i < accExpenses.length) { accExpenses.splice(i, 1); renderExpenses(); }
    });
    /* نوشتنِ موجودیِ فعلی هر محصول (با «انتشار» در products.json ذخیره می‌شود) */
    var stockBox = document.getElementById('acc-stock');
    if (stockBox) stockBox.addEventListener('change', function (e) {
      var inp = e.target.closest('.acc-stock-in');
      if (!inp) return;
      var p = (data.products || []).filter(function (x) { return x.id === inp.dataset.pid; })[0];
      if (!p) return;
      var raw = toEn(inp.value).trim();
      if (raw === '') { delete p.stock; }
      else { var v = Math.max(0, Math.round(Number(raw) || 0)); p.stock = v; inp.value = v; }
      saveLocal(); markDirty('products');
    });
    /* توکنِ ذخیره‌شده در کادر بنشیند */
    try {
      var savedTk = localStorage.getItem(K_ADMIN_TOKEN);
      if (savedTk) document.getElementById('o-token').value = savedTk;
    } catch (e) {}
    /* ---------- v66 — اعلانِ پیامکیِ مدیر ---------- */
    on('notifySave', 'click', saveNotifyCfg);
    loadNotifyCfg();
    /* نشانگرِ اتصال: لمسش = همگام‌سازیِ فوری */
    on('connPill', 'click', function () { syncOrders(false); syncContent(); });
    /* v69 — راهنمایِ سایز: افزودنِ تب + وقتی تیک می‌خورد و تبِ خالی نیست، یکی می‌سازد */
    on('addGuideTab', 'click', function () { addGuideRow(); });
    var fGuideBtn = document.getElementById('f-guide');
    if (fGuideBtn) fGuideBtn.addEventListener('change', function () {
      if (fGuideBtn.checked && !document.querySelector('#guideRows .guide-row')) addGuideRow();
    });
    /* v68 — اکاردئونِ کارت‌ها: فرم‌ها و تنظیمات پیش‌فرضِ بسته‌اند؛ لمسِ عنوان باز و بسته می‌کند */
    document.querySelectorAll('.panel-card[data-fold]').forEach(function (card) {
      card.classList.add('folded');
      var h = card.querySelector('h3');
      if (h) h.addEventListener('click', function () { card.classList.toggle('folded'); });
    });
    connRefresh();
    /* ---------- تأییدِ خودکارِ پیامکی ---------- */
    var tpl = 'POST https://api.banooi.ir/api/admin/sms\n' +
      'Authorization: Bearer ADMIN_TOKEN\n' +
      'Content-Type: application/json\n\n' +
      '{"text":"{sms}"}';
    var tplBox = document.getElementById('smsTemplate');
    if (tplBox) tplBox.value = tpl;
    on('smsCopy', 'click', function () {
      var t = document.getElementById('smsTemplate');
      if (!t) return;
      t.select();
      try { document.execCommand('copy'); msg('smsMsg', 'قالب کپی شد.', true); } catch (e) {}
    });
    on('smsApply', 'click', function () {
      var m = document.getElementById('smsMsg');
      function say(t, ok) {
        if (!m) return;
        m.textContent = t; m.style.display = '';
        m.style.color = ok ? 'var(--ok, #2e9e6b)' : '#e8536f';
      }
      var text = (document.getElementById('smsText') || {}).value || '';
      if (!text.trim()) { say('متنِ پیامک را بنویس.', false); return; }
      var tk = adminToken();
      if (!tk) { say('اول توکنِ مدیر را در کادرِ بالا بگذار.', false); return; }
      if (!window.NinaAPI) { say('پلِ API بارگذاری نشده است.', false); return; }
      say('در حالِ تطبیق…', true);
      window.NinaAPI.adminSms(tk, text).then(function (j) {
        if (j && j.ok && j.matches && j.matches.length) {
          var lines = j.matches.map(function (mm) {
            return 'سفارشِ ' + R.fa(mm.code) + ' با مبلغِ ' + R.faG(mm.amount) + ' «تأیید شد» و موجودی کم شد.';
          });
          if (j.unmatched && j.unmatched.length) {
            lines.push('این مبالغ با سفارشِ بازی نخورد: ' + j.unmatched.map(function (a) { return R.faG(a); }).join('، '));
          }
          say(lines.join(' \u2022 '), true);
          document.getElementById('smsText').value = '';
          syncOrders(true);
        } else if (j && j.ok === false) {
          var t = (j.reason || 'تطبیقی پیدا نشد.');
          if (j.unmatched && j.unmatched.length) {
            t += ' مبالغِ پیدا‌شده: ' + j.unmatched.map(function (a) { return R.faG(a); }).join('، ');
          }
          say(t, false);
        } else {
          say((j && j.reason) || 'تطبیقی پیدا نشد.', false);
        }
      }).catch(function (e) { say('نشد: ' + e.message, false); });
    });
    on('addPost', 'click', function () { openPEditor(null); });
    on('savePost', 'click', savePost);
    on('cancelP', 'click', function () {
      document.getElementById('postEditor').style.display = 'none'; editingP = null;
    });
    on('postList', 'click', function (e) {
      var b = e.target.closest('[data-pedit]');
      if (b) { openPEditor(Number(b.dataset.pedit)); return; }
      var d = e.target.closest('[data-pdel]');
      if (d) {
        var i = Number(d.dataset.pdel);
        if (confirm('این مقاله حذف شود؟')) {
          data.posts.splice(i, 1);
          saveLocal(); markDirty('posts'); renderPosts();
        }
      }
    });
    on('addFaq', 'click', function () { openQEditor(null); });
    on('saveFaq', 'click', saveFaq);
    on('cancelQ', 'click', function () {
      document.getElementById('faqEditor').style.display = 'none'; editingQ = null;
    });
    on('faqList', 'click', function (e) {
      var b = e.target.closest('[data-qedit]');
      if (b) { openQEditor(Number(b.dataset.qedit)); return; }
      var d = e.target.closest('[data-qdel]');
      if (d) {
        var i = Number(d.dataset.qdel);
        if (confirm('این پرسش حذف شود؟')) {
          data.faq.splice(i, 1);
          saveLocal(); markDirty('faq'); renderFaq();
        }
      }
    });
    on('addCategory', 'click', function () { openCEditor(null); });
    on('saveCategory', 'click', saveCategory);
    on('c-img', 'change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      compressImagePNG(f, 600).then(function (b64) {
        pendingCatImg = b64; catImgRemoved = false;
        var img = document.getElementById('c-img-prev');
        if (img) { img.src = 'data:image/png;base64,' + b64; img.hidden = false; }
      }).catch(function () { msg('pubMsg', 'عکس خوانده نشد.', false); });
    });
    on('c-img-remove', 'click', function () {
      pendingCatImg = null; catImgRemoved = true;
      var img = document.getElementById('c-img-prev');
      if (img) { img.hidden = true; img.removeAttribute('src'); }
      var fi = document.getElementById('c-img');
      if (fi) fi.value = '';
    });
    on('cancelC', 'click', function () {
      document.getElementById('catEditor').style.display = 'none'; editingC = null;
    });
    on('catList', 'click', function (e) {
      var b = e.target.closest('[data-cedit]');
      if (b) { openCEditor(Number(b.dataset.cedit)); return; }
      var d = e.target.closest('[data-cdel]');
      if (d) {
        var i = Number(d.dataset.cdel);
        if (confirm('دستهٔ «' + data.categories[i].name + '» حذف شود؟ (محصولات حذف نمی‌شوند)')) {
          data.categories.splice(i, 1);
          saveLocal(); markDirty('categories'); renderCategories();
        }
      }
    });
    on('publishBtn', 'click', publish);
    on('pubClose', 'click', function () {
      document.getElementById('pubResult').style.display = 'none';
    });
    on('pubCopy', 'click', function () {
      var text = document.getElementById('pubResultBody').textContent;
      var done = function () { toast('گزارش کپی شد.', true); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () { fallback(); });
      } else fallback();
      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta);
        ta.select(); document.execCommand('copy'); ta.remove(); done();
      }
    });
    on('clearLog', 'click', function () {
      if (confirm('همهٔ گزارشِ ارسال پاک شود؟')) {
        try { localStorage.removeItem(K_LOG); } catch (e) {}
        renderLog();
      }
    });
    on('pubLog', 'click', function (e) {
      var b = e.target.closest('[data-logdel]');
      if (!b) return;
      var log = [];
      try { log = JSON.parse(localStorage.getItem(K_LOG)) || []; } catch (err) {}
      log.splice(Number(b.dataset.logdel), 1);
      try { localStorage.setItem(K_LOG, JSON.stringify(log)); } catch (err) {}
      renderLog();
    });
    on('exportBtn', 'click', exportJSON);
    on('importFile', 'change', function (e) {
      if (e.target.files[0]) importJSON(e.target.files[0]);
    });
  }

  /* ---------- شروع ---------- */
  window.__syncContent = syncContent;  /* برایِ تستِ مرورگری */
  function boot() {
    R.initTheme();
    R.bindThemeToggle();
    R.paintIcons();
    paintAccDates(); /* تاریخِ شمسی و میلادیِ بالای تبِ حسابداری، حتی قبل از اولین خواندنِ سرور */

    /* اول از همه: پنل یا ورود؟ — هر خطایِ بعدی نباید کاربر را بیرون بیندازد */
    if (loggedIn()) showPanel(); else showLogin();
    /* نامِ کاربری و مخزنِ قبلی در فرمِ ورود پیش‌پر می‌شود تا تایپِ مجدد و خطا نداشته باشد */
    try {
      var lu = localStorage.getItem(K_USER), lr = localStorage.getItem(K_REPO);
      if (lu) document.getElementById('ghUser').value = lu;
      if (lr) document.getElementById('ghRepo').value = lr;
    } catch (e) {}

    /* دادهٔ محلی، وگرنه v45 — اول D1 (موجِ زنده)؛ فایلِ ریپو فقط پشتیبان.
       قبلاً بارِ اول همیشه از فایل‌هایِ ریپو می‌آمد که ممکن بود کهنه باشند
       (انتشارِ فقط-D1 وقتی گیت‌هاب قطع بود) و پنلِ تازه‌واردِ دستگاهِ نو،
       پستِ حذف‌شده و شعارِ قدیمی را می‌دید. */
    if (!loadLocal()) {
      var paintAll = function () {
        fillSiteForm(); renderProducts(); renderTestimonials(); renderPosts(); renderFaq(); renderCategories(); renderOrders();
      };
      var loadRepo = function () {
        Promise.all([
          R.fetchJSON('../data/site.json').catch(function () { return null; }),
          R.fetchJSON('../data/products.json').catch(function () { return null; }),
          R.fetchJSON('../data/testimonials.json').catch(function () { return null; }),
          R.fetchJSON('../data/posts.json').catch(function () { return null; }),
          R.fetchJSON('../data/faq.json').catch(function () { return null; }),
          R.fetchJSON('../data/categories.json').catch(function () { return null; }),
          R.fetchJSON('../data/orders.json').catch(function () { return null; })
        ]).then(function (res) {
          data.site = res[0] || { name: 'بانویی', tagline: '', about: '', domain: '', channels: {} };
          data.products = res[1] || [];
          data.testimonials = res[2] || [];
          data.posts = res[3] || [];
          data.faq = res[4] || [];
          data.categories = res[5] || [];
          data.orders = res[6] || [];
          saveLocal();
          paintAll();
          syncOrders(true);
        });
      };
      if (window.NinaAPI) {
        NinaAPI.contentAll().then(function (r) {
          var c = (r && r.content) || {};
          var defaults = {
            site: { name: 'بانویی', tagline: '', about: '', domain: '', channels: {} },
            products: [], testimonials: [], posts: [], faq: [], categories: []
          };
          var missing = CONTENT_KEYS.filter(function (k) { return !c[k]; });
          var finish = function () {
            missing.forEach(function (k) { if (data[k] == null) data[k] = defaults[k]; });
            data.orders = [];   /* سفارش‌ها راهِ خودشان را دارند: syncOrders */
            saveLocal();
            paintAll();
            syncOrders(true);
          };
          if (!missing.length) {
            CONTENT_KEYS.forEach(function (k) { data[k] = c[k].data; });
            finish(); return;
          }
          /* کلیدهایِ هرگزمنتشرنشده در D1: پشتیبانِ ریپو همان چیزی است که سایت نشان می‌دهد */
          Promise.all(missing.map(function (k) {
            return R.fetchJSON('../data/' + k + '.json').then(
              function (repo) { data[k] = repo; },
              function () {}
            );
          })).then(function () {
            CONTENT_KEYS.forEach(function (k) { if (c[k]) data[k] = c[k].data; });
            finish();
          });
        }).catch(loadRepo);
      } else loadRepo();
    } else {
      fillSiteForm(); renderProducts(); renderTestimonials(); renderPosts(); renderFaq(); renderCategories(); renderOrders();
      syncOrders(true);
    }
    renderDirty();
    renderLog();
    fillPushCard();
    bind();
    syncContent();  /* محتوایِ زنده (D1 یا ریپو) با کشِ محلی یکی می‌شود */
    /* هم‌گام‌سازیِ خودکار: پنل همیشه تقریباً زنده است؛ دکمه فقط برای فورِ دستی مانده.
       هر ۳۰ ثانیه، و هر بار که تب دوباره دیده می‌شود یا پنجره فوکوس می‌گیرد.
       v40 — محتوا هم مثلِ سفارش‌ها همگام می‌شود: قبلاً فقط یک بار در ابتدا
       می‌آمد و پنلی که باز مانده بود، تغییرِ همکار را هرگز نمی‌دید. */
    setInterval(function () { autoHeal(); syncOrders(true); syncContent(); if (++driftTick % 5 === 0) driftCheck(); }, 12000);

    /* v70 — گفتگوهایِ پشتیبانی: فهرست هر ۱۲ ثانیه، پیام‌هایِ گفتگویِ باز هر ۴ ثانیه */
    bindChat();
    setInterval(function () { loadChats(); }, 12000);
    loadChats();
    /* v71 — مدیرِ گرافیکِ سایت */
    bindGfx();
    function liveSync() { autoHeal(); syncOrders(true); syncContent(); }
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) liveSync();
    });
    window.addEventListener('focus', liveSync);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
