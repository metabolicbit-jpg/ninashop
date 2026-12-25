/* ============================================================
   بانویی — js/product.js  (صفحهٔ محصول + اسکیمای Product)
   ============================================================ */
(function () {
  'use strict';
  var R = window.Nina;

  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* ترتیبِ سایزها: از کوچک به بزرگ (مشترک با app.js — همین نسخه اینجا هم هست) */
  var SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'XXXL', '4XL', '5XL', '6XL'];
  function sizeKey(s) {
    var up = String(s).trim().toUpperCase().replace('XXXL', '3XL').replace('XXL', '2XL');
    var i = SIZE_ORDER.indexOf(up.replace('2XL', 'XXL'));
    if (i === -1) {
      var m = String(s).match(/\d+/);
      return m ? 1000 + Number(m[0]) : 2000;
    }
    return i;
  }
  function sortedSizes(p) {
    return (p.sizes || []).slice().sort(function (a, b) { return sizeKey(a) - sizeKey(b); });
  }

  function colorChip(c) {
    if (typeof c === 'string') c = { name: c, hex: '' };
    var dot = c.hex ? '<span class="color-dot" style="background:' + R.esc(c.hex) + '"></span>' : '';
    return '<button type="button" class="chip color-chip" data-color="' + R.esc(c.name) + '">' + dot + R.esc(c.name) + '</button>';
  }

  /* ============================================================
     v69 — راهنمایِ سایز: دکمه + پاپ‌آپِ تب‌دارِ نرم و سریع
     - محصول می‌تواند راهنمایِ خودش را داشته باشد: p.guide = [{t, b, img}]
       (در پنلِ مدیریت، در ویرایشگرِ محصول ساخته می‌شود)
     - اگر محصول راهنمایِ خودش را نداشته باشد، سوتین و شورت
       راهنمایِ پیش‌فرضِ زیبایِ همین‌جا را می‌گیرند.
     ============================================================ */
  var GUIDE_SVG = {
    /* سوتین: نوارِ متر زیرِ سینه و رویِ برجسته‌ترین قسمت */
    bra: '<svg class="guide-svg" viewBox="0 0 260 130" aria-hidden="true">' +
      '<path d="M55 34c8-10 26-14 40-8 6 3 10 8 12 14l3 14c1 5-2 9-7 9H64c-8 0-13-6-12-14z" />' +
      '<path d="M205 34c-8-10-26-14-40-8-6 3-10 8-12 14l-3 14c-1 5 2 9 7 9h39c8 0 13-6 12-14z" />' +
      '<path d="M110 40h40" /><path d="M52 63c-10 2-18 8-20 16m176-16c10 2 18 8 20 16" />' +
      '<path d="M32 79h196" stroke-dasharray="5 4"/>' +
      '<path d="M32 96v-12m0 12h196m0-12v12" />' +
      '<text x="130" y="116" text-anchor="middle">زیرِ سینه — مماس با خطِ زیرِ سوتین</text>' +
      '<path d="M20 30v36" stroke-dasharray="4 4"/>' +
      '<text x="14" y="24" text-anchor="start" font-size="10">رویِ سینه</text>' +
      '</svg>',
    /* شورت: عرضِ کمر (افقی) و قدِ فاق (عمودی) */
    brief: '<svg class="guide-svg" viewBox="0 0 240 150" aria-hidden="true">' +
      '<path d="M50 30h140c-6 22-14 38-30 52-12 10-20 24-24 40h-32c-4-16-12-30-24-40-16-14-24-30-30-52z"/>' +
      '<path d="M70 22v16m0-16h100m0 0v16" />' +
      '<text x="120" y="14" text-anchor="middle">عرضِ کمر</text>' +
      '<path d="M206 60h-12m12 0v52m0 0h-12" />' +
      '<text x="216" y="90" text-anchor="middle" font-size="11">قدِ فاق</text>' +
      '</svg>'
  };
  /* جدولِ سایزِ سوتین (سانتی‌متر، سایزبندیِ اروپایی): [زیرِ سینه، [رویِ سینه، سایز]...] */
  var BRA_TABLE = [
    ['63–68', [['80–83', '65A']]],
    ['68–72', [['80', '70A'], ['82.5', '70B'], ['85', '70C'], ['87.5', '70D']]],
    ['73–77', [['85', '75A'], ['87.5', '75B'], ['90', '75C'], ['92.5', '75D']]],
    ['78–82', [['90', '80A'], ['92.5', '80B'], ['95', '80C'], ['97.5', '80D']]],
    ['83–87', [['95', '85A'], ['97.5', '85B'], ['100', '85C'], ['102.5', '85D']]],
    ['88–92', [['100', '90A'], ['102.5', '90B'], ['105', '90C'], ['107.5', '90D']]],
    ['93–97', [['105', '95A'], ['107.5', '95B'], ['110', '95C'], ['112.5', '95D']]],
    ['98–102', [['110', '100A'], ['112.5', '100B'], ['115', '100C'], ['117.5', '100D']]],
    ['103–107', [['115', '105A'], ['117.5', '105B'], ['120', '105C'], ['122.5', '105D']]]
  ];
  var GUIDE_BRA = [
    { t: 'اندازه‌گیری', svg: 'bra',
      b: 'گامِ اول: زیرِ سینه را اندازه بگیر\n' +
         '- یک سوتینِ راحت بپوش و متر را دقیقاً مماس با خطِ زیرِ سوتین، دورِ قفسهٔ سینه بچرخان.\n' +
         '- متر باید تمامِ دور صاف باشد: نه پیچ‌خورده، نه کشیده.\n' +
         '- متر را نه خیلی شل و نه خیلی سفت نگه دار؛ مقابلِ آینه این کار راحت‌تر است.\n' +
         'گامِ دوم: کاپِ سینه (رویِ سینه) را اندازه بگیر\n' +
         '- همچنان با سوتین، متر را رویِ برجسته‌ترین قسمتِ سینه بچرخان.\n' +
         '- این‌جا هم متر باید تمامِ دور صاف و بدونِ کشیدگی باشد.\n' +
         'حالا دو عددِ تو را در تبِ «جدولِ سایز» پیدا کن.' },
    { t: 'جدولِ سایز', table: 'bra',
      b: 'اندازه‌ها به سانتی‌متر و سایزِ سوتین‌ها اروپایی (EUR) است.\nبرایِ رویِ سینه، برجسته‌ترین قسمت را اندازه بگیر.' },
    { t: 'اندازه‌گیریِ شورت', svg: 'brief',
      b: 'یکی از شورت‌هایِ خودت را بردار و اندازه را مطابقِ آن به دست بیاور؛ شورتی را انتخاب کن که کمتر شسته شده و خاصیتِ کشِ آن از بین نرفته باشد.\n' +
         '- شورت را کاملاً صاف رویِ سطح پهن کن، بدونِ اینکه کشیده شود.\n' +
         '- عرضِ کمر: بالاترین بخشِ شورت را با متر یا خط‌کش اندازه بگیر و یادداشت کن.\n' +
         '- قدِ فاق: فاصلهٔ بالاترین بخشِ شورت از ناحیهٔ کمر تا پایین‌ترین بخشِ فاق را اندازه بگیر.\n' +
         '- این دو عدد را با اندازه‌هایِ درج‌شده در توضیحاتِ همین محصول مقایسه کن.' }
  ];
  var GUIDE_BRIEF = [GUIDE_BRA[2]];
  function guideFor(p) {
    if (p.guide && p.guide.length) return p.guide;
    var c = p.category || '';
    if (c.indexOf('سوتین') > -1) return GUIDE_BRA;
    if (c.indexOf('شورت') > -1) return GUIDE_BRIEF;
    return null;
  }
  function guideBodyHTML(t) {
    var html = '';
    if (t.img) html += '<img class="guide-img" src="' + R.esc(t.img) + '" alt="' + R.esc(t.t || 'راهنما') + '" loading="lazy">';
    if (t.svg && GUIDE_SVG[t.svg]) html += GUIDE_SVG[t.svg];
    if (t.table === 'bra') {
      html += '<div class="guide-table-wrap"><table class="guide-table"><thead><tr>' +
        '<th>سایزِ سوتین</th><th>رویِ سینه</th><th>زیرِ سینه</th></tr></thead><tbody>';
      BRA_TABLE.forEach(function (band) {
        band[1].forEach(function (row, ri) {
          html += '<tr>' +
            (ri === 0 ? '<td rowspan="' + band[1].length + '" class="band">' + band[0] + '</td>' : '') +
            '<td>' + row[0] + '</td><td>' + row[1] + '</td></tr>';
        });
      });
      html += '</tbody></table></div>';
    }
    if (t.b) {
      var inUl = false;
      String(t.b).split('\n').forEach(function (line) {
        line = line.trim();
        if (!line) return;
        if (line.charAt(0) === '-') {
          if (!inUl) { html += '<ul>'; inUl = true; }
          html += '<li>' + R.esc(line.slice(1).trim()) + '</li>';
        } else {
          if (inUl) { html += '</ul>'; inUl = false; }
          html += '<p>' + R.esc(line) + '</p>';
        }
      });
      if (inUl) html += '</ul>';
    }
    return html;
  }
  function openGuide(tabs) {
    var ov = document.createElement('div');
    ov.className = 'guide-overlay';
    ov.innerHTML =
      '<div class="guide-sheet" role="dialog" aria-modal="true" aria-label="راهنمایِ سایز">' +
        '<div class="guide-head"><b>' + R.icon('ruler') + ' راهنمایِ سایز</b>' +
          '<button type="button" class="guide-close" aria-label="بستن">' + R.icon('x') + '</button></div>' +
        '<div class="guide-tabs">' + tabs.map(function (t, i) {
          return '<button type="button" class="guide-tab' + (i === 0 ? ' active' : '') + '" data-gt="' + i + '">' + R.esc(t.t || 'تبِ ' + (i + 1)) + '</button>';
        }).join('') + '</div>' +
        '<div class="guide-body"></div>' +
      '</div>';
    document.body.appendChild(ov);
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () { requestAnimationFrame(function () { ov.classList.add('open'); }); });
    var body = ov.querySelector('.guide-body');
    function show(i) {
      body.classList.remove('in');
      body.innerHTML = guideBodyHTML(tabs[i]) || '<p class="guide-empty">این تب خالی است.</p>';
      body.scrollTop = 0;
      requestAnimationFrame(function () { body.classList.add('in'); });
    }
    function closeGuide() {
      ov.classList.remove('open');
      document.body.style.overflow = '';
      setTimeout(function () { ov.remove(); }, 200);
    }
    ov.addEventListener('click', function (e) { if (e.target === ov) closeGuide(); });
    ov.querySelector('.guide-close').addEventListener('click', closeGuide);
    ov.querySelectorAll('.guide-tab').forEach(function (b) {
      b.addEventListener('click', function () {
        ov.querySelectorAll('.guide-tab').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        show(Number(b.getAttribute('data-gt')));
      });
    });
    show(0);
  }


  function coverStyle(p) {
    var a = (p.cover && p.cover[0]) || '#f8c8d8';
    var b = (p.cover && p.cover[1]) || '#fde8ef';
    return 'background:linear-gradient(135deg,' + a + ',' + b + ')';
  }

  /* پیامِ سفارشِ آماده: با انتخابِ سایز و رنگ، خودکار کامل می‌شود */
  function orderMsg(p, size, color) {
    var msg = 'سلام! «' + p.name + '»';
    if (size) msg += ' سایزِ ' + size;
    if (color) msg += ' رنگِ ' + color;
    msg += ' را می‌خواهم.';
    return R.rtlFix(msg);
  }
  function orderLink(p, site, size, color) {
    var wa = (site.channels && site.channels.whatsapp) || '';
    if (wa) return wa + '?text=' + encodeURIComponent(orderMsg(p, size, color));
    var tg = (site.channels && site.channels.telegram) || '';
    if (tg) return tg;
    return (site.channels && site.channels.instagram) || '#';
  }

  function render(p, site, all) {
    document.title = p.name + ' | ' + (site.name || 'بانویی');
    var desc = (p.desc || '').slice(0, 155);
    var m = document.querySelector('meta[name="description"]');
    if (m) m.setAttribute('content', desc);
    var og = document.querySelector('meta[property="og:title"]');
    if (og) og.setAttribute('content', p.name + ' | ' + site.name);
    var ogd = document.querySelector('meta[property="og:description"]');
    if (ogd) ogd.setAttribute('content', desc);
    var ogu = document.querySelector('meta[property="og:url"]');
    if (ogu) ogu.setAttribute('content', (site.domain || '') .replace(/\/$/, '') + '/product.html?id=' + encodeURIComponent(p.id));
    /* canonicalِ هر محصول با شناسهٔ خودش: بدونِ این، گوگل همهٔ محصولات را
       نسخهٔ تکراریِ یک صفحه می‌داند و فقط یکی ایندکس می‌شود */
    var can = document.querySelector('link[rel="canonical"]');
    if (can) can.setAttribute('href', (site.domain || '').replace(/\/$/, '') + '/product.html?id=' + encodeURIComponent(p.id));
    var ogimg = document.querySelector('meta[property="og:image"]');
    if (ogimg) ogimg.setAttribute('content', (site.domain || '').replace(/\/$/, '') +
      (p.image ? '/assets/og/' + encodeURIComponent(p.id) + '.jpg' + (p.imgVer ? '?v=' + p.imgVer : '') : '/assets/og.jpg'));

    /* برداشتِ نان */
    var crumbs = document.getElementById('crumbs');
    if (crumbs) {
      crumbs.innerHTML =
        '<a href="./">خانه</a>' + R.icon('chevron-left') +
        '<a href="./#products">محصولات</a>' + R.icon('chevron-left') +
        '<span>' + R.esc(p.name) + '</span>';
    }

    var sizeChips = sortedSizes(p).map(function (s) {
      return '<button type="button" class="chip size-chip" data-size="' + R.esc(s) + '">' + R.esc(s) + '</button>';
    }).join('');
    var colorChips = (p.colors || []).map(colorChip).join('');
    var old = (p.oldPrice && Number(p.oldPrice) > Number(p.price))
      ? '<span class="old-price">' + R.faG(p.oldPrice) + ' تومان</span>' +
        '<span class="off-chip">٪' + R.fa(Math.round((Number(p.oldPrice) - Number(p.price)) / Number(p.oldPrice) * 100)) + ' تخفیف</span>'
      : '';

    var page = document.getElementById('productPage');
    var hasArt = p.art && R.ART && R.ART[p.art];
    var bare = !!p.bare;
    /* گالری: همهٔ عکس‌هایِ محصول؛ اولی، عکسِ اصلیِ صفحهٔ هوم است.
       محصولاتِ قدیمی که فقط image دارند، یک‌عکسی شمرده می‌شوند */
    var imgs = (p.images && p.images.length ? p.images : (p.image ? [p.image] : [])).slice();
    function galSrc(src) { return src + (p.imgVer ? '?v=' + p.imgVer : ''); }
    var cover = imgs.length
      ? (bare
        ? '<div class="cover with-img bare" id="mainCover"' + (p.bg ? ' style="background:' + R.esc(p.bg) + '"' : '') + '>' +
            '<img class="bare-fg" src="' + R.esc(galSrc(imgs[0])) + '" alt="' + R.esc(p.name) + '" decoding="async"></div>'
        : '<div class="cover with-img" id="mainCover" style="' + coverStyle(p) + '"><img src="' + R.esc(galSrc(imgs[0])) + '" alt="' + R.esc(p.name) + '" decoding="async"></div>')
      : '<div class="cover' + (hasArt ? ' with-art' : '') + '" style="' + coverStyle(p) + '">' +
        (hasArt ? R.art(p.art) : (p.art === 'none' ? '' : R.icon(p.icon || 'heart'))) + '</div>';
    /* نوارِ بندانگشتی: فقط وقتی بیش از یک عکس هست */
    var galHTML = imgs.length > 1
      ? '<div class="gal-thumbs">' + imgs.map(function (src, i) {
          return '<button type="button" class="gal-thumb' + (i === 0 ? ' on' : '') + '" data-gal="' + i + '" aria-label="عکسِ ' + R.fa(i + 1) + '">' +
            '<img src="' + R.esc(galSrc(src)) + '" alt="" loading="lazy" decoding="async"></button>';
        }).join('') + '</div>'
      : '';
    var soon = p.status === 'soon';
    var stockN = Number(p.stock);
    var stockHTML = (!soon && stockN > 0 && stockN <= 5)
      ? '<span class="stock-badge big' + (stockN <= 2 ? ' urgent' : '') + '"><i data-ic="sparkles"></i> فقط ' + R.fa(stockN) + ' عدد مانده — سریع تصمیم بگیر</span>'
      : '';
    var orderBox = soon
      ? '<div class="order-box soon-box">' +
          '<span class="chip soon-chip">به‌زودی</span>' +
          '<span class="order-note">' + R.icon('bell' in R.ICONS ? 'bell' : 'sparkles') + ' این محصول به‌زودی می‌رسد؛ برایِ باخبر شدن، در اینستاگرام یا واتساپ دنبالمان کن.</span>' +
        '</div>'
      : '<div class="order-box">' +
          '<button type="button" class="btn btn-primary" id="addCart">' + R.icon('bag') + ' افزودن به سبدِ خرید</button>' +
          '<span class="order-note">' + R.icon('shield') + ' بسته‌بندیِ محرمانه — ' + R.esc(site.shipping || 'ارسال به سراسر ایران') + '</span>' +
        '</div>';
    var guide = guideFor(p);   /* v69 — راهنمایِ سایز: پیش‌فرضِ سوتین/شورت یا راهنمایِ خودِ محصول */
    page.innerHTML =
      '<div class="product-cover">' + cover + galHTML + '</div>' +
      '<div class="product-info">' +
        '<span class="cat">' + R.esc(p.category || '') + '</span>' +
        '<div class="title-row"><h1>' + R.esc(p.name) + '</h1>' +
        '<button type="button" class="wish-btn big' + (R.wishHas(p.id) ? ' active' : '') + '" data-wish="' + R.esc(p.id) + '" aria-label="افزودن به علاقه‌مندی‌ها">' + R.icon('heart') + '</button></div>' +
        (soon ? '<span class="chip soon-chip">به‌زودی</span>' :
          (p.badge ? '<span class="chip badge-chip" style="background:var(--accent);color:var(--accent-ink);border-color:var(--accent)">' + R.esc(p.badge) + '</span>' : '')) +
        '<div class="product-price-row"><span class="price">' + R.faPrice(p.price) + ' <small>تومان</small></span>' + old + '</div>' +
        stockHTML +
        '<div class="desc-box"><h3>' + R.icon('sparkles') + ' توضیحاتِ محصول</h3><p>' + R.esc(p.desc || '') + '</p></div>' +
        '<div class="spec">' +
          (p.fabric ? '<div class="spec-row">' + R.icon('leaf') + '<span><b>جنس:</b> ' + R.esc(p.fabric) + '</span></div>' : '') +
          (p.sizes && p.sizes.length ? '<div class="spec-row">' + R.icon('shirt') + '<span><b>سایز:</b></span><span class="chips">' + sizeChips + '</span></div>' : '') +
          (p.colors && p.colors.length ? '<div class="spec-row">' + R.icon('palette') + '<span><b>رنگ:</b></span><span class="chips">' + colorChips + '</span></div>' : '') +
          (site.guarantee ? '<div class="spec-row">' + R.icon('rotate') + '<span>' + R.esc(site.guarantee) + '</span></div>' : '') +
        '</div>' +
        (guide ? '<button type="button" class="guide-btn" id="guideBtn">' + R.icon('ruler') + ' راهنمایِ سایز و اندازه‌گیری</button>' : '') +
        orderBox +
      '</div>';

    /* راهنمایِ سایز: پاپ‌آپِ تب‌دار */
    var gBtn = document.getElementById('guideBtn');
    if (gBtn && guide) gBtn.addEventListener('click', function () { openGuide(guide); });

    /* انتخابِ سایز و رنگ: پیامِ سفارشِ واتساپ زنده کامل می‌شود */
    var sel = { size: '', color: '' };
    function updateOrder() {
      var a = document.getElementById('orderWa');
      var wa = (site.channels && site.channels.whatsapp) || '';
      if (a && wa) a.href = wa + '?text=' + encodeURIComponent(orderMsg(p, sel.size, sel.color));
    }
    page.querySelectorAll('.size-chip').forEach(function (b) {
      b.addEventListener('click', function () {
        page.querySelectorAll('.size-chip').forEach(function (x) { x.classList.remove('selected'); });
        b.classList.add('selected');
        sel.size = b.getAttribute('data-size') || '';
        updateOrder();
      });
    });
    page.querySelectorAll('.color-chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var wasOn = b.classList.contains('selected');
        page.querySelectorAll('.color-chip').forEach(function (x) { x.classList.remove('selected'); });
        if (wasOn) { sel.color = ''; }
        else { b.classList.add('selected'); sel.color = b.getAttribute('data-color') || ''; }
        updateOrder();
      });
    });
    updateOrder();

    /* گالری: لمسِ بندانگشتی، عکسِ کاورِ اصلی را عوض می‌کند؛ رنگِ قاب هم برایِ
       عکسِ تازه دوباره نمونه‌برداری می‌شود تا همرنگِ زمینهٔ همان عکس بماند */
    var mainCover = document.getElementById('mainCover');
    var curGal = 0;
    if (mainCover && imgs.length > 1) {
      page.querySelectorAll('.gal-thumb').forEach(function (b) {
        b.addEventListener('click', function () {
          page.querySelectorAll('.gal-thumb').forEach(function (x) { x.classList.remove('on'); });
          b.classList.add('on');
          curGal = Number(b.getAttribute('data-gal')) || 0;
          var src = galSrc(imgs[curGal] || imgs[0]);
          var fg = mainCover.querySelector('img.bare-fg') || mainCover.querySelector('img');
          if (fg) fg.src = src;
          if (mainCover.classList.contains('bare')) {
            mainCover.removeAttribute('data-bare-painted');
            mainCover.style.background = '';
            /* سراسری: querySelectorAll رویِ خودِ عنصر، خودش را نمی‌یابد */
            if (R.paintBare) R.paintBare();
          }
        });
      });
    }

    /* ---------- نمایشِ تمام‌صفحهٔ عکس‌ها ----------
       لمسِ عکسِ اصلی: گالریِ تمام‌صفحه با کشیدنِ انگشت (راست: بعدی، چپ: قبلی).
       لمسِ پس‌زمینه یا ✕ می‌بندد؛ کلیدِ Esc هم می‌بندد */
    if (mainCover && imgs.length) {
      var fsIdx = 0;
      function showFs() {
        var v = document.getElementById('fsViewer');
        v.querySelector('.fs-img').src = galSrc(imgs[fsIdx]);
        v.querySelector('.fs-count').textContent = R.fa(fsIdx + 1) + ' از ' + R.fa(imgs.length);
        var arrows = v.querySelectorAll('.fs-arrow');
        arrows.forEach(function (a) { a.style.display = imgs.length > 1 ? '' : 'none'; });
      }
      function fsGo(d) {
        fsIdx = (fsIdx + d + imgs.length) % imgs.length;
        showFs();
      }
      function closeFs() {
        var v = document.getElementById('fsViewer');
        if (v) v.classList.remove('open');
        document.body.style.overflow = '';
      }
      mainCover.addEventListener('click', function () {
        fsIdx = curGal;
        var v = document.getElementById('fsViewer');
        if (!v) {
          v = document.createElement('div');
          v.id = 'fsViewer';
          v.innerHTML = '<button type="button" class="fs-close" aria-label="بستن">✕</button>' +
            '<span class="fs-count"></span>' +
            '<img class="fs-img" alt="' + R.esc(p.name) + '">' +
            (imgs.length > 1
              ? '<button type="button" class="fs-arrow next" aria-label="عکسِ بعدی">‹</button>' +
                '<button type="button" class="fs-arrow prev" aria-label="عکسِ قبلی">›</button>'
              : '');
          document.body.appendChild(v);
          v.querySelector('.fs-close').addEventListener('click', closeFs);
          v.addEventListener('click', function (e) { if (e.target === v) closeFs(); });
          var nxt = v.querySelector('.fs-arrow.next');
          var prv = v.querySelector('.fs-arrow.prev');
          if (nxt) nxt.addEventListener('click', function () { fsGo(1); });
          if (prv) prv.addEventListener('click', function () { fsGo(-1); });
          document.addEventListener('keydown', function (e) {
            if (!v.classList.contains('open')) return;
            if (e.key === 'Escape') closeFs();
            /* جهتِ RTL: چپ = بعدی، راست = قبلی */
            else if (e.key === 'ArrowLeft') fsGo(1);
            else if (e.key === 'ArrowRight') fsGo(-1);
          });
          var tx = 0;
          v.addEventListener('touchstart', function (e) { tx = e.changedTouches[0].clientX; }, { passive: true });
          v.addEventListener('touchend', function (e) {
            var dx = e.changedTouches[0].clientX - tx;
            if (Math.abs(dx) > 40) fsGo(dx > 0 ? 1 : -1);   /* کشیدن به راست: بعدی (RTL) */
          }, { passive: true });
        }
        showFs();
        v.classList.add('open');
        document.body.style.overflow = 'hidden';
      });
      /* عکس‌هایِ دیگرِ گالری از پیش بار می‌شوند تا کشیدنِ انگشت بی‌درنگ باشد */
      if (imgs.length > 1) {
        setTimeout(function () {
          imgs.slice(1).forEach(function (s) { var im = new Image(); im.src = galSrc(s); });
        }, 800);
      }
    }

    /* افزودن به سبد: با سایز و رنگِ انتخابی؛ اگر سایز لازم است و انتخاب نشده، یادآوری می‌شود */
    var addBtn = document.getElementById('addCart');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        if (p.sizes && p.sizes.length && !sel.size) {
          var chips = page.querySelectorAll('.size-chip');
          if (chips[0]) { chips[0].classList.add('need-pick'); setTimeout(function () { chips.forEach(function (c) { c.classList.remove('need-pick'); }); }, 1400); }
          addBtn.innerHTML = R.icon('info') + ' اول سایز را انتخاب کن';
          setTimeout(function () { addBtn.innerHTML = R.icon('bag') + ' افزودن به سبدِ خرید'; R.paintIcons(); }, 1800);
          return;
        }
        R.Cart.add(p.id, 1, sel.size, sel.color, p.name);
        addBtn.innerHTML = R.icon('check') + ' به سبد رفت ✓';
        addBtn.classList.add('added');
        setTimeout(function () {
          addBtn.innerHTML = R.icon('bag') + ' افزودن به سبدِ خرید';
          addBtn.classList.remove('added'); R.paintIcons();
        }, 1800);
      });
    }

    /* محصولاتِ مرتبط (همان دسته، بعد بقیه) */
    var rel = all.filter(function (x) {
      return x.id !== p.id && x.status !== 'hidden' &&
        (x.category === p.category || !p.category);
    });
    if (rel.length < 3) {
      all.forEach(function (x) {
        if (rel.length < 3 && x.id !== p.id && x.status !== 'hidden' && rel.indexOf(x) === -1) rel.push(x);
      });
    }
    var grid = document.getElementById('relatedGrid');
    if (grid) {
      grid.innerHTML = rel.slice(0, 3).map(function (x) {
        return '<article class="card">' +
          '<a href="product.html?id=' + encodeURIComponent(x.id) + '" aria-label="' + R.esc(x.name) + '">' +
            (x.image
              ? (x.bare
                ? '<div class="cover with-img bare"' + (x.bg ? ' style="background:' + R.esc(x.bg) + '"' : '') + '><img class="bare-fg" src="' + R.esc(R.imgSrc(x)) + '" alt="' + R.esc(x.name) + '" loading="lazy" decoding="async"></div>'
                : '<div class="cover with-img" style="' + coverStyle(x) + '"><img src="' + R.esc(R.imgSrc(x)) + '" alt="' + R.esc(x.name) + '" loading="lazy" decoding="async"></div>')
              : '<div class="cover' + ((x.art && R.ART && R.ART[x.art]) ? ' with-art' : '') + '" style="' + coverStyle(x) + '">' +
                ((x.art && R.ART && R.ART[x.art]) ? R.art(x.art) : (x.art === 'none' ? '' : R.icon(x.icon || 'heart'))) + '</div>') +
          '</a>' +
          '<div class="card-body">' +
            '<span class="card-cat">' + R.esc(x.category || '') + '</span>' +
            '<a href="product.html?id=' + encodeURIComponent(x.id) + '"><h3 class="card-name">' + R.esc(x.name) + '</h3></a>' +
            '<div class="card-foot"><div class="price">' + R.faPrice(x.price) + ' <small>تومان</small></div></div>' +
          '</div>' +
        '</article>';
      }).join('');
      var sec = document.getElementById('related');
      if (sec) sec.style.display = rel.length ? '' : 'none';
    }

    /* اسکیمای Product + BreadcrumbList */
    var ld = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Product',
          'name': p.name,
          'description': p.desc || '',
          'category': p.category || '',
          'brand': { '@type': 'Brand', 'name': site.name || 'بانویی' },
          'offers': {
            '@type': 'Offer',
            'price': String(p.price),
            'priceCurrency': 'IRR',
            'availability': p.status === 'soon' ? 'https://schema.org/PreOrder' : 'https://schema.org/InStock',
            'url': (site.domain || '').replace(/\/$/, '') + '/product.html?id=' + encodeURIComponent(p.id)
          }
        },
        {
          '@type': 'BreadcrumbList',
          'itemListElement': [
            { '@type': 'ListItem', 'position': 1, 'name': 'خانه', 'item': site.domain || '' },
            { '@type': 'ListItem', 'position': 2, 'name': 'محصولات', 'item': (site.domain || '') + '/#products' },
            { '@type': 'ListItem', 'position': 3, 'name': p.name }
          ]
        }
      ]
    };
    var s = document.createElement('script');
    s.type = 'application/ld+json';
    s.textContent = JSON.stringify(ld);
    document.head.appendChild(s);
  }

  function boot() {
    R.initTheme();
    R.bindBottomNav();
    R.registerSW();
    R.bindThemeToggle();
    R.paintIcons();
    var y = document.getElementById('year');
    if (y) y.textContent = R.fa(new Date().getFullYear());

    var id = new URLSearchParams(location.search).get('id');
    Promise.all([
      R.fetchJSON('data/site.json').catch(function () { return { name: 'بانویی', channels: {} }; }),
      R.fetchJSON('data/products.json').catch(function () { return []; })
    ]).then(function (res) {
      var site = res[0], all = res[1] || [];
      document.querySelectorAll('[data-site="name"]').forEach(function (el) { el.textContent = site.name || 'بانویی'; });
      var ch = site.channels || {};
      var ig = document.querySelector('[data-channel="instagram"]');
      if (ig && ch.instagram) ig.href = ch.instagram;

      var p = byId(all, id) || all.filter(function (x) { return x.status !== 'hidden'; })[0];
      var page = document.getElementById('productPage');
      if (!p) {
        page.innerHTML = '<div class="panel-card"><h3>' + R.icon('info') + ' محصول پیدا نشد</h3>' +
          '<p class="hint">ممکن است حذف شده باشد. <a href="./" style="color:var(--accent)">بازگشت به خانه</a></p></div>';
        return;
      }
      render(p, site, all);
      R.paintIcons();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
