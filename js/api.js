/* ============================================================
   بانویی — js/api.js  (پلِ فرانت‌اند به Worker کلودفلر)
   api.banooi.ir: ثبتِ سفارش در D1، وضعیتِ سفارش، اعلامِ پرداخت،
   و endpointsِ پنلِ مدیر. هر صفحه‌ای که این پل را صدا می‌زند،
   fallbackِ محلیِ خودش را هم دارد (سفارشِ محلی / فایلِ وضعیتِ ریپو)
   تا قطعیِ شبکه هیچ سفارشی را گم نکند.
   ============================================================ */
(function () {
  'use strict';

  var BASE = 'https://api.banooi.ir';

  /* میزبان‌هایِ API به ترتیبِ امتیاز:
     ۱. همان دامنهٔ سایت (banooi.ir/api) — هم‌مبدأ، بدونِ CORS و بدونِ
        پیش‌پرواز؛ بعضی اپراتورها (مثل همراه اول) زیردامنهٔ api را گم می‌کنند
        ولی دامنهٔ اصلی را سالم رد می‌کنند.
     ۲. api.banooi.ir — مسیرِ رسمی. */
  var hostIdx = 0;
  function hosts() {
    var list = [];
    try {
      if (location.protocol === 'https:' && /(^|\.)banooi\.ir$/.test(location.hostname)) list.push('');
    } catch (e) {}
    list.push(BASE);
    return list;
  }

  function request(method, path, body, token) {
    var list = hosts();
    if (hostIdx >= list.length) hostIdx = 0;
    var i = hostIdx;

    function attempt() {
      /* Content-Type فقط برایِ درخواستِ دارایِ بدنه (POST/PUT/PATCH).
         هدرِ اضافه روی GET باعثِ پیش‌پروازِ CORS (یک OPTIONS اضافه پیش از
         هر درخواستِ بین‌دامنه‌ای) می‌شد؛ رویِ اینترنتِ کندِ اپراتورها این
         یعنی دو برابرِ رفت‌وبرگشت برایِ هر خواندن. GET بدونِ این هدر
         «درخواستِ ساده» است و مرورگر مستقیم می‌فرستد. */
      var headers = {};
      if (body) headers['Content-Type'] = 'application/json';
      if (token) headers['Authorization'] = 'Bearer ' + token;
      var ctrl = ('AbortController' in window) ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 10000) : null;
      return fetch(list[i] + path, {
        method: method,
        headers: headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (res) {
        if (timer) clearTimeout(timer);
        /* مسیرِ هم‌مبدأ ۴۰۴ داد (مثلاً routeِ Worker هنوز بسته نشده):
           میزبانِ بعدی را امتحان کن */
        if (i < list.length - 1 && (res.status === 404 || res.status === 405)) {
          i++; return attempt();
        }
        return res.json().catch(function () { return {}; }).then(function (j) {
          if (!res.ok) {
            /* v45 — وضعیتِ HTTP رویِ خطا می‌ماند تا گیرنده بفهمد «۴۰۴ِ واقعیِ
               سرور» (مثلاً کلید در D1 منتشر نشده) با «قطعیِ شبکه» فرق دارد */
            var er = new Error(j.error || ('خطایِ ' + res.status));
            er.status = res.status;
            throw er;
          }
          hostIdx = i;
          return j;
        });
      }, function (err) {
        if (timer) clearTimeout(timer);
        /* خطایِ شبکه (Failed to fetch / قطعِ مهلت): میزبانِ بعدی */
        if (i < list.length - 1) { i++; return attempt(); }
        var er = new Error('اتصال به سرور برقرار نشد؛ لطفاً دوباره امتحان کن');
        er.network = true;   /* v45 — نه ۴۰۴ است نه جوابِ سرور؛ شبکه قطع بوده */
        throw er;
      });
    }
    return attempt();
  }

  window.NinaAPI = {
    BASE: BASE,

    /* ---------- مشتری ---------- */
    /* ثبتِ سفارش: سرور قیمت‌ها را با data/products.json تطبیق می‌دهد
       و کد و مبلغِ انگشت‌نگار را خودش می‌سازد. */
    createOrder: function (items, buyer) {
      return request('POST', '/api/orders', { items: items, buyer: buyer });
    },
    /* ثبتِ سفارشِ محلی (v47): سفارشی که در قطعیِ شبکه با کدِ محلی ساخته شده،
       بعداً با همان کد رویِ سرور ثبت می‌شود تا در پنل دیده شود */
    registerLocal: function (order) {
      return request('POST', '/api/orders/register-local', {
        code: order.code, items: order.items, buyer: order.buyer, created: order.created
      });
    },
    /* وضعیتِ عمومیِ سفارش (بدونِ اطلاعاتِ شخصی) */
    status: function (code) {
      return request('GET', '/api/orders/' + encodeURIComponent(code));
    },
    /* «پرداخت کردم» — اعلامِ مشتری */
    declare: function (code) {
      return request('POST', '/api/orders/' + encodeURIComponent(code) + '/declared');
    },
    /* ارسالِ رسیدِ پرداخت: متنِ پیامکِ بانکی (ترجیحی) و عکس (اختیاری) */
    receipt: function (code, payload) {
      return request('POST', '/api/orders/' + encodeURIComponent(code) + '/receipt', payload);
    },

    /* ---------- حسابِ کاربری (ورود با ایمیل) ---------- */
    register: function (email, password, name) {
      return request('POST', '/api/auth/register', { email: email, password: password, name: name });
    },
    login: function (email, password) {
      return request('POST', '/api/auth/login', { email: email, password: password });
    },
    /* v60: ورود با موبایل — کدِ تأیید پیامکی */
    otpRequest: function (phone) {
      return request('POST', '/api/auth/otp/request', { phone: phone });
    },
    otpVerify: function (phone, code) {
      return request('POST', '/api/auth/otp/verify', { phone: phone, code: code });
    },
    /* v60: ذخیرهٔ مشخصاتِ شخصی (نام، نام خانوادگی، کد ملی، کارت، ایمیل) */
    updateProfile: function (token, p) {
      return request('PUT', '/api/me/profile', p, token);
    },
    logout: function (token) {
      return request('POST', '/api/auth/logout', null, token);
    },
    me: function (token) {
      return request('GET', '/api/me', null, token);
    },
    /* سفارش‌هایِ کاربرِ واردشده (سفارش‌هایی که با ایمیلِ او ثبت شده‌اند) */
    myOrders: function (token) {
      return request('GET', '/api/me/orders', null, token);
    },

    /* ---------- پنلِ مدیر (Bearer ADMIN_TOKEN) ---------- */
    adminList: function (token) {
      return request('GET', '/api/admin/orders', null, token);
    },
    adminPatch: function (token, code, patch) {
      return request('PATCH', '/api/admin/orders/' + encodeURIComponent(code), patch, token);
    },
    /* v64 — تنظیمِ اعلانِ پیامکیِ مدیر */
    adminNotifyGet: function (token) {
      return request('GET', '/api/admin/notify', null, token);
    },
    adminNotifySet: function (token, s) {
      return request('PUT', '/api/admin/notify', s, token);
    },
    /* تأییدِ خودکار با پیامکِ بانکی: متنِ پیامک → تطبیقِ مبلغِ انگشت‌نگار */
    adminSms: function (token, text) {
      return request('POST', '/api/admin/sms', { text: text }, token);
    },
    /* حسابداری: فروشِ تأییدشدهٔ ۹۰ روز + انبار */
    adminAccounting: function (token) {
      return request('GET', '/api/admin/accounting', null, token);
    },

    /* ---------- محتوا (فاز ۲) ---------- */
    /* خواندنِ عمومیِ محتوایِ منتشرشده؛ ۴۰۴ یعنی هنوز در D1 نیست (fallback به فایل) */
    content: function (key) {
      return request('GET', '/api/content/' + encodeURIComponent(key));
    },
    /* همهٔ محتوایِ عمومیِ منتشرشده در یک درخواست (v33): رویِ اینترنتِ کند،
       یک رفت‌وبرگشت جای ۶ رفت‌وبرگشتِ جدا را می‌گیرد */
    contentAll: function () {
      return request('GET', '/api/content/all');
    },
    adminContentList: function (token) {
      return request('GET', '/api/admin/content', null, token);
    },
    /* انتشارِ محتوا در D1 (مسیرِ زنده)؛ گیت‌هاب مسیرِ بک‌آپ می‌ماند */
    adminPutContent: function (token, key, data) {
      return request('PUT', '/api/admin/content/' + encodeURIComponent(key), { data: data }, token);
    },

    /* ---------- وب‌پوشِ مدیران (v41) ---------- */
    /* کلیدِ عمومیِ VAPID (عمومی است، بدونِ توکن) */
    pushKey: function () {
      return request('GET', '/api/push/key');
    },
    /* ثبتِ اشتراکِ مرورگرِ مدیر */
    adminPushSubscribe: function (token, sub) {
      return request('POST', '/api/admin/push/subscribe', sub, token);
    },
    adminPushUnsubscribe: function (token, endpoint) {
      return request('POST', '/api/admin/push/unsubscribe', { endpoint: endpoint }, token);
    },
    adminPushList: function (token) {
      return request('GET', '/api/admin/push/list', null, token);
    },
    /* اعلانِ آزمایشی به همهٔ مدیران */
    adminPushTest: function (token) {
      return request('POST', '/api/admin/push/test', {}, token);
    },

    /* ---------- نرخِ زندهٔ پست (v44؛ v55 تعرفهٔ رسمی؛ v56 وزنِ سبد) ---------- */
    /* هزینهٔ پست برایِ استان/شهر و جمعِ کالاها؛ جواب: {free, panel, live} */
    shippingQuote: function (province, city, total, weight, packaging) {
      return request('GET', '/api/shipping/quote?province=' + encodeURIComponent(province || '') +
        '&city=' + encodeURIComponent(city || '') + '&total=' + encodeURIComponent(total || 0) +
        (weight > 0 ? '&weight=' + encodeURIComponent(Math.round(weight)) : '') +
        (packaging ? '&packaging=' + encodeURIComponent(packaging) : ''));   /* v58 */
    },
    adminPostexStatus: function (token) {
      return request('GET', '/api/admin/postex/status', null, token);
    },
    adminPostexTest: function (token) {
      return request('POST', '/api/admin/postex/test', {}, token);
    },

    /* ---------- v70 — گفتگویِ پشتیبانیِ آنلاین ---------- */
    chatStart: function (info) {          /* info: {name, phone, subject} یا {token, subject} */
      return request('POST', '/api/chat/start', info);
    },
    chatMsg: function (id, text, img) {
      return request('POST', '/api/chat/msg', { id: id, text: text || '', img: img || '' });
    },
    chatThread: function (id) {
      return request('GET', '/api/chat/thread?id=' + encodeURIComponent(id));
    },
    chatEnd: function (id) {
      return request('POST', '/api/chat/end', { id: id });
    },
    adminChats: function (token) {
      return request('GET', '/api/admin/chats', null, token);
    },
    adminChat: function (token, id) {
      return request('GET', '/api/admin/chat/' + encodeURIComponent(id), null, token);
    },
    adminChatReply: function (token, id, text, img) {
      return request('POST', '/api/admin/chat/' + encodeURIComponent(id), { text: text || '', img: img || '' }, token);
    },
    adminChatEnd: function (token, id) {
      return request('POST', '/api/admin/chat/' + encodeURIComponent(id), { action: 'end' }, token);
    }
  };
})();
