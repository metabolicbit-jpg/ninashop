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

    /* ---------- پنلِ مدیر (Bearer ADMIN_TOKEN) ---------- */
    adminList: function (token) {
      return request('GET', '/api/admin/orders', null, token);
    },
    adminPatch: function (token, code, patch) {
      return request('PATCH', '/api/admin/orders/' + encodeURIComponent(code), patch, token);
    }
  };
})();
