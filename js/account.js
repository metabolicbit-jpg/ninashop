/* ============================================================
   نینا شاپ — js/account.js  (پنلِ کاربریِ مشتری)
   تب‌بندی: سفارش‌ها / سبد / علاقه‌مندی‌ها / حساب
   ورود با ایمیل و رمز: نشستِ ۳۰ روزه در localStorage (nina_v1_session).
   سفارش‌هایی که هنگامِ خرید با همین ایمیل ثبت شده باشند از سرور
   (GET /api/me/orders) می‌آیند و با سفارش‌هایِ همین دستگاه یکی می‌شوند.
   بدونِ ورود هم پنل کار می‌کند: سفارش‌ها فقط از همین مرورگر.
   ============================================================ */
(function () {
  'use strict';
  var R = window.Nina, Pay = R.Pay, Cart = R.Cart;
  var products = [];
  var K_SESSION = 'nina_v1_session';
  var TABS = [
    { id: 'orders', label: 'سفارش‌ها', ic: 'bag' },
    { id: 'cart', label: 'سبد', ic: 'cart' },
    { id: 'wish', label: 'علاقه‌مندی‌ها', ic: 'heart' },
    { id: 'profile', label: 'حساب', ic: 'user' }
  ];
  var tab = 'orders';
  var lmode = 'login';        /* ورود یا ساختِ حساب */
  var serverOrders = null;    /* null = هنوز نخوانده */
  var session = loadSession();

  /* ---------- نشست ---------- */
  function loadSession() {
    try { return JSON.parse(localStorage.getItem(K_SESSION) || 'null'); } catch (e) { return null; }
  }
  function saveSession(s) {
    session = s;
    try {
      if (s) localStorage.setItem(K_SESSION, JSON.stringify(s));
      else localStorage.removeItem(K_SESSION);
    } catch (e) {}
  }

  function esc(s) { return R.esc(s); }
  function get(id) { var el = document.getElementById(id); return el ? el.value : ''; }
  function prod(id) {
    for (var i = 0; i < products.length; i++) if (products[i].id === id) return products[i];
    return null;
  }
  function chip(st) {
    return '<span class="status-chip ' + Pay.statusClass(st) + '">' + Pay.statusLabel(st) + '</span>';
  }

  /* ---------- ردیفِ سفارش ---------- */
  function orderRow(o, unfinished) {
    var n = (o.items || []).reduce(function (s, it) { return s + Number(it.qty); }, 0);
    var d = new Date(o.created).toLocaleDateString('fa-IR');
    var tk = o.tracking
      ? '<span class="acc-track" title="کدِ رهگیریِ پست" dir="ltr">' + R.icon('box') + ' ' + esc(o.tracking) + '</span>'
      : '';
    var cta = unfinished
      ? '<span class="acc-cta">ادامهٔ پرداخت ' + R.icon('arrow-left') + '</span>'
      : '';
    var src = o._server ? '' : '<span class="acc-local-tag" title="فقط در همین دستگاه">این دستگاه</span>';
    return '<a class="acc-order' + (unfinished ? ' unfinished' : '') + '" href="payment.html?code=' + encodeURIComponent(o.code) + '">' +
        '<div class="ao-top"><b>' + esc(o.code) + '</b>' + chip(o.status) + '</div>' +
        '<div class="ao-mid">' + R.fa(n) + ' کالا · ' + R.faG((o.pricing && o.pricing.payAmount) || 0) + ' تومان · ' + R.fa(d) + tk + src + '</div>' +
        cta +
      '</a>';
  }

  /* ---------- یکی‌کردنِ سفارش‌هایِ سرور و همین دستگاه ----------
     سفارشِ سرور مقدم است (وضعیتِ تازه‌تر)؛ تکراری‌ها با کد حذف می‌شوند. */
  function mergedOrders() {
    var local = Pay.myOrders();
    if (!serverOrders || !serverOrders.length) return local;
    var byCode = {};
    serverOrders.forEach(function (o) { byCode[o.code] = true; });
    return serverOrders.concat(local.filter(function (o) { return !byCode[o.code]; }));
  }

  /* ---------- بخش‌هایِ تبِ سفارش‌ها ---------- */
  function unfinishedHTML(list) {
    var act = list.filter(function (o) { return o.status === 'created' || o.status === 'sent'; });
    var dead = list.filter(function (o) { return o.status === 'expired' || o.status === 'rejected' || o.status === 'mismatch'; });
    if (!act.length && !dead.length) return '';
    var h = '<div class="panel-card"><h3>' + R.icon('clock') + ' خریدهایِ نیمه‌تمام</h3>';
    if (act.length) h += act.map(function (o) { return orderRow(o, true); }).join('');
    if (dead.length) {
      h += '<p class="hint">سفارش‌هایی که نهایی نشدند:</p>' + dead.map(function (o) { return orderRow(o, false); }).join('');
    }
    return h + '</div>';
  }

  function ordersHTML(list) {
    if (!list.length) {
      return '<div class="panel-card"><h3>' + R.icon('bag') + ' سفارش‌هایِ من</h3>' +
        '<p class="hint">هنوز سفارشی نداری. اولین خریدت را شروع کن 🌸</p>' +
        '<a class="btn btn-primary" href="category.html">' + R.icon('shirt') + ' دیدنِ محصولات</a></div>';
    }
    return '<div class="panel-card"><h3>' + R.icon('bag') + ' سفارش‌هایِ من</h3>' +
      list.map(function (o) { return orderRow(o, false); }).join('') + '</div>';
  }

  /* ---------- تبِ سبد ---------- */
  function cartHTML() {
    var items = Cart.items();
    if (!items.length) {
      return '<div class="panel-card"><h3>' + R.icon('cart') + ' سبدِ خرید</h3>' +
        '<p class="hint">سبدت خالی است.</p>' +
        '<a class="btn btn-primary" href="category.html">' + R.icon('shirt') + ' دیدنِ محصولات</a></div>';
    }
    var rows = items.map(function (l) {
      var p = prod(l.id);
      var name = p ? p.name : l.id;
      var price = p ? p.price : 0;
      return '<a class="acc-cart-line" href="product.html?id=' + encodeURIComponent(l.id) + '">' +
          '<b>' + esc(name) + '</b>' +
          '<span>' + R.fa(l.qty) + ' عدد' + (l.size ? ' · سایزِ ' + esc(l.size) : '') + (l.color ? ' · ' + esc(l.color) : '') + '</span>' +
          '<span class="acc-price">' + R.faG(price * l.qty) + ' تومان</span>' +
        '</a>';
    }).join('');
    return '<div class="panel-card"><h3>' + R.icon('cart') + ' سبدِ نیمه‌تمام</h3>' + rows +
      '<a class="btn btn-primary btn-block" href="checkout.html">' + R.icon('credit-card') + ' ادامهٔ خرید</a></div>';
  }

  /* ---------- تبِ علاقه‌مندی‌ها ---------- */
  function wishHTML() {
    var ids = R.wishGet();
    if (!ids.length) {
      return '<div class="panel-card"><h3>' + R.icon('heart') + ' علاقه‌مندی‌ها</h3>' +
        '<p class="hint">هنوز چیزی را نشان‌نکردی. رویِ هر محصول، قلب را بزن.</p>' +
        '<a class="btn btn-ghost btn-block" href="wishlist.html">' + R.icon('heart') + ' صفحهٔ علاقه‌مندی‌ها</a></div>';
    }
    var rows = ids.map(function (id) {
      var p = prod(id);
      return '<a class="acc-cart-line" href="product.html?id=' + encodeURIComponent(id) + '">' +
          '<b>' + esc(p ? p.name : id) + '</b>' +
          (p ? '<span class="acc-price">' + R.faG(p.price) + ' تومان</span>' : '') +
        '</a>';
    }).join('');
    return '<div class="panel-card"><h3>' + R.icon('heart') + ' علاقه‌مندی‌ها</h3>' + rows +
      '<a class="btn btn-ghost btn-block" href="wishlist.html">' + R.icon('heart') + ' صفحهٔ علاقه‌مندی‌ها</a></div>';
  }

  /* ---------- تبِ حساب: ورود / ساختِ حساب / اطلاعات ---------- */
  function loginHTML() {
    var isReg = lmode === 'register';
    return '<div class="panel-card acc-login" id="accLogin">' +
      '<h3>' + R.icon('user') + (isReg ? ' ساختِ حساب' : ' ورود') + '</h3>' +
      '<div class="acc-login-tabs">' +
        '<button type="button" class="acc-login-tab' + (!isReg ? ' active' : '') + '" data-lmode="login">ورود</button>' +
        '<button type="button" class="acc-login-tab' + (isReg ? ' active' : '') + '" data-lmode="register">ساختِ حساب</button>' +
      '</div>' +
      (isReg ? '<div class="field"><label for="l-name">نام (اختیاری)</label><input id="l-name" type="text" autocomplete="name"></div>' : '') +
      '<div class="field"><label for="l-email">ایمیل</label><input id="l-email" type="email" dir="ltr" autocomplete="email" placeholder="you@example.com"></div>' +
      '<div class="field"><label for="l-pass">رمزِ عبور</label><input id="l-pass" type="password" dir="ltr" autocomplete="' + (isReg ? 'new-password' : 'current-password') + '" placeholder="دست‌کم ۶ نویسه"></div>' +
      '<button type="button" class="btn btn-primary btn-block" id="l-submit">' + (isReg ? 'ساختِ حساب' : 'ورود') + '</button>' +
      '<p class="hint" id="l-msg" style="display:none"></p>' +
      '<p class="hint">' + R.icon('info') + ' سفارش‌هایی که هنگامِ خرید با این ایمیل ثبت شوند، همین‌جا رویِ همهٔ دستگاه‌هایت دیده می‌شوند.</p>' +
    '</div>';
  }

  function profileHTML() {
    var nm = session.name || '';
    return '<div class="panel-card"><h3>' + R.icon('user') + ' حسابِ من</h3>' +
      '<div class="acc-profile-row">' + R.icon('user') + '<span>' + (nm ? esc(nm) : 'بدونِ نام') + '</span></div>' +
      '<div class="acc-profile-row">' + R.icon('pen') + '<b dir="ltr">' + esc(session.email) + '</b></div>' +
      '<button type="button" class="btn btn-ghost btn-block" id="logoutBtn" style="margin-top:12px">' + R.icon('arrow-left') + ' خروج از حساب</button>' +
      '</div>';
  }

  function walletHTML() {
    return '<div class="panel-card wallet-card"><h3>' + R.icon('wallet') + ' کیفِ پول</h3>' +
      '<div class="wallet-locked">' + R.icon('clock') +
        '<p>کیفِ پول با اتصالِ درگاهِ پرداختِ بانکی فعال می‌شود؛ آن‌گاه موجودی، برگشتِ وجه و اعتبارِ هدیه واقعی می‌شود.</p>' +
      '</div></div>';
  }

  /* ---------- رندر ---------- */
  function tabsHTML() {
    return '<div class="acctabs" role="tablist">' + TABS.map(function (t) {
      return '<button type="button" class="acctab' + (t.id === tab ? ' active' : '') + '" data-acctab="' + t.id + '" role="tab" aria-selected="' + (t.id === tab) + '">' +
        R.icon(t.ic) + ' ' + t.label + '</button>';
    }).join('') + '</div>';
  }

  function ordersTabHTML() {
    var list = mergedOrders();
    var h = '';
    if (!session) {
      h += '<div class="panel-card"><h3>' + R.icon('user') + ' سفارش‌هایت را همه‌جا دنبال کن</h3>' +
        '<p class="hint">با ورود با ایمیل، سفارش‌هایت رویِ همهٔ دستگاه‌ها یکی می‌شود. همین حالا هم بدونِ حساب، سفارش‌هایِ این گوشی را می‌بینی.</p>' +
        '<button type="button" class="btn btn-ghost btn-block" data-goto-tab="profile">ورود / ساختِ حساب</button></div>';
    }
    return h + unfinishedHTML(list) + ordersHTML(list);
  }

  function profileTabHTML() {
    if (!session) return loginHTML() + walletHTML();
    return profileHTML() + walletHTML();
  }

  function render() {
    var box = document.getElementById('accountBox');
    var body = '';
    if (tab === 'orders') body = ordersTabHTML();
    else if (tab === 'cart') body = cartHTML();
    else if (tab === 'wish') body = wishHTML();
    else body = profileTabHTML();
    box.innerHTML = tabsHTML() + '<div id="accTabBody">' + body + '</div>' +
      '<p class="hint acc-privacy">' + R.icon('shield') + ' حریمِ خصوصی: اطلاعاتِ ارسال و نشستِ تو فقط رویِ دستگاهِ خودت ذخیره می‌شود و رمزِ عبور هرگز به‌صورتِ خام ذخیره نمی‌شود.</p>';
    R.paintIcons();
  }

  /* ---------- رویدادها (تفویض، چون هر بار دوباره ساخته می‌شود) ---------- */
  function bind() {
    var box = document.getElementById('accountBox');
    box.addEventListener('click', function (e) {
      var t = e.target.closest('[data-acctab]');
      if (t) { tab = t.getAttribute('data-acctab'); render(); return; }
      var g = e.target.closest('[data-goto-tab]');
      if (g) { tab = g.getAttribute('data-goto-tab'); render(); return; }
      var lm = e.target.closest('[data-lmode]');
      if (lm) { lmode = lm.getAttribute('data-lmode'); render(); return; }
      if (e.target.closest('#l-submit')) { doAuth(); return; }
      if (e.target.closest('#logoutBtn')) { doLogout(); return; }
    });
    /* Enter در فرمِ ورود = دکمه */
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.closest && e.target.closest('.acc-login')) {
        var inp = e.target.closest('input');
        if (inp && inp.id !== 'l-submit') { e.preventDefault(); doAuth(); }
      }
    });
  }

  /* ---------- ورود / ثبت‌نام ---------- */
  function authMsg(text, ok) {
    var m = document.getElementById('l-msg');
    if (!m) return;
    m.textContent = text;
    m.style.display = '';
    m.style.color = ok ? 'var(--accent)' : '#e8536f';
  }

  function doAuth() {
    var email = (get('l-email') || '').trim().toLowerCase();
    var pass = get('l-pass') || '';
    var name = (get('l-name') || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { authMsg('ایمیل را درست بنویس.', false); return; }
    if (pass.length < 6) { authMsg('رمزِ عبور باید دست‌کم ۶ نویسه باشد.', false); return; }
    if (!window.NinaAPI) { authMsg('برایِ ورود اینترنت لازم است.', false); return; }
    authMsg('در حالِ …', true);
    var call = lmode === 'register'
      ? window.NinaAPI.register(email, pass, name)
      : window.NinaAPI.login(email, pass);
    call.then(function (r) {
      saveSession({ token: r.token, email: r.email, name: r.name || '' });
      serverOrders = null;
      tab = 'orders';
      render();
      refreshServer().then(render);
    }).catch(function (e) {
      authMsg(e.message || 'نشد؛ دوباره تلاش کن.', false);
    });
  }

  function doLogout() {
    var tk = session && session.token;
    saveSession(null);
    serverOrders = null;
    tab = 'profile';
    render();
    if (tk && window.NinaAPI) window.NinaAPI.logout(tk).catch(function () {});
  }

  /* ---------- خواندنِ سفارش‌هایِ سرور ---------- */
  function refreshServer() {
    if (!window.NinaAPI || !session) { serverOrders = serverOrders || []; return Promise.resolve(); }
    return window.NinaAPI.myOrders(session.token).then(function (r) {
      serverOrders = (r && r.orders) || [];
    }).catch(function (e) {
      /* نشستِ منقضی: پاک کن تا دوباره وارد شود */
      if (e && e.message && e.message.indexOf('وارد') !== -1) { saveSession(null); }
      serverOrders = serverOrders || [];
    });
  }

  /* ---------- هم‌گام‌سازیِ خودکارِ وضعیتِ سفارش‌هایِ محلی با سرور ---------- */
  var refreshing = false;
  function refreshStatuses() {
    if (!window.NinaAPI || refreshing) return;
    var list = Pay.myOrders().slice(0, 20);
    if (!list.length) return;
    refreshing = true;
    var done = 0;
    function finishOne() { if (++done === list.length) { refreshing = false; render(); } }
    list.forEach(function (o) {
      window.NinaAPI.status(o.code).then(function (r) {
        var cur = Pay.myOrderByCode(o.code);
        if (cur && (cur.status !== r.status || cur.tracking !== (r.tracking || '') || cur.note !== (r.note || ''))) {
          cur.status = r.status; cur.note = r.note || ''; cur.tracking = r.tracking || '';
          cur.updated = r.updated || cur.updated;
          Pay.putMyOrder(cur);
        }
      }).catch(function () {}).then(finishOne);
    });
  }

  function boot() {
    R.initTheme();
    R.bindBottomNav();
    R.registerSW();
    R.bindThemeToggle();
    R.paintIcons();
    var y = document.getElementById('year');
    if (y) y.textContent = R.fa(new Date().getFullYear());
    document.querySelectorAll('[data-site="name"]').forEach(function (el) { el.textContent = 'نینا شاپ'; });

    bind();
    R.fetchJSON('data/products.json').catch(function () { return []; }).then(function (ps) {
      products = ps || [];
      render();
      if (session) refreshServer().then(function () { render(); });
      refreshStatuses();
    });
    setInterval(function () {
      refreshStatuses();
      if (session) refreshServer().then(function () { if (tab === 'orders') render(); });
    }, 30000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        refreshStatuses();
        if (session) refreshServer().then(function () { if (tab === 'orders') render(); });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else { boot(); }
})();
