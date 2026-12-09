/* ============================================================
   بانویی — js/checkout.js  (صفحهٔ سبدِ خرید و ثبتِ سفارش)
   ============================================================ */
(function () {
  'use strict';
  var R = window.Nina, Cart = R.Cart, Pay = R.Pay;
  var site = null, products = [];

  function esc(s) { return R.esc(s); }

  /* ---------- رندرِ سبد ---------- */
  function render() {
    var box = document.getElementById('checkoutBox');
    var lines = Cart.items();

    if (!lines.length) {
      box.innerHTML =
        '<div class="panel-card empty-cart">' +
          '<h3>' + R.icon('bag') + ' سبدِ تو خالی است</h3>' +
          '<p class="hint">از صفحهٔ محصولات، هرچه دوست داشتی با دکمهٔ «افزودن به سبد» این‌جا بیاور.</p>' +
          '<a class="btn btn-primary" href="./#products">' + R.icon('shirt') + ' رفتن به محصولات</a>' +
        '</div>';
      return;
    }

    var rows = lines.map(function (it, i) {
      var p = products.filter(function (x) { return x.id === it.id; })[0];
      if (!p) return '';
      var meta = [it.size ? 'سایزِ ' + esc(it.size) : '', it.color ? esc(it.color) : '']
        .filter(Boolean).join(' · ');
      return '<div class="cart-line" data-i="' + i + '">' +
        '<div class="cl-info"><b>' + esc(p.name) + '</b>' +
          (meta ? '<span class="cl-meta">' + meta + '</span>' : '') +
          '<span class="cl-price">' + R.faPrice(p.price) + ' <small>تومان</small></span></div>' +
        '<div class="cl-qty">' +
          '<button type="button" class="qbtn" data-act="minus" aria-label="کمتر">−</button>' +
          '<span class="qn">' + R.fa(it.qty) + '</span>' +
          '<button type="button" class="qbtn" data-act="plus" aria-label="بیشتر">+</button>' +
        '</div>' +
        '<button type="button" class="cl-del" data-act="del" aria-label="حذف">' + R.icon('trash') + '</button>' +
      '</div>';
    }).join('');

    var itemsTotal = lines.reduce(function (s, it) {
      var p = products.filter(function (x) { return x.id === it.id; })[0];
      return s + (p ? Number(p.price) * Number(it.qty) : 0);
    }, 0);
    /* v41 — هزینهٔ پست بر اساسِ استان/شهرِ انتخابی (نرخِ پنلِ مدیر).
       اگر هنوز استان انتخاب نشده باشد، جایِ عدد «پس از انتخابِ استان» می‌آید. */
    var ship = shipFor(selProv, selCity, itemsTotal);
    var pack = packCharge(itemsTotal);   /* v58 — بسته‌بندیِ انتخابی، جدا از پست */
    var shipTxt = (!selProv && shipCfg()) ? 'پس از انتخابِ استان'
      : (ship ? R.faPrice(ship) + ' تومان' : 'رایگان');
    var rates = shipCfg();
    var freeHint = (rates && rates.freeAbove)
      ? ' خریدِ بالایِ ' + R.faPrice(Number(rates.freeAbove)) + ' تومان، ارسالِ رایگان دارد.'
      : '';
    /* v58 — انتخابِ بسته‌بندی: فقط وقتی هزینهٔ کارتن در پنل ثبت شده باشد
       نمایش داده می‌شود؛ وگرنه پاکتِ پیش‌فرض بی‌سروصدا به کار می‌رود */
    var px = site.postex || {};
    var boxCost = Number(px.boxCostToman) || 0;
    var packetCost = Number(px.packagingCostToman) || 0;
    var packPick = boxCost > 0
      ? '<div class="pack-pick" id="packPick">' +
          '<div class="pack-title">' + R.icon('box') + ' بسته‌بندیِ مرسوله</div>' +
          '<label class="pack-opt' + (selPack !== 'box' ? ' sel' : '') + '">' +
            '<input type="radio" name="packPick" value="packet"' + (selPack !== 'box' ? ' checked' : '') + '>' +
            '<span class="pack-body"><b>پاکتِ پستیِ محرمانه</b><small>نرم و کاملاً پوشیده؛ مناسبِ لباس و لوازمِ آرایشی</small></span>' +
            '<span class="pack-price">' + (packetCost > 0 ? R.faPrice(packetCost) + ' تومان' : 'رایگان') + '</span></label>' +
          '<label class="pack-opt' + (selPack === 'box' ? ' sel' : '') + '">' +
            '<input type="radio" name="packPick" value="box"' + (selPack === 'box' ? ' checked' : '') + '>' +
            '<span class="pack-body"><b>کارتنِ سفت و محفوظ</b><small>محکم‌تر در راه؛ برایِ سفارشِ حجیم یا هدیه</small></span>' +
            '<span class="pack-price">+ ' + R.faPrice(boxCost) + ' تومان</span></label>' +
        '</div>'
      : '';

    box.innerHTML =
      '<div class="panel-card">' +
        '<h3>' + R.icon('bag') + ' سبدِ تو</h3>' +
        '<div class="cart-lines">' + (rows || '<p class="hint">محصولی در سبد نیست.</p>') + '</div>' +
        '<div class="sum-row"><span>جمعِ کالاها</span><b>' + R.faPrice(itemsTotal) + ' تومان</b></div>' +
        '<div class="sum-row" id="shipRow"><span>هزینهٔ ارسال (علی‌الحساب)</span><b id="shipVal">' + shipTxt + '</b></div>' +
        /* v58 — ردیفِ بسته‌بندی: جدا از پست، همان‌طور که در فاکتور هم جدا می‌آید */
        ((packetCost > 0 || boxCost > 0)
          ? '<div class="sum-row" id="packRow"><span>بسته‌بندیِ ' + (selPack === 'box' ? 'کارتن' : 'پاکت') + '</span><b id="packVal">' + (pack ? R.faPrice(pack) + ' تومان' : 'رایگان') + '</b></div>'
          : '') +
        /* v43 — جمعِ کل بعد از همهٔ ردیف‌ها: کالاها + هزینهٔ ارسال + بسته‌بندی */
        '<div class="sum-row sum-total"><span>مبلغِ قابلِ پرداخت</span><b id="grandVal">' +
          R.faPrice(itemsTotal + (selProv ? ship + pack : 0)) + ' تومان</b></div>' +
        packPick +
        /* v55 — شفافیتِ هزینهٔ ارسالِ علی‌الحساب (الزامِ اعلامِ هزینه پیش از معامله) */
        '<p class="hint" id="shipNote">' + R.icon('info') + ' هزینهٔ ارسال بر پایهٔ تعرفهٔ رسمیِ پست (۱۴۰۵) به‌صورتِ علی‌الحساب محاسبه می‌شود؛ اگر هزینهٔ نهاییِ پست کمتر از این رقم باشد، مابه‌التفاوت به تو عودت داده می‌شود.' + freeHint + '</p>' +
        '<p class="hint">' + R.icon('info') + ' رقمِ نهاییِ پرداخت، پس از ثبتِ سفارش و برایِ سفارشِ تو یکتا می‌شود (طرحِ شناساییِ خودکارِ واریزی).</p>' +
      '</div>' +
      '<div class="panel-card">' +
        '<h3>' + R.icon('pen') + ' اطلاعاتِ ارسال</h3>' +
        '<div class="field"><label for="f-name">نام و نامِ خانوادگی *</label><input id="f-name" type="text" autocomplete="name"></div>' +
        '<div class="field-row">' +
          '<div class="field"><label for="f-phone">شمارهٔ موبایل *</label><input id="f-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="۰۹…"></div>' +
          '<div class="field"><label for="f-prov">استان *</label><input id="f-prov" type="text" autocomplete="off" placeholder="بنویس یا از فهرست انتخاب کن"><div class="geo-dd" id="dd-prov"></div></div>' +
        '</div>' +
        '<div class="field"><label for="f-city">شهر *</label><input id="f-city" type="text" autocomplete="off" placeholder="اول استان را انتخاب کن" disabled><div class="geo-dd" id="dd-city"></div></div>' +
        '<div class="field"><label for="f-address">نشانیِ پستیِ کامل *</label><textarea id="f-address" rows="2"></textarea></div>' +
        '<div class="field"><label for="f-note">یادداشت (اختیاری)</label><input id="f-note" type="text" placeholder="مثلاً: رنگِ … اگر بود"></div>' +
        (coSessionEmail()
          ? '<p class="hint co-linked">' + R.icon('user') + ' این سفارش به حسابِ کاربری‌ات (<b dir="ltr">' + esc(coSessionEmail()) + '</b>) وصل می‌شود و در پنلِ کاربری دیده می‌شود.</p>'
          : '') +
        '<button type="button" class="btn btn-primary btn-block" id="submitOrder">' + R.icon('sparkles') + ' ثبتِ سفارش و رفتن به پرداخت</button>' +
        '<p class="hint" id="coErr" style="color:#e8536f;display:none"></p>' +
        '<p class="hint">' + R.icon('shield') + ' اطلاعاتِ تو فقط در همین گوشی می‌ماند و همراهِ سفارش، مستقیم به دستِ فروشگاه می‌رسد.</p>' +
      '</div>';

    bindCartActions();
    bindGeo();
    bindPackPick();   /* v58 */
    document.getElementById('submitOrder').addEventListener('click', submit);
  }

  /* ---------- استان و شهر (انتخابِ زنجیره‌ای با جست‌وجو) ---------- */
  var selProv = '', selCity = '';

  /* ---------- هزینهٔ پست (v41): نرخِ استان/شهر از site.shippingRates ----------
     نرخ‌ها را مدیر در پنل (تبِ سایت) می‌گذارد؛ همین محاسبه در سرورِ Worker
     هم هست و مبلغِ نهاییِ سفارش را سرور می‌نویسد — این‌جا فقط تخمینِ زنده
     است تا مشتری پیش از ثبت، هزینه را ببیند. شهر اگر نرخِ خودش داشته باشد
     بر استان مقدم است؛ سقفِ رایگان بالاتر از همه. */
  function shipCfg() {
    return (site && site.shippingRates && site.shippingRates.enabled) ? site.shippingRates : null;
  }
  function shipFor(prov, city, itemsTotal) {
    var pay = (site.payments && site.payments.cardToCard) || {};
    var flat = Number(pay.shippingFee) || 0;
    var r = shipCfg();
    if (!r) return flat;
    if (r.freeAbove && itemsTotal >= Number(r.freeAbove)) return 0;
    var p = normFa(prov), c = normFa(city);
    if (c && r.byCity) {
      for (var k in r.byCity) { if (normFa(k) === c) return Number(r.byCity[k]) || 0; }
    }
    if (p && r.byProvince) {
      for (var k2 in r.byProvince) { if (normFa(k2) === p) return Number(r.byProvince[k2]) || 0; }
    }
    if (r.default !== undefined && r.default !== null && r.default !== '') return Number(r.default) || 0;
    return flat;
  }
  /* ---------- v58 — بسته‌بندیِ انتخابیِ مشتری (پاکت/کارتن) ----------
     پاکت پیش‌فرض است؛ کارتن فقط وقتی در پنلِ مدیر هزینه‌اش ثبت شده باشد
     (boxCostToman > 0) به مشتری پیشنهاد می‌شود. هزینهٔ بسته‌بندی جدا از
     تعرفهٔ پست است و در فاکتور هم ردیفِ جدا دارد. ارسالِ رایگان یعنی
     بسته‌بندی هم پایِ فروشگاه. */
  var selPack = 'packet';
  function isFreeShip(itemsTotal) {
    var r = shipCfg();
    return !!(r && r.freeAbove && itemsTotal >= Number(r.freeAbove));
  }
  function packCost() {
    var px = site.postex || {};
    var v = Number(selPack === 'box' ? px.boxCostToman : px.packagingCostToman);
    return (isFinite(v) && v > 0) ? Math.round(v) : 0;
  }
  function packCharge(itemsTotal) { return isFreeShip(itemsTotal) ? 0 : packCost(); }
  function bindPackPick() {
    var box = document.getElementById('packPick');
    if (!box) return;
    box.querySelectorAll('input[name="packPick"]').forEach(function (r) {
      r.addEventListener('change', function () {
        selPack = r.value;
        box.querySelectorAll('.pack-opt').forEach(function (o) {
          o.classList.toggle('sel', o.querySelector('input').checked);
        });
        updateShip();
      });
    });
  }
  function updateShip() {
    var el = document.getElementById('shipVal');
    if (!el) return;
    var itemsTotal = Cart.items().reduce(function (s, it) {
      var p = products.filter(function (x) { return x.id === it.id; })[0];
      return s + (p ? Number(p.price) * Number(it.qty) : 0);
    }, 0);
    var ship = shipFor(selProv, selCity, itemsTotal);
    var pack = packCharge(itemsTotal);
    el.textContent = ship ? R.faPrice(ship) + ' تومان' : 'رایگان';
    var pv = document.getElementById('packVal');
    if (pv) pv.textContent = pack ? R.faPrice(pack) + ' تومان' : 'رایگان';
    var pk = document.getElementById('packRow');
    if (pk) {
      var lbl = pk.querySelector('span');
      if (lbl) lbl.textContent = 'بسته‌بندیِ ' + (selPack === 'box' ? 'کارتن' : 'پاکت');
    }
    /* v43 — با انتخابِ استان/شهر: ردیفِ ارسال برجسته و جمعِ کل به‌روز می‌شود */
    var row = document.getElementById('shipRow');
    if (row) {
      if (selProv) {
        row.classList.add('ship-set');
      } else {
        row.classList.remove('ship-set');
      }
    }
    var grand = document.getElementById('grandVal');
    if (grand) grand.textContent = R.faPrice(itemsTotal + (selProv ? ship + pack : 0)) + ' تومان';
    liveQuote(itemsTotal, ship);
  }

  /* ---------- v44 — نرخِ زندهٔ پست (از v55: تعرفهٔ رسمیِ پست ۱۴۰۵) ----------
     اگر مدیر در پنل فعالش کرده باشد، بعد از انتخابِ استان و شهر نرخِ
     تعرفه از سرور می‌آید و جایِ تخمینِ نرخ‌نامه می‌نشیند. v56 — وزنِ
     واقعیِ سبد (وزنِ هر محصول + بسته‌بندی) هم می‌رود؛ اگر هیچ محصولی
     وزن نداشته باشد، وزنِ پیش‌فرضِ پنل در سرور به کار می‌رود. اگر سرور
     جواب نداد، همان تخمینِ پنل می‌ماند — هیچ خطایی به مشتری نشان داده نمی‌شود. */
  var liveTimer = null, liveKey = '';
  function cartWeight() {
    var pack = Number(site.postex && site.postex.packagingGrams);
    if (!isFinite(pack) || pack < 0) pack = 50;
    var w = pack, any = false;
    Cart.items().forEach(function (it) {
      var p = products.filter(function (x) { return x.id === it.id; })[0];
      var pw = p && Number(p.weightGrams);
      if (isFinite(pw) && pw > 0) { w += pw * Number(it.qty); any = true; }
    });
    return any ? Math.round(w) : 0;
  }
  function liveQuote(itemsTotal, panelShip) {
    if (!site.postex || !site.postex.enabled || !window.NinaAPI) return;
    if (!selProv || !selCity) return;
    if (isFreeShip(itemsTotal)) return;   /* رایگان */
    var key = selProv + '|' + selCity + '|' + itemsTotal + '|' + selPack;
    if (key === liveKey) return;
    liveKey = key;
    clearTimeout(liveTimer);
    liveTimer = setTimeout(function () {
      window.NinaAPI.shippingQuote(selProv, selCity, itemsTotal, cartWeight(), selPack).then(function (res) {
        if (key !== liveKey) return;   /* کاربر در این میان چیزِ دیگری انتخاب کرد */
        if (res && res.live && Number(res.live.cost) > 0) {
          /* v58 — live.cost فقط پست است؛ live.total با بسته‌بندی */
          var total = Number(res.live.total) || Number(res.live.cost);
          var el = document.getElementById('shipVal');
          if (el) el.textContent = R.faPrice(Number(res.live.cost)) + ' تومان';
          var pv = document.getElementById('packVal');
          if (pv && res.live.packaging !== undefined) pv.textContent = Number(res.live.packaging) ? R.faPrice(Number(res.live.packaging)) + ' تومان' : 'رایگان';
          var grand = document.getElementById('grandVal');
          if (grand) grand.textContent = R.faPrice(itemsTotal + total) + ' تومان';
        }
      }).catch(function () { /* نرخ‌نامهٔ پنل می‌ماند */ });
    }, 500);
  }

  function normFa(s) {
    return String(s || '')
      .replace(/\u200c/g, ' ')
      .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
      .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function geoCombo(inpId, ddId, getOpts, onPick) {
    var inp = document.getElementById(inpId), dd = document.getElementById(ddId);
    if (!inp || !dd) return;
    var items = [];
    function close() { dd.classList.remove('open'); dd.innerHTML = ''; items = []; }
    function paint(list) {
      items = list;
      if (!list.length) {
        dd.innerHTML = '<div class="geo-empty">چیزی پیدا نشد</div>';
      } else {
        dd.innerHTML = list.map(function (o, i) {
          return '<button type="button" class="geo-item" data-i="' + i + '">' + esc(o.label) + '</button>';
        }).join('');
      }
      dd.classList.add('open');
      dd.querySelectorAll('.geo-item').forEach(function (b) {
        b.addEventListener('click', function () {
          var o = items[Number(b.getAttribute('data-i'))];
          inp.value = o.label;
          close();
          onPick(o);
        });
      });
    }
    function open() {
      var q = normFa(inp.value);
      var all = getOpts() || [];
      paint(q ? all.filter(function (o) { return normFa(o.label).indexOf(q) !== -1; }) : all);
    }
    inp.addEventListener('focus', open);
    inp.addEventListener('input', open);
    inp.addEventListener('blur', function () { setTimeout(close, 180); });
  }

  function bindGeo() {
    var prov = document.getElementById('f-prov'), city = document.getElementById('f-city');
    if (!prov || !city || !window.NinaGeo) return;
    prov.value = selProv; city.value = selCity;
    city.disabled = !selProv;
    city.placeholder = selProv ? 'بنویس یا از فهرست انتخاب کن' : 'اول استان را انتخاب کن';

    geoCombo('f-prov', 'dd-prov', function () {
      return (window.NinaGeo.provinces || []).map(function (p) { return { label: p.name }; });
    }, function (o) {
      selProv = o.label; selCity = '';
      prov.value = selProv; city.value = ''; city.disabled = false;
      city.placeholder = 'بنویس یا از فهرست انتخاب کن';
      updateShip();
      city.focus();
    });

    geoCombo('f-city', 'dd-city', function () {
      var p = (window.NinaGeo.provinces || []).filter(function (x) { return x.name === selProv; })[0];
      return p ? p.cities.map(function (c) { return { label: c }; }) : [];
    }, function (o) { selCity = o.label; updateShip(); });
  }

  function bindCartActions() {
    document.querySelectorAll('.cart-line').forEach(function (row) {
      var i = Number(row.getAttribute('data-i'));
      var lines = Cart.items();
      var it = lines[i];
      if (!it) return;
      row.querySelectorAll('[data-act]').forEach(function (b) {
        b.addEventListener('click', function () {
          var act = b.getAttribute('data-act');
          if (act === 'plus') Cart.setQty(it.id, it.size, it.color, Number(it.qty) + 1);
          else if (act === 'minus') Cart.setQty(it.id, it.size, it.color, Number(it.qty) - 1);
          else Cart.remove(it.id, it.size, it.color);
          render();
        });
      });
    });
  }

  /* ---------- ثبتِ سفارش ---------- */
  /* ایمیلِ حسابِ کاربری (اگر وارد شده باشد) به سفارش وصل می‌شود تا
     سفارش در پنلِ کاربریِ همان ایمیل دیده شود. */
  function coSessionEmail() {
    try {
      var s = JSON.parse(localStorage.getItem('nina_v1_session') || 'null');
      return s && s.email ? s.email : '';
    } catch (e) { return ''; }
  }
  function submit() {
    var err = document.getElementById('coErr');
    function fail(t) { err.textContent = t; err.style.display = ''; }
    err.style.display = 'none';

    var name = val('f-name'), phone = norm(val('f-phone')),
        prov = val('f-prov'), city = val('f-city'),
        address = val('f-address'), note = val('f-note');
    if (!name) return fail('نام را بنویس.');
    if (!/^0\d{10}$/.test(phone)) return fail('شمارهٔ موبایل را درست بنویس (مثل ۰۹۱۲۳۴۵۶۷۸۹).');
    if (!prov) return fail('استان را انتخاب کن.');
    if (!city) return fail('شهر را انتخاب کن.');
    if (address.length < 10) return fail('نشانیِ پستی را کامل بنویس.');

    var lines = Cart.items().map(function (it) {
      var p = products.filter(function (x) { return x.id === it.id; })[0];
      return p ? {
        id: p.id, name: p.name, price: Number(p.price),
        qty: Number(it.qty), size: it.size || '', color: it.color || ''
      } : null;
    }).filter(Boolean);
    if (!lines.length) return fail('سبد خالی است.');

    var pay = (site.payments && site.payments.cardToCard) || {};
    var hours = Number(pay.expireHours) || 6;
    var buyer = { name: name, phone: phone, province: prov, city: city, address: address, note: note, packaging: selPack };   /* v58 */
    var sEmail = coSessionEmail();
    if (sEmail) buyer.email = sEmail;
    var btn = document.getElementById('submitOrder');

    function finish(order) {
      Pay.putMyOrder(order);
      Cart.clear();
      location.href = 'payment.html?code=' + encodeURIComponent(order.code);
    }
    function busy(on) {
      if (!btn) return;
      btn.disabled = on;
      btn.style.opacity = on ? '0.6' : '';
    }

    /* مسیرِ محلیِ قبلی: سفارش در همین مرورگر ساخته می‌شود.
       اگر سرور در دسترس نبود، هیچ سفارشی گم نمی‌شود. */
    function localOrder() {
      var code = Pay.newCode();
      var itemsTotal = lines.reduce(function (s, l) { return s + l.price * l.qty; }, 0);
      var pr = Pay.pricing(itemsTotal, shipFor(prov, city, itemsTotal), code, packCharge(itemsTotal));
      pr.packagingType = selPack;   /* v58 */
      finish({
        v: 1, code: code, created: Date.now(),
        expiresAt: Date.now() + hours * 3600 * 1000,
        items: lines, buyer: buyer, pricing: pr, status: 'created', local: true
      });
    }

    /* اول سرور (D1): قیمت‌ها آن‌جا با data/products.json تطبیق داده می‌شوند
       و کد و مبلغِ انگشت‌نگار را خودِ سرور می‌سازد. */
    if (window.NinaAPI) {
      busy(true);
      window.NinaAPI.createOrder(lines, buyer).then(function (res) {
        finish({
          v: 1, code: res.code, created: Date.now(),
          expiresAt: Number(res.expiresAt) || Date.now() + hours * 3600 * 1000,
          items: lines, buyer: buyer, pricing: res.pricing, status: 'created', remote: true
        });
      }).catch(function () {
        busy(false);
        localOrder();
      });
      return;
    }
    localOrder();
  }

  function val(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; }
  function norm(s) {
    return R.normDigits(String(s || '')).replace(/[^\d]/g, '')
      .replace(/^(\d{11}).*$/, '$1');
  }

  /* ---------- راه‌اندازی ---------- */
  function boot() {
    R.initTheme();
    R.bindBottomNav();
    R.registerSW();
    R.bindThemeToggle();
    R.paintIcons();
    var y = document.getElementById('year');
    if (y) y.textContent = R.fa(new Date().getFullYear());

    Promise.all([
      R.fetchJSON('data/site.json').catch(function () { return { name: 'بانویی', channels: {} }; }),
      R.fetchJSON('data/products.json').catch(function () { return []; })
    ]).then(function (res) {
      site = res[0] || {}; products = res[1] || [];
      document.querySelectorAll('[data-site="name"]').forEach(function (el) { el.textContent = site.name || 'بانویی'; });
      var ig = document.querySelector('[data-channel="instagram"]');
      if (ig && site.channels && site.channels.instagram) ig.href = site.channels.instagram;
      render();
      R.paintIcons();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else { boot(); }
})();
