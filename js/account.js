/* ============================================================
   بانویی — js/account.js  (پنلِ کاربریِ مشتری)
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
  var lmode = 'phone';         /* v60: 'phone' (کدِ پیامکی) یا 'email' */
  var otp = null;              /* {phone, resendAt} هنگامِ انتظارِ کد */
  var editingProfile = false;  /* فرمِ ویرایشِ مشخصات باز است */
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

  /* ---------- تبِ حساب: ورود با موبایل (کدِ پیامکی) یا ایمیل ---------- */
  function profileComplete(s) {
    return !!(s && s.name && s.family && s.nationalId);
  }
  function loginHTML() {
    var isMail = lmode === 'email';
    var h = '<div class="panel-card acc-login" id="accLogin">' +
      '<h3>' + R.icon('user') + ' ورود</h3>' +
      '<div class="acc-login-tabs">' +
        '<button type="button" class="acc-login-tab' + (!isMail ? ' active' : '') + '" data-lmode="phone">با موبایل</button>' +
        '<button type="button" class="acc-login-tab' + (isMail ? ' active' : '') + '" data-lmode="email">با ایمیل</button>' +
      '</div>';
    if (!isMail) {
      if (!otp) {
        h += '<div class="field"><label for="l-phone">شمارهٔ موبایل</label>' +
          '<input id="l-phone" type="tel" dir="ltr" inputmode="numeric" autocomplete="tel" placeholder="09123456789"></div>' +
          '<button type="button" class="btn btn-primary btn-block" id="otpSend">دریافتِ کدِ تأیید</button>' +
          '<p class="hint">' + R.icon('info') + ' کدِ ۶ رقمی پیامک می‌شود؛ با همان شماره وارد می‌شوی و سفارش‌هایت همه‌جا دیده می‌شود.</p>';
      } else {
        h += '<p class="hint">کدِ تأیید به <b dir="ltr">' + esc(otp.phone) + '</b> پیامک شد. ' +
          '<a href="#" id="otpChange">تغییرِ شماره</a></p>' +
          '<div class="field"><label for="l-code">کدِ ۶ رقمی</label>' +
          '<input id="l-code" type="text" dir="ltr" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="﹘﹘﹘﹘﹘﹘"></div>' +
          '<button type="button" class="btn btn-primary btn-block" id="otpVerify">ورود</button>' +
          '<button type="button" class="btn btn-ghost btn-block" id="otpResend"' + (otp.resendAt > Date.now() ? ' disabled' : '') + '>ارسالِ دوبارهٔ کد</button>';
      }
    } else {
      h += '<div class="field"><label for="l-email">ایمیل</label><input id="l-email" type="email" dir="ltr" autocomplete="email" placeholder="you@example.com"></div>' +
        '<div class="field"><label for="l-pass">رمزِ عبور</label><input id="l-pass" type="password" dir="ltr" autocomplete="current-password" placeholder="دست‌کم ۶ نویسه"></div>' +
        '<button type="button" class="btn btn-primary btn-block" id="l-submit">ورود</button>';
    }
    return h + '<p class="hint" id="l-msg" style="display:none"></p></div>';
  }

  /* فرمِ مشخصاتِ شخصی: هم برایِ تکمیلِ ثبت‌نام هم ویرایشِ بعدی */
  function profileFormHTML(p, title, submitLabel) {
    p = p || {};
    return '<div class="panel-card" id="profileForm">' +
      '<h3>' + R.icon('pen') + ' ' + title + '</h3>' +
      '<div class="field"><label for="p-name">نام</label><input id="p-name" type="text" autocomplete="given-name" value="' + esc(p.name || '') + '"></div>' +
      '<div class="field"><label for="p-family">نام خانوادگی</label><input id="p-family" type="text" autocomplete="family-name" value="' + esc(p.family || '') + '"></div>' +
      '<div class="field"><label for="p-nid">کد ملی (۱۰ رقم، بدونِ خط تیره)</label><input id="p-nid" type="text" dir="ltr" inputmode="numeric" maxlength="10" value="' + esc(p.nationalId || '') + '"></div>' +
      '<div class="field"><label for="p-card">شمارهٔ کارت برایِ بازگشتِ وجه (اختیاری)</label><input id="p-card" type="text" dir="ltr" inputmode="numeric" maxlength="19" placeholder="6037XXXXXXXXXXXX" value="' + esc(p.cardNumber || '') + '"></div>' +
      '<div class="field"><label for="p-email">ایمیل (اختیاری)</label><input id="p-email" type="email" dir="ltr" autocomplete="email" placeholder="you@example.com" value="' + esc(p.email || '') + '"></div>' +
      '<label class="field" style="display:flex;gap:8px;align-items:flex-start"><input id="p-accept" type="checkbox" style="width:auto;margin-top:4px">' +
      '<span style="font-size:13px">صحتِ اطلاعاتِ بالا را تأیید می‌کنم و می‌پذیرم که در خریدهایِ بعدی برایِ بازگشتِ وجه و پیگیریِ سفارش از آن‌ها استفاده می‌شود.</span></label>' +
      '<button type="button" class="btn btn-primary btn-block" id="profileSave">' + submitLabel + '</button>' +
      (editingProfile ? '<button type="button" class="btn btn-ghost btn-block" id="profileCancel">انصراف</button>' : '') +
      '<p class="hint" id="p-msg" style="display:none"></p>' +
      '<p class="hint">' + R.icon('shield') + ' کد ملی و شمارهٔ کارت فقط رویِ سرورِ فروشگاه ذخیره می‌شود و برایِ بازگشتِ وجه و مطابقتِ هویت به‌کار می‌رود.</p>' +
      '</div>';
  }

  function profileHTML() {
    var s = session;
    var who = (s.name || s.family) ? esc((s.name || '') + ' ' + (s.family || '')) : 'بدونِ نام';
    var idline = s.phone
      ? '<div class="acc-profile-row">' + R.icon('phone') + '<b dir="ltr">' + esc(s.phone) + '</b></div>'
      : '<div class="acc-profile-row">' + R.icon('pen') + '<b dir="ltr">' + esc(s.email || '') + '</b></div>';
    var cardMask = s.cardNumber ? '**** **** **** ' + esc(s.cardNumber.slice(-4)) : 'ثبت نشده';
    var need = profileComplete(s) ? '' :
      '<p class="hint" style="color:#e8536f">مشخصاتت کامل نیست؛ برایِ پیگیریِ بهترِ سفارش و بازگشتِ وجه، فرمِ زیر را پر کن.</p>';
    return '<div class="panel-card"><h3>' + R.icon('user') + ' حسابِ من</h3>' +
      '<div class="acc-profile-row">' + R.icon('user') + '<span>' + who + '</span></div>' +
      idline +
      '<div class="acc-profile-row">' + R.icon('shield') + '<span>کدِ ملی: ' + esc(s.nationalId || 'ثبت نشده') + '</span></div>' +
      '<div class="acc-profile-row">' + R.icon('wallet') + '<span>کارتِ بازگشتِ وجه: <span dir="ltr">' + cardMask + '</span></span></div>' +
      '<button type="button" class="btn btn-ghost btn-block" id="profileEdit" style="margin-top:12px">' + R.icon('pen') + ' ویرایشِ مشخصات</button>' +
      '<button type="button" class="btn btn-ghost btn-block" id="logoutBtn">' + R.icon('arrow-left') + ' خروج از حساب</button>' +
      '</div>' + need + (editingProfile ? profileFormHTML(s, 'ویرایشِ مشخصات', 'ذخیره') : '');
  }

  function regHTML() {
    return profileFormHTML(session, 'تکمیلِ ثبت‌نام', 'ذخیره و ادامه');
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
        '<p class="hint">با ورود با شمارهٔ موبایل یا ایمیل، سفارش‌هایت رویِ همهٔ دستگاه‌ها یکی می‌شود. همین حالا هم بدونِ حساب، سفارش‌هایِ این گوشی را می‌بینی.</p>' +
        '<button type="button" class="btn btn-ghost btn-block" data-goto-tab="profile">ورود / ساختِ حساب</button></div>';
    }
    return h + unfinishedHTML(list) + ordersHTML(list);
  }

  function profileTabHTML() {
    if (!session) return loginHTML() + walletHTML();
    if (!profileComplete(session)) return regHTML() + walletHTML();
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
      if (lm) { lmode = lm.getAttribute('data-lmode'); otp = null; render(); return; }
      if (e.target.closest('#otpSend')) { doOtpSend(); return; }
      if (e.target.closest('#otpVerify')) { doOtpVerify(); return; }
      if (e.target.closest('#otpResend')) { doOtpSend(true); return; }
      if (e.target.closest('#otpChange')) { e.preventDefault(); otp = null; render(); return; }
      if (e.target.closest('#l-submit')) { doAuth(); return; }
      if (e.target.closest('#profileSave')) { doProfileSave(); return; }
      if (e.target.closest('#profileEdit')) { editingProfile = true; render(); return; }
      if (e.target.closest('#profileCancel')) { editingProfile = false; render(); return; }
      if (e.target.closest('#logoutBtn')) { doLogout(); return; }
    });
    /* Enter در فرم‌ها = دکمهٔ اصلیِ همان فرم */
    box.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || !e.target.closest || !e.target.closest('input')) return;
      e.preventDefault();
      if (e.target.closest('#profileForm')) { doProfileSave(); return; }
      if (document.getElementById('l-code')) { doOtpVerify(); return; }
      if (document.getElementById('l-phone')) { doOtpSend(); return; }
      if (e.target.closest('.acc-login')) { doAuth(); }
    });
  }

  /* ---------- ورود با موبایل (کدِ پیامکی) ---------- */
  function authMsg(text, ok) {
    var m = document.getElementById('l-msg');
    if (!m) return;
    m.textContent = text;
    m.style.display = '';
    m.style.color = ok ? 'var(--accent)' : '#e8536f';
  }
  function profMsg(text, ok) {
    var m = document.getElementById('p-msg');
    if (!m) return;
    m.textContent = text;
    m.style.display = '';
    m.style.color = ok ? 'var(--accent)' : '#e8536f';
  }

  function faDigits(s) {
    return String(s || '')
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
  }
  function normPhoneFa(s) {
    var p = faDigits(s).replace(/[^0-9]/g, '');
    if (p.indexOf('98') === 0 && p.length === 12) p = '0' + p.slice(2);
    else if (p.indexOf('9') === 0 && p.length === 10) p = '0' + p;
    return /^09[0-9]{9}$/.test(p) ? p : '';
  }

  var resendTicker = null;
  function startResendTicker() {
    if (resendTicker) clearInterval(resendTicker);
    resendTicker = setInterval(function () {
      var b = document.getElementById('otpResend');
      if (!b || !otp) { if (resendTicker) { clearInterval(resendTicker); resendTicker = null; } return; }
      var left = Math.ceil((otp.resendAt - Date.now()) / 1000);
      if (left > 0) { b.disabled = true; b.textContent = 'ارسالِ دوبارهٔ کد (' + R.fa(left) + ')'; }
      else { b.disabled = false; b.textContent = 'ارسالِ دوبارهٔ کد'; clearInterval(resendTicker); resendTicker = null; }
    }, 1000);
  }

  function doOtpSend(resend) {
    if (!window.NinaAPI) { authMsg('برایِ ورود اینترنت لازم است.', false); return; }
    var phone = resend && otp ? otp.phone : normPhoneFa(get('l-phone') || '');
    if (!resend && !phone) { authMsg('شمارهٔ موبایل را درست بنویس (مثلِ 09123456789).', false); return; }
    authMsg('در حالِ ارسالِ کد…', true);
    window.NinaAPI.otpRequest(phone).then(function () {
      otp = { phone: phone, resendAt: Date.now() + 60000 };
      render();
      startResendTicker();
    }).catch(function (e) {
      authMsg(e.message || 'کد فرستاده نشد؛ دوباره تلاش کن.', false);
    });
  }

  function doOtpVerify() {
    if (!otp) { render(); return; }
    var code = faDigits(get('l-code') || '').replace(/[^0-9]/g, '');
    if (code.length !== 6) { authMsg('کدِ ۶ رقمی را وارد کن.', false); return; }
    authMsg('در حالِ بررسیِ کد…', true);
    window.NinaAPI.otpVerify(otp.phone, code).then(function (r) {
      session = {
        token: r.token, key: r.phone, phone: r.phone,
        name: r.name || '', family: r.family || '',
        nationalId: '', cardNumber: '', email: ''
      };
      otp = null; serverOrders = null;
      tab = r.isNew || !r.profileComplete ? 'profile' : 'orders';
      render();
      refreshProfile().then(function () { render(); refreshServer().then(render); });
    }).catch(function (e) {
      authMsg(e.message || 'کد درست نیست.', false);
    });
  }

  /* خواندنِ تازهٔ مشخصات از سرور و ماندنِ آن در نشستِ محلی */
  function refreshProfile() {
    if (!window.NinaAPI || !session) return Promise.resolve();
    return window.NinaAPI.me(session.token).then(function (r) {
      session.name = r.name || session.name || '';
      session.family = r.family || '';
      session.nationalId = r.nationalId || '';
      session.cardNumber = r.cardNumber || '';
      session.phone = r.phone || session.phone || '';
      session.email = r.email || session.email || '';
      saveSession(session);
    }).catch(function () {});
  }

  /* ---------- ثبت‌نام / ویرایشِ مشخصاتِ شخصی ---------- */
  function doProfileSave() {
    if (!window.NinaAPI || !session) return;
    var name = (get('p-name') || '').trim();
    var family = (get('p-family') || '').trim();
    var nid = faDigits(get('p-nid') || '').replace(/[^0-9]/g, '');
    var card = faDigits(get('p-card') || '').replace(/[^0-9]/g, '');
    var email = (get('p-email') || '').trim().toLowerCase();
    var accept = document.getElementById('p-accept');
    if (!name || !family) { profMsg('نام و نام خانوادگی را بنویس.', false); return; }
    if (!/^[0-9]{10}$/.test(nid)) { profMsg('کد ملی باید ۱۰ رقم باشد.', false); return; }
    if (card && !/^[0-9]{16}$/.test(card)) { profMsg('شمارهٔ کارت باید ۱۶ رقم باشد.', false); return; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { profMsg('ایمیل را درست بنویس.', false); return; }
    if (accept && !accept.checked) { profMsg('تأییدِ صحتِ اطلاعات لازم است.', false); return; }
    profMsg('در حالِ ذخیره…', true);
    var wasReg = !profileComplete(session);
    window.NinaAPI.updateProfile(session.token, {
      name: name, family: family, nationalId: nid, cardNumber: card, email: email
    }).then(function () {
      session.name = name; session.family = family;
      session.nationalId = nid; session.cardNumber = card;
      if (email) session.email = email;
      editingProfile = false;
      saveSession(session);
      tab = wasReg ? 'orders' : 'profile';
      render();
      refreshProfile().then(render);
    }).catch(function (e) {
      profMsg(e.message || 'ذخیره نشد؛ دوباره تلاش کن.', false);
    });
  }

  /* ---------- ورود با ایمیل (حساب‌هایِ قدیمی) ---------- */
  function doAuth() {
    var email = (get('l-email') || '').trim().toLowerCase();
    var pass = get('l-pass') || '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { authMsg('ایمیل را درست بنویس.', false); return; }
    if (pass.length < 6) { authMsg('رمزِ عبور باید دست‌کم ۶ نویسه باشد.', false); return; }
    if (!window.NinaAPI) { authMsg('برایِ ورود اینترنت لازم است.', false); return; }
    authMsg('در حالِ …', true);
    window.NinaAPI.login(email, pass).then(function (r) {
      session = { token: r.token, key: r.email, email: r.email, name: r.name || '', family: '', nationalId: '', cardNumber: '', phone: '' };
      serverOrders = null;
      tab = 'orders';
      render();
      refreshProfile().then(function () { render(); refreshServer().then(render); });
    }).catch(function (e) {
      authMsg(e.message || 'نشد؛ دوباره تلاش کن.', false);
    });
  }

  function doLogout() {
    var tk = session && session.token;
    saveSession(null);
    session = null;
    otp = null;
    editingProfile = false;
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
    document.querySelectorAll('[data-site="name"]').forEach(function (el) { el.textContent = 'بانویی'; });

    bind();
    /* نشستِ موجود: مشخصاتش را از سرور تازه کن (کد ملی، کارت، موبایل) */
    if (session) {
      refreshProfile().then(function () { render(); });
    }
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
