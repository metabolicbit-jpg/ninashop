/* ============================================================
   نینا شاپ — js/api.js  (پلِ فرانت‌اند به Worker کلودفلر)
   api.banooi.ir: ثبتِ سفارش در D1، وضعیتِ سفارش، اعلامِ پرداخت،
   و endpointsِ پنلِ مدیر. هر صفحه‌ای که این پل را صدا می‌زند،
   fallbackِ محلیِ خودش را هم دارد (سفارشِ محلی / فایلِ وضعیتِ ریپو)
   تا قطعیِ شبکه هیچ سفارشی را گم نکند.
   ============================================================ */
(function () {
  'use strict';

  var BASE = 'https://api.banooi.ir';

  function request(method, path, body, token) {
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    return fetch(BASE + path, {
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) {
        if (!res.ok) throw new Error(j.error || ('خطایِ ' + res.status));
        return j;
      });
    });
  }

  window.NinaAPI = {
    BASE: BASE,

    /* ---------- مشتری ---------- */
    /* ثبتِ سفارش: سرور قیمت‌ها را با data/products.json تطبیق می‌دهد
       و کد و مبلغِ انگشت‌نگار را خودش می‌سازد. */
    createOrder: function (items, buyer) {
      return request('POST', '/api/orders', { items: items, buyer: buyer });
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
    adminContentList: function (token) {
      return request('GET', '/api/admin/content', null, token);
    },
    /* انتشارِ محتوا در D1 (مسیرِ زنده)؛ گیت‌هاب مسیرِ بک‌آپ می‌ماند */
    adminPutContent: function (token, key, data) {
      return request('PUT', '/api/admin/content/' + encodeURIComponent(key), { data: data }, token);
    }
  };
})();
