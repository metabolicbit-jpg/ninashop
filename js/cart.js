/* ============================================================
   بانویی — js/cart.js  (سبدِ خریدِ مشترک)
   سبد فقط در مرورگرِ خودِ مشتری می‌ماند (localStorage)؛
   هیچ سروری در کار نیست و هیچ داده‌ای جایی فرستاده نمی‌شود.
   ============================================================ */
(function () {
  'use strict';
  var R = window.Nina;
  var KEY = 'nina_v1_cart';

  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (e) { return []; }
  }
  function save(items) {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch (e) {}
    announce();
  }
  /* همهٔ صفحه‌هایِ باز خبر می‌گیرند تا شمارندهٔ سبد تازه شود */
  function announce() {
    try { window.dispatchEvent(new CustomEvent('nina:cart')); } catch (e) {}
  }

  /* کلیدِ خطِ سبد: همان محصول با سایز/رنگِ متفاوت، دو خطِ جدا است */
  function lineKey(id, size, color) {
    return id + '|' + (size || '') + '|' + (color || '');
  }

  function items() { return load(); }

  function count() {
    return load().reduce(function (s, it) { return s + (Number(it.qty) || 0); }, 0);
  }

  function add(id, qty, size, color, name) {
    qty = Math.max(1, Number(qty) || 1);
    var list = load();
    var k = lineKey(id, size, color);
    var line = list.filter(function (it) { return lineKey(it.id, it.size, it.color) === k; })[0];
    if (line) line.qty = (Number(line.qty) || 0) + qty;
    else list.push({ id: id, qty: qty, size: size || '', color: color || '' });
    save(list);
    addedFx(name);
  }

  /* ---------- جلوهٔ «به سبد اضافه شد» ----------
     دکمهٔ سبد (سربرگ یا تبِ وسطِ ناوبریِ پایین) یک جهشِ کوچک می‌کند و
     توستیِ هم‌تمِ سایت پایینِ صفحه می‌آید: «نامِ محصول به سبد اضافه شد» */
  function bumpCartBtn() {
    var el = document.querySelector('.cart-btn') || document.querySelector('.bottom-nav a.cart-tab');
    if (!el) return;
    el.classList.remove('bump');
    void el.offsetWidth;   /* شروعِ دوبارهٔ انیمیشن حتی اگر تازه انجام شده باشد */
    el.classList.add('bump');
    setTimeout(function () { el.classList.remove('bump'); }, 700);
  }

  function showToast(name) {
    var t = document.getElementById('ninaCartToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'ninaCartToast';
      t.className = 'cart-toast';
      t.setAttribute('role', 'status');
      t.innerHTML = '<span class="ct-ic">' + R.icon('bag') + '</span><span class="ct-txt"></span>';
      document.body.appendChild(t);
    }
    t.querySelector('.ct-txt').innerHTML =
      '<b>' + (name ? R.esc(name) : 'محصول') + '</b> به سبدِ خرید اضافه شد';
    t.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  function addedFx(name) {
    bumpCartBtn();
    showToast(name);
  }

  function setQty(id, size, color, qty) {
    var list = load();
    var k = lineKey(id, size, color);
    if ((Number(qty) || 0) <= 0) {
      list = list.filter(function (it) { return lineKey(it.id, it.size, it.color) !== k; });
    } else {
      list.forEach(function (it) {
        if (lineKey(it.id, it.size, it.color) === k) it.qty = Number(qty);
      });
    }
    save(list);
  }

  function remove(id, size, color) { setQty(id, size, color, 0); }

  function clear() { save([]); }

  /* جمعِ سبد بر اساسِ قیمتِ لحظه‌ایِ محصولات */
  function total(products) {
    return load().reduce(function (s, it) {
      var p = (products || []).filter(function (x) { return x.id === it.id; })[0];
      return s + (p ? Number(p.price) * Number(it.qty) : 0);
    }, 0);
  }

  /* ---------- دکمهٔ سبد در سربرگِ همهٔ صفحه‌ها ---------- */
  function paintBadge() {
    var n = count();
    var el = document.querySelector('.cart-btn .cart-count');
    if (el) {
      el.textContent = R.fa(n);
      el.style.display = n ? '' : 'none';
    }
    /* v40 — آیکنِ سبد: خالی = خطی، پر = توپُرِ هم‌تم؛ هم در سربرگ هم در تبِ
       ناوبریِ پایین، تا از یک نگاه معلوم باشد سبد چیزی دارد یا نه */
    paintCartIcon(document.querySelector('.cart-btn'), n);
    paintCartIcon(document.querySelector('.bottom-nav a.cart-tab'), n);
  }

  function paintCartIcon(t, n) {
    if (!t) return;
    var want = n > 0 ? 'bag-full' : 'bag';
    t.classList.toggle('has-items', n > 0);
    var holder = t.querySelector('i[data-ic]');
    if (holder) {
      /* v40 — بدونِ رقابت با paintIcons: اگر آیکنِ درست هنوز در نگهدارنده نیست،
         همین‌جا گذاشته می‌شود و icDone می‌گیرد تا paintIcons بعدی رویش
         نسخهٔ خطیِ خالی را ننویسد */
      if (holder.getAttribute('data-ic') !== want || !holder.firstElementChild) {
        holder.setAttribute('data-ic', want);
        holder.innerHTML = R.icon(want);
        holder.dataset.icDone = '1';
      }
      /* تبِ ناوبریِ پایین شمارندهٔ خودش را دارد (سربرگ در موبایل پنهان است) */
      var pill = holder.querySelector('.tab-count');
      if (n > 0) {
        if (!pill) {
          pill = document.createElement('span');
          pill.className = 'tab-count';
          holder.appendChild(pill);
        }
        pill.textContent = R.fa(n);
      } else if (pill) pill.remove();
      return;
    }
    var svg = t.querySelector('svg.ic');
    if (svg && svg.getAttribute('data-ic') !== want) {
      var fresh = document.createElement('span');
      fresh.innerHTML = R.icon(want);
      var next = fresh.firstChild;
      if (next) {
        next.setAttribute('data-ic', want);
        svg.parentNode.replaceChild(next, svg);
      }
    }
  }

  function injectHeaderBtn() {
    /* v40 — فقط در صفحه‌هایی که دکمهٔ سبدِ سربرگ دارند (پرچمِ NINA_HEADER_CART)؛
       در بقیهٔ صفحه‌ها سبد در تبِ وسطِ ناوبریِ پایین است و سربرگ نباید شلوغ شود */
    if (window.NINA_HEADER_CART !== true) return;
    var box = document.querySelector('.header-actions');
    if (!box || box.querySelector('.cart-btn')) return;
    var a = document.createElement('a');
    a.className = 'icon-btn cart-btn';
    a.href = 'checkout.html';
    a.setAttribute('aria-label', 'سبدِ خرید و پرداخت');
    a.innerHTML = R.icon('bag') + '<span class="cart-count"></span>';
    box.insertBefore(a, box.firstChild);
    paintBadge();
  }

  document.addEventListener('DOMContentLoaded', injectHeaderBtn);
  /* تبِ سبدِ ناوبریِ پایین هم باید در هر بارِ باز شدنِ صفحه رنگِ درست بگیرد،
     حتی در صفحه‌هایی که دکمهٔ سبدِ سربرگ ندارند */
  document.addEventListener('DOMContentLoaded', paintBadge);
  window.addEventListener('nina:cart', paintBadge);
  window.addEventListener('storage', function (e) { if (e.key === KEY) paintBadge(); });

  window.Nina.Cart = {
    items: items, count: count, add: add, setQty: setQty,
    remove: remove, clear: clear, total: total, lineKey: lineKey,
    paintBadge: paintBadge
  };
})();
