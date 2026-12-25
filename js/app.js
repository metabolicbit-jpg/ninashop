/* ============================================================
   بانویی — js/app.js  (منطقِ صفحهٔ اصلی)
   ============================================================ */
(function () {
  'use strict';
  var R = window.Nina;

  /* ---------- داده‌ها ---------- */
  var site = null, products = [], testimonials = [];

  /* ترتیبِ سایزها: از کوچک به بزرگ */
  var SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'XXXL', '4XL', '5XL', '6XL'];
  function sizeKey(s) {
    var up = String(s).trim().toUpperCase().replace('XXXL', '3XL').replace('XXL', '2XL');
    var i = SIZE_ORDER.indexOf(up.replace('2XL', 'XXL'));
    if (i === -1) {
      var m = String(s).match(/\d+/);
      return m ? 1000 + Number(m[0]) : 2000; /* سایزِ عددی یا نامعلوم: بعد از حروفی‌ها */
    }
    return i;
  }
  function sortedSizes(p) {
    return (p.sizes || []).slice().sort(function (a, b) { return sizeKey(a) - sizeKey(b); });
  }

  /* عکسِ خالص: کامل و بدونِ برش (contain). رنگِ پشتِ عکس: اگر مدیر هنگامِ
     آپلود نمونه‌برداری شده (p.bg) همان؛ وگرنه js بعد از لود، رنگِ حاشیهٔ عکس
     را نمونه‌برداری می‌کند و قاب را همرنگِ زمینهٔ خودِ عکس می‌کند — لبهٔ
     سفیدِ ناهموارِ نسخهٔ قبل (لایهٔ تاری) حذف شد */
  function bareCover(p) {
    var src = R.esc(R.imgSrc(p));
    return '<div class="cover with-img bare"' + (p.bg ? ' style="background:' + R.esc(p.bg) + '"' : '') + '>' +
      '<img class="bare-fg" src="' + src + '" alt="' + R.esc(p.name) + '" loading="lazy" decoding="async"></div>';
  }

  function coverInner(p, big) {
    if (p.image) {
      if (p.bare) return bareCover(p);
      return '<div class="cover with-img" style="' + coverStyle(p) + '">' +
        '<img src="' + R.esc(R.imgSrc(p)) + '" alt="' + R.esc(p.name) + '" loading="lazy" decoding="async">' +
        '</div>';
    }
    if (p.art && R.ART && R.ART[p.art]) {
      return '<div class="cover with-art" style="' + coverStyle(p) + '">' + R.art(p.art) + '</div>';
    }
    if (p.art === 'none') return '<div class="cover" style="' + coverStyle(p) + '"></div>';
    return '<div class="cover" style="' + coverStyle(p) + '">' + R.icon(p.icon || 'heart') + '</div>';
  }

  /* نشانِ درصدِ تخفیف: وقتی قیمتِ پیش از تخفیف بالاتر از قیمتِ فعلی باشد */
  function discountBadge(p) {
    var o = Number(p.oldPrice), n = Number(p.price);
    if (!(o > n && n > 0)) return '';
    return '<span class="badge off">٪' + R.fa(Math.round((o - n) / o * 100)) + ' تخفیف</span>';
  }

  function colorChip(c) {
    if (typeof c === 'string') c = { name: c, hex: '' };
    var dot = c.hex ? '<span class="color-dot" style="background:' + R.esc(c.hex) + '"></span>' : '';
    return '<span class="chip color-chip">' + dot + R.esc(c.name) + '</span>';
  }

  function coverStyle(p) {
    var a = (p.cover && p.cover[0]) || '#f8c8d8';
    var b = (p.cover && p.cover[1]) || '#fde8ef';
    return 'background:linear-gradient(135deg,' + a + ',' + b + ')';
  }

  function priceHTML(p) {
    var h = R.faPrice(p.price) + ' <small>تومان</small>';
    if (p.oldPrice && Number(p.oldPrice) > Number(p.price)) {
      h += '<span class="old-price">' + R.faG(p.oldPrice) + '</span>';
    }
    return h;
  }

  function orderLink(p) {
    var msg = R.rtlFix('سلام! می‌خواستم «' + p.name + '» را سفارش بدهم.');
    var wa = (site.channels && site.channels.whatsapp) || '';
    if (wa) return wa + '?text=' + encodeURIComponent(msg);
    var tg = (site.channels && site.channels.telegram) || '';
    if (tg) return tg;
    return (site.channels && site.channels.instagram) || '#';
  }

  function stockBadge(p) {
    var n = Number(p.stock);
    if (!(n > 0 && n <= 5)) return '';
    /* ۲ عدد یا کمتر: نشانِ فوریت با رنگِ اصلی و تپشِ ملایم */
    return '<span class="stock-badge' + (n <= 2 ? ' urgent' : '') + '"><i data-ic="sparkles"></i> فقط ' + R.fa(n) + ' عدد مانده</span>';
  }

  function productCard(p) {
    var soon = p.status === 'soon';
    var order = soon
      ? '<span class="card-order soon">به‌زودی</span>'
      : '<a class="card-order" href="product.html?id=' + encodeURIComponent(p.id) + '" aria-label="خریدِ ' + R.esc(p.name) + '">' +
          R.icon('bag') + ' خرید</a>';
    return '' +
      '<article class="card reveal">' +
        '<button type="button" class="wish-btn' + (R.wishHas(p.id) ? ' active' : '') + '" data-wish="' + R.esc(p.id) + '" aria-label="افزودن به علاقه‌مندی‌ها">' + R.icon('heart') + '</button>' +
        '<a href="product.html?id=' + encodeURIComponent(p.id) + '" aria-label="' + R.esc(p.name) + '">' +
          (soon ? '<span class="badge soon">به‌زودی</span>' : (p.badge ? '<span class="badge">' + R.esc(p.badge) + '</span>' : '')) +
          discountBadge(p) +
          coverInner(p) +
        '</a>' +
        '<div class="card-body">' +
          '<span class="card-cat">' + R.esc(p.category || '') + '</span>' +
          '<a href="product.html?id=' + encodeURIComponent(p.id) + '"><h3 class="card-name">' + R.esc(p.name) + '</h3></a>' +
          stockBadge(p) +
          '<div class="card-foot">' +
            '<div class="price">' + priceHTML(p) + '</div>' +
            order +
          '</div>' +
        '</div>' +
      '</article>';
  }

  function renderProducts() {
    var grid = document.getElementById('productGrid');
    if (!grid) return;
    renderCatFilter();
    applyCatFilter('');
  }

  /* ---------- بخش‌هایِ تازهٔ هوم: تخفیف‌دارها، بنرِ دسته‌ها، جدیدترین‌ها، جستجو ---------- */

  function renderSaleSec() {
    var sec = document.getElementById('saleSec');
    var grid = document.getElementById('saleGrid');
    if (!sec || !grid) return;
    var list = products.filter(function (p) {
      return p.status !== 'hidden' && Number(p.oldPrice) > Number(p.price) && Number(p.price) > 0;
    });
    if (!list.length) { sec.hidden = true; return; }
    sec.hidden = false;
    grid.innerHTML = list.map(productCard).join('');
  }

  function renderCatBanners() {
    var box = document.getElementById('catBanners');
    if (!box) return;
    /* اول تنظیمِ پنل (site.banners)، اگر خالی بود خودکار از دسته‌ها */
    var conf = ((site && site.banners) || []).filter(function (b) { return b && (b.title || b.image); });
    var list;
    if (conf.length) {
      list = conf.slice(0, 3);
    } else {
      var counts = {};
      products.forEach(function (p) {
        if (p.status !== 'hidden' && p.category) counts[p.category] = (counts[p.category] || 0) + 1;
      });
      list = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 3).map(function (c) {
        var first = products.filter(function (p) { return p.status !== 'hidden' && p.category === c; })[0];
        return {
          title: c, sub: R.fa(counts[c]) + ' محصول',
          link: 'category.html?id=' + encodeURIComponent(c),
          image: (first && first.image) || '', imgVer: first && first.imgVer
        };
      });
    }
    if (!list.length) { box.style.display = 'none'; return; }
    var HEARTS = '<svg viewBox="0 0 120 120" fill="none" stroke="rgba(255,255,255,.30)" stroke-width="2.5" stroke-linejoin="round"><path d="M60 96C38 78 22 62 22 44a20 20 0 0 1 38-8 20 20 0 0 1 38 8c0 18-16 34-38 52z"/><path d="M30 34c-8 2-14 8-14 16" opacity=".6"/></svg>';
    box.innerHTML = list.map(function (b, i) {
      var img = b.image
        ? '<img src="' + R.esc(b.image) + (b.imgVer ? '?v=' + b.imgVer : '') + '" alt="" loading="lazy" decoding="async">'
        : '';
      return '<a class="cat-banner2 b' + (i + 1) + '" href="' + R.esc(b.link || '#') + '" aria-label="' + R.esc(b.title || '') + '">' +
        '<span class="cb-deco" aria-hidden="true">' + HEARTS + '</span>' +
        '<span class="cb-head"><b>' + R.esc(b.title || '') + '</b>' +
          (b.sub ? '<small>' + R.esc(b.sub) + '</small>' : '') +
          '<span class="cb-btn">خرید کنید ' + R.icon('chevron-left') + '</span></span>' +
        '<span class="cb-shelf">' + img + '</span></a>';
    }).join('');
  }

  function renderNewRow() {
    var row = document.getElementById('newRow');
    if (!row) return;
    var list = products.slice().reverse().filter(function (p) { return p.status !== 'hidden'; }).slice(0, 8);
    row.innerHTML = list.map(function (p) {
      return '<a class="mini-card" href="product.html?id=' + encodeURIComponent(p.id) + '" aria-label="' + R.esc(p.name) + '">' +
        coverInner(p) +
        '<span class="mini-name">' + R.esc(p.name) + '</span>' +
        '<span class="mini-price">' + priceHTML(p) + '</span></a>';
    }).join('');
  }

  function bindSearch() {
    var input = document.getElementById('searchInput');
    var drop = document.getElementById('searchDrop');
    if (!input || !drop) return;
    function close() { drop.hidden = true; drop.innerHTML = ''; }
    input.addEventListener('input', function () {
      var q = (input.value || '').trim();
      if (!q) { close(); return; }
      var ql = q.toLowerCase();
      var hits = products.filter(function (p) {
        return p.status !== 'hidden' && (
          (p.name || '').toLowerCase().indexOf(ql) !== -1 ||
          (p.category || '').toLowerCase().indexOf(ql) !== -1 ||
          (p.desc || '').toLowerCase().indexOf(ql) !== -1);
      }).slice(0, 6);
      if (!hits.length) {
        drop.innerHTML = '<div class="search-empty">چیزی پیدا نشد</div>';
      } else {
        drop.innerHTML = hits.map(function (p) {
          return '<a class="search-item" href="product.html?id=' + encodeURIComponent(p.id) + '">' +
            '<span class="search-thumb">' + coverInner(p) + '</span>' +
            '<span class="search-name">' + R.esc(p.name) + '</span>' +
            '<span class="search-price">' + priceHTML(p) + '</span></a>';
        }).join('');
      }
      drop.hidden = false;
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.search-wrap')) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') close();
    });
  }

  /* ---------- فیلترِ دسته روی صفحهٔ اصلی ---------- */
  function renderCatFilter() {
    var box = document.getElementById('catFilter');
    if (!box) return;
    var cats = [];
    products.forEach(function (p) {
      if (p.status !== 'hidden' && p.category && cats.indexOf(p.category) === -1) cats.push(p.category);
    });
    if (cats.length < 2) { box.style.display = 'none'; return; }
    box.style.display = '';
    box.innerHTML = '<button class="cat-chip active" data-cat="">همه</button>' +
      cats.map(function (c) {
        return '<button class="cat-chip" data-cat="' + R.esc(c) + '">' + R.esc(c) + '</button>';
      }).join('');
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cat]');
      if (!b) return;
      box.querySelectorAll('.cat-chip').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      applyCatFilter(b.getAttribute('data-cat'));
    });
  }

  function applyCatFilter(cat) {
    var grid = document.getElementById('productGrid');
    if (!grid) return;
    var active = products.filter(function (p) {
      return p.status !== 'hidden' && (!cat || p.category === cat);
    });
    active.sort(function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0); });
    grid.innerHTML = active.map(productCard).join('') ||
      '<p class="hint">محصولی در این دسته نیست.</p>';
    /* کارت‌هایِ تازه‌رندرشده باید دوباره واردِ انیمیشنِ reveal شوند */
    R.bindReveal();
  }

  /* ---------- لینکِ دسته‌ها در فوتر (سئوی داخلی) ---------- */
  function renderFootCats() {
    var box = document.getElementById('footCats');
    if (!box) return;
    var cats = [];
    products.forEach(function (p) {
      if (p.status !== 'hidden' && p.category && cats.indexOf(p.category) === -1) cats.push(p.category);
    });
    box.innerHTML = cats.map(function (c) {
      return '<a href="category.html?id=' + encodeURIComponent(c) + '"><i data-ic="chevron-left"></i> ' + R.esc(c) + '</a>';
    }).join('');
  }

  /* ---------- کاورِ دسته‌ها زیرِ اسلایدرِ هوم ---------- */
  function renderCatCovers() {
    var box = document.getElementById('catCovers');
    if (!box) return;
    R.fetchJSON('data/categories.json').then(function (cats) {
      var list = (cats || []).filter(function (c) { return c && c.name; });
      if (!list.length) {
        products.forEach(function (p) {
          if (p.status !== 'hidden' && p.category &&
              !list.some(function (x) { return x.name === p.category; })) list.push({ name: p.category });
        });
      }
      box.innerHTML = list.map(function (c) {
        var first = products.filter(function (p) {
          return p.status !== 'hidden' && p.category === c.name;
        })[0];
        /* اگر مدیر برای دسته عکسِ کاور گذاشته باشد، همان نشان داده می‌شود؛
           وگرنه عکسِ اولین محصولِ دسته */
        var inner = c.image
          ? '<div class="cover with-img"><img src="' + R.esc(c.image) + (c.imgVer ? '?v=' + c.imgVer : '') + '" alt="' + R.esc(c.name) + '" loading="lazy" decoding="async"></div>'
          : (first ? coverInner(first) : '<div class="cover">' + R.icon('heart') + '</div>');
        /* اگر کاور از پکِ آیکونِ دسته‌ها باشد، خودش نام را دارد؛ متنِ تکراری حذف می‌شود */
        var selfLabeled = c.image && c.image.indexOf('assets/icons/cats/') === 0;
        return '<a class="cat-cover" href="category.html?id=' + encodeURIComponent(c.name) + '" aria-label="دستهٔ ' + R.esc(c.name) + '">' +
          inner + (selfLabeled ? '' : '<span>' + R.esc(c.name) + '</span>') + '</a>';
      }).join('');
    }).catch(function () {});
  }

  /* ---------- صفحهٔ دسته (category.html) ---------- */
  function renderCategoryPage() {
    var grid = document.getElementById('catGrid');
    if (!grid) return;
    var slug = new URLSearchParams(location.search).get('id') || '';
    R.fetchJSON('data/categories.json').then(function (cats) {
      var c = (cats || []).filter(function (x) { return x.name === slug; })[0] || null;
      var list = products.filter(function (p) {
        return p.status !== 'hidden' && p.category === slug;
      });
      document.title = (c ? c.name : slug || 'دسته‌بندی') + ' | ' + (site && site.name ? site.name : 'بانویی');
      var m = document.querySelector('meta[name="description"]');
      if (m) m.setAttribute('content', c && c.intro ? c.intro.slice(0, 155) : 'محصولاتِ ' + slug + ' از بوتیکِ بانویی');
      var t = document.getElementById('catTitle');
      if (t) t.textContent = c ? c.name : (slug || 'دسته‌بندی');
      var intro = document.getElementById('catIntro');
      if (intro) intro.textContent = c && c.intro ? c.intro : '';
      var crumbs = document.getElementById('crumbs');
      if (crumbs) {
        crumbs.innerHTML = '<a href="./">خانه</a>' + R.icon('chevron-left') +
          '<span>' + R.esc(c ? c.name : slug) + '</span>';
      }
      list.sort(function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0); });
      grid.innerHTML = list.map(productCard).join('') ||
        '<p class="hint">هنوز محصولی در این دسته نیست.</p>';

      /* اسکیمای ItemList + BreadcrumbList */
      var domain = ((site && site.domain) || '').replace(/\/$/, '');
      var ld = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'ItemList',
            'name': c ? c.name : slug,
            'itemListElement': list.map(function (p, i) {
              return { '@type': 'ListItem', 'position': i + 1,
                'url': domain + '/product.html?id=' + encodeURIComponent(p.id),
                'name': p.name };
            })
          },
          {
            '@type': 'BreadcrumbList',
            'itemListElement': [
              { '@type': 'ListItem', 'position': 1, 'name': 'خانه', 'item': domain || '' },
              { '@type': 'ListItem', 'position': 2, 'name': c ? c.name : slug }
            ]
          }
        ]
      };
      var s = document.createElement('script');
      s.type = 'application/ld+json';
      s.textContent = JSON.stringify(ld);
      document.head.appendChild(s);
      R.paintIcons();
      R.bindReveal();
    });
  }

  /* ---------- صفحهٔ علاقه‌مندی‌ها ---------- */
  function renderWishlist() {
    var grid = document.getElementById('wishGrid');
    if (!grid) return;
    var ids = R.wishGet();
    var list = products.filter(function (p) {
      return ids.indexOf(p.id) !== -1 && p.status !== 'hidden';
    });
    grid.innerHTML = list.map(productCard).join('') ||
      '<p class="hint">هنوز چیزی به علاقه‌مندی‌ها اضافه نکرده‌ای؛ روی ♥ هر محصول بزن.</p>';
  }

  /* قلبِ علاقه‌مندی حالا در js/icons.js است تا در همهٔ صفحه‌ها کار کند */

  /* ---------- بخشِ ویژهٔ صفحهٔ اصلی: استکِ کارت‌ها (Card Stack Carousel) ----------
     هر اسلاید دقیقاً همان کارتِ معمولِ محصول است (هم‌اندازه، هم‌ظاهر، با قلب و
     سفارش و قیمت). کارتِ بعدی و بعدی پشتِ کارتِ جلو دیده می‌شوند؛ چرخشِ خودکار
     هر ۵ ثانیه، و با کشیدنِ دست کارتِ جلو کنار می‌رود و کارتِ بعدی می‌آید. */
  function renderFeaturedSlider() {
    var el = document.getElementById('heroCard');
    if (!el) return;
    var feat = products.filter(function (p) { return p.status !== 'hidden' && p.featured; });
    if (!feat.length) feat = products.filter(function (p) { return p.status !== 'hidden'; }).slice(0, 3);
    if (!feat.length) { el.style.display = 'none'; return; }
    el.removeAttribute('aria-hidden');
    el.style.animation = 'none';   /* استک نباید شناور باشد؛ کارت زیرِ دست نلرزد */
    el.classList.add('has-stack'); /* قابِ بیرونی شفاف می‌شود تا کارت‌ها رویِ زمینهٔ صورتی بنشینند */
    el.innerHTML =
      '<div class="fstack" id="fstack">' +
        feat.map(function (p) {
          /* همان کارتِ معمولِ محصول، فقط بدونِ انیمیشنِ ظهورِ اسکرولی */
          return '<div class="fstack-item">' + productCard(p).replace('card reveal', 'card') + '</div>';
        }).join('') +
      '</div>';

    var stack = el.querySelector('#fstack');
    var items = Array.prototype.slice.call(el.querySelectorAll('.fstack-item'));
    var n = items.length, fi = 0, ftimer = null, suppressClick = false;

    function paint() {
      items.forEach(function (it, idx) {
        var depth = (idx - fi + n) % n;          /* ۰ = کارتِ جلو */
        it.style.zIndex = String(n - depth);
        if (depth === 0) { it.style.transform = ''; it.style.opacity = '1'; it.style.pointerEvents = ''; return; }
        if (depth > 2) { it.style.opacity = '0'; it.style.transform = 'translateY(26px) scale(.88)'; it.style.pointerEvents = 'none'; return; }
        it.style.opacity = depth === 1 ? '1' : '.55';
        it.style.transform = 'translateY(' + (depth * 14) + 'px) scale(' + (1 - depth * 0.045) + ')';
      });
    }
    function stopAuto() { if (ftimer) { clearInterval(ftimer); ftimer = null; } }
    function startAuto() { stopAuto(); if (n > 1) ftimer = setInterval(function () { fly(-1); }, 5000); }

    function fly(dir) {
      var front = items[fi];
      front.style.transition = 'transform .4s ease, opacity .4s ease';
      front.style.transform = 'translateX(' + (dir < 0 ? '-130%' : '130%') + ') rotate(' + (dir < 0 ? '-9' : '9') + 'deg)';
      front.style.opacity = '0';
      setTimeout(function () {
        front.style.transition = 'none';
        front.style.transform = 'translateY(26px) scale(.88)';
        fi = (fi + 1) % n;
        paint();
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { front.style.transition = ''; });
        });
      }, 380);
    }

    /* کشیدنِ کارتِ جلو با دست؛ در راست‌به‌چپ، کارتِ بعدی پشتِ کارت است */
    var sx = null, dx = 0;
    stack.addEventListener('touchstart', function (e) {
      sx = e.touches[0].clientX; dx = 0; stopAuto();
    }, { passive: true });
    stack.addEventListener('touchmove', function (e) {
      if (sx === null) return;
      dx = e.touches[0].clientX - sx;
      var front = items[fi];
      front.style.transition = 'none';
      front.style.transform = 'translateX(' + dx + 'px) rotate(' + (dx / 20) + 'deg)';
    }, { passive: true });
    stack.addEventListener('touchend', function () {
      var front = items[fi];
      front.style.transition = '';
      suppressClick = Math.abs(dx) > 10;
      if (Math.abs(dx) > 60) fly(dx < 0 ? -1 : 1);
      else { front.style.transform = ''; paint(); }
      startAuto();
      sx = null;
    });
    /* بعد از کشیدن، کلیکِ همان لمس نباید لینکِ کارت را باز کند */
    stack.addEventListener('click', function (e) {
      if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; }
    }, true);
    stack.addEventListener('mouseenter', stopAuto);
    stack.addEventListener('mouseleave', startAuto);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopAuto(); else startAuto();
    });

    /* ارتفاعِ استک: همهٔ کارت‌ها هم‌قد می‌شوند تا لبهٔ کارت‌هایِ پشتی همیشه پیدا باشد */
    requestAnimationFrame(function () {
      var h = Math.max.apply(null, items.map(function (i) { return i.offsetHeight; }));
      items.forEach(function (it) {
        var c = it.querySelector('.card');
        if (c && h) { c.style.height = h + 'px'; }
      });
      if (h) stack.style.minHeight = (h + 30) + 'px';
      paint();
    });
    paint();
    startAuto();
  }

  /* ---------- اسلایدرِ نظرات: فقط کارتِ جلو لغزش می‌کند؛ کارت‌هایِ پشت ثابت‌اند.
     موتورِ حرکت: رندرِ هر فریم با requestAnimationFrame، قفلِ جهت،
     پرتابِ نرم بر پایهٔ سرعتِ دست، و توقفِ فنری. ---------- */
  var slideIdx = 0, autoTimer = null;
  var anim = { raf: 0, from: 0, to: 0, t0: 0, dur: 0, onDone: null };
  var hoverPause = false, offscreen = false;

  function tCard(t) {
    var stars = '';
    for (var i = 0; i < 5; i++) stars += (i < (t.stars || 5) ? '★' : '☆');
    return '<div class="slide"><div class="t-card">' +
      '<span class="t-quote">”</span>' +
      '<p class="t-text">' + R.esc(t.text) + '</p>' +
      '<div class="t-foot"><span class="t-name">' + R.esc(t.name) + '</span>' +
      '<span class="t-stars" aria-label="' + (t.stars || 5) + ' از ۵ ستاره">' + stars + '</span></div>' +
      '</div></div>';
  }

  function renderTestimonials() {
    var track = document.getElementById('tTrack');
    var dots = document.getElementById('tDots');
    if (!track) return;
    if (!testimonials.length) {
      track.innerHTML = '';
      var box = track.closest('.slider');
      if (box) box.style.display = 'none';
      if (dots) dots.style.display = 'none';
      return;
    }
    track.innerHTML = testimonials.map(tCard).join('');
    dots.innerHTML = testimonials.map(function (t, i) {
      return '<button aria-label="نظر ' + R.fa(i + 1) + '"' + (i === 0 ? ' class="active"' : '') + '></button>';
    }).join('');
    Array.prototype.forEach.call(dots.children, function (b, i) {
      b.addEventListener('click', function () { goSlide(i, { manual: true }); });
    });
    bindSwipe();
    goSlide(0, { instant: true });
    startAuto();
  }

  /* موقعیتِ ترک بر حسبِ اسلاید (عددِ اعشاری: ۱٫۳ یعنی یک‌سوم راهِ اسلایدِ بعد) */
  function trackPos() {
    var track = document.getElementById('tTrack');
    var m = /translateX\((-?[\d.]+)%\)/.exec((track && track.style.transform) || '');
    return m ? parseFloat(m[1]) / 100 : slideIdx;
  }
  function setPos(p) {
    var track = document.getElementById('tTrack');
    if (track) track.style.transform = 'translateX(' + (p * 100) + '%)';
  }
  function setDots(i) {
    var dots = document.getElementById('tDots');
    if (dots) Array.prototype.forEach.call(dots.children, function (b, k) {
      b.classList.toggle('active', k === i);
    });
  }
  function cancelAnim() {
    if (anim.raf) { cancelAnimationFrame(anim.raf); anim.raf = 0; }
  }

  /* انیمیشنِ هموار تا هدف؛ easeOutQuart = شتابِ آرام و توقفِ فنریِ بی‌پرش */
  function animTo(target, dur, onDone) {
    cancelAnim();
    var from = trackPos();
    if (Math.abs(target - from) < 0.002) { setPos(target); if (onDone) onDone(); return; }
    anim = { from: from, to: target, t0: performance.now(), dur: dur || 550, onDone: onDone || null, raf: 0 };
    var step = function (now) {
      var t = Math.min((now - anim.t0) / anim.dur, 1);
      var e = 1 - Math.pow(1 - t, 4);
      setPos(anim.from + (anim.to - anim.from) * e);
      if (t < 1) { anim.raf = requestAnimationFrame(step); }
      else { anim.raf = 0; if (anim.onDone) anim.onDone(); }
    };
    anim.raf = requestAnimationFrame(step);
  }

  function norm(i) {
    var n = testimonials.length;
    return n ? ((i % n) + n) % n : 0;
  }

  function goSlide(i, opts) {
    if (!testimonials.length) return;
    opts = opts || {};
    slideIdx = norm(i);
    setDots(slideIdx);
    if (opts.instant) { cancelAnim(); setPos(slideIdx); }
    else animTo(slideIdx, opts.dur || 500);
    if (opts.manual) restartAuto();
  }

  /* گامِ خودکار: فقط وقتی صفحه دیده می‌شود و کاربر با آن کار نمی‌کند */
  function startAuto() {
    stopAuto();
    autoTimer = setInterval(function () {
      if (!hoverPause && !offscreen && !document.hidden) goSlide(slideIdx + 1, { dur: 750 });
    }, 6000);
  }
  function stopAuto() { if (autoTimer) { clearInterval(autoTimer); autoTimer = null; } }
  function restartAuto() { startAuto(); }

  /* کشیدن با انگشت: کارت همراهِ دست می‌آید؛ قفلِ جهت، اسکرولِ عمودی را حفظ می‌کند.
     در چیدمانِ راست‌به‌چپ، اسلایدِ بعدی سمتِ چپِ اسلایدِ فعلی است،
     پس کشیدنِ دست به راست، اسلایدِ بعدی را می‌آورد. */
  function bindSwipe() {
    var slider = document.getElementById('tSlider');
    if (!slider) return;
    slider.style.touchAction = 'pan-y';
    var drag = null; /* {id, x0, y0, dx, dy, locked, vx, lastX, lastT} */

    function width() { return slider.getBoundingClientRect().width || 1; }

    function begin(e) {
      if (drag) return; /* انگشتِ دوم نادیده */
      cancelAnim();
      stopAuto();
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, locked: '', vx: 0, lastX: e.clientX, lastT: Date.now() };
      try { slider.setPointerCapture(e.pointerId); } catch (err) {}
    }

    function move(e) {
      if (!drag || e.pointerId !== drag.id) return;
      drag.dx = e.clientX - drag.x0;
      drag.dy = e.clientY - drag.y0;
      if (!drag.locked) {
        if (Math.abs(drag.dx) < 6 && Math.abs(drag.dy) < 6) return;
        drag.locked = Math.abs(drag.dy) > Math.abs(drag.dx) ? 'y' : 'x';
        if (drag.locked === 'y') { drag = null; startAuto(); return; } /* اسکرولِ عمودی، دستِ ما نیست */
      }
      var now = Date.now(), dt = now - drag.lastT;
      if (dt > 0) { /* سرعتِ میان‌یافته برایِ پرتابِ نرم */
        drag.vx = 0.75 * drag.vx + 0.25 * ((e.clientX - drag.lastX) / dt);
        drag.lastX = e.clientX; drag.lastT = now;
      }
      var pos = slideIdx + drag.dx / width();
      setPos(pos);
      var n = testimonials.length;
      if (n) setDots(norm(Math.round(pos))); /* نقطه‌ها همراهِ دست عوض می‌شوند */
    }

    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag; drag = null;
      if (d.locked !== 'x') { startAuto(); return; }
      /* پیش‌بینیِ پرتاب: موقعیت + سرعتِ دست × ۱۶۰ میلی‌ثانیه */
      var proj = slideIdx + d.dx / width() + d.vx * 0.16;
      var target = proj > slideIdx + 0.3 ? slideIdx + 1
                 : proj < slideIdx - 0.3 ? slideIdx - 1
                 : slideIdx;
      if (target === slideIdx && Math.abs(d.vx) > 0.55) target = slideIdx + (d.vx > 0 ? 1 : -1);
      slideIdx = target;
      setDots(norm(target));
      animTo(target, 480, function () { /* بعد از توقف، به بازهٔ ۰ تا n-1 برمی‌گردیم */
        var n = testimonials.length;
        if (norm(target) !== target) { cancelAnim(); setPos(norm(target)); }
        slideIdx = norm(target);
      });
      startAuto();
    }

    slider.addEventListener('pointerdown', begin);
    slider.addEventListener('pointermove', move);
    slider.addEventListener('pointerup', end);
    slider.addEventListener('pointercancel', end);
    /* فقط مانعِ اسکرولِ صفحه در کشیدنِ افقی — رانندگیِ دوگانه نداریم */
    slider.addEventListener('touchmove', function (e) {
      if (drag && drag.locked === 'x') e.preventDefault();
    }, { passive: false });

    /* توقفِ خودکار وقتی کاربر روی کارت است یا اسلایدر دیده نمی‌شود */
    slider.addEventListener('mouseenter', function () { hoverPause = true; });
    slider.addEventListener('mouseleave', function () { hoverPause = false; });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) { offscreen = !entries[0].isIntersecting; },
        { threshold: 0.15 }).observe(slider);
    }
  }

  /* ---------- محتوای سایت از site.json ---------- */
  function renderSite() {
    R.setGfx(site.gfx);   /* v71 — آیکون‌هایِ جایگزینِ مدیر، اگر باشد */
    /* v72 — رنگِ پس‌زمینهٔ دایره‌ها (سبد، گفتگو، پشتیبانی) از پنل */
    document.documentElement.style.setProperty('--gfx-bg', site.gfxBg || '#ff96d5');
    document.querySelectorAll('[data-site="name"]').forEach(function (el) { el.textContent = site.name || 'بانویی'; });
    document.querySelectorAll('[data-site="tagline"]').forEach(function (el) { el.textContent = site.tagline || ''; });
    document.querySelectorAll('[data-site="about"]').forEach(function (el) { el.textContent = site.about || ''; });
    document.querySelectorAll('[data-site="shipping"]').forEach(function (el) { el.textContent = site.shipping || ''; });
    document.querySelectorAll('[data-site="guarantee"]').forEach(function (el) { el.textContent = site.guarantee || ''; });
    var ch = site.channels || {};
    ['instagram', 'telegram', 'whatsapp'].forEach(function (k) {
      document.querySelectorAll('[data-channel="' + k + '"]').forEach(function (a) {
        if (ch[k]) a.href = ch[k]; else a.style.display = 'none';
      });
    });
    document.querySelectorAll('[data-channel-text="phone"]').forEach(function (el) {
      el.textContent = ch.phone || '';
    });
    var tel = document.querySelector('[data-channel="phone"]');
    if (tel && ch.phone) {
      tel.href = 'tel:+' + R.normDigits(ch.phone).replace(/\D/g, '');
    }
    var y = document.getElementById('year');
    if (y) y.textContent = R.fa(new Date().getFullYear());
  }

  /* ---------- خطاها را قورت نده؛ جدا از رندر ---------- */
  /* منویِ همبری در js/icons.js به‌صورتِ مشترک برای همهٔ صفحه‌ها بسته می‌شود */
  function boot() {
    R.initTheme();
    R.bindThemeToggle();
    R.paintIcons();
    R.bindBottomNav();
    R.registerSW();
    var y = document.getElementById('year');
    if (y) y.textContent = R.fa(new Date().getFullYear());

    var siteP = R.fetchJSON('data/site.json').then(function (s) { site = s; })
      .catch(function () { site = { name: 'بانویی', channels: {} }; });
    var prodP = R.fetchJSON('data/products.json').then(function (p) { products = p || []; })
      .catch(function () { products = []; });
    var testP = R.fetchJSON('data/testimonials.json').then(function (t) { testimonials = t || []; })
      .catch(function () { testimonials = []; });

    Promise.all([siteP, prodP, testP]).then(function () {
      renderSite();
      renderFootCats();
      renderCatCovers();
      if (document.getElementById('catGrid')) {
        renderCategoryPage();
      } else if (document.getElementById('wishGrid')) {
        renderWishlist();
      } else {
        renderProducts();
        renderSaleSec();
        renderCatBanners();
        renderNewRow();
        bindSearch();
        renderFeaturedSlider();
        renderTestimonials();
      }
      R.paintIcons();
      R.bindReveal();
      /* پیش‌بارگیریِ هوشمند: عکسِ اولِ چند محصولِ اول از قبل گرفته می‌شود تا
         سرویس‌ورکر آن‌ها را در حافظهٔ گوشی داشته باشد؛ رویِ اینترنتِ اپراتور
         (مثلِ همراه اول) بازدیدِ بعدی و رفتن به صفحهٔ محصول فوری می‌شود */
      setTimeout(function () {
        products.filter(function (p) { return p.status !== 'hidden' && p.image; })
          .slice(0, 4).forEach(function (p) {
            var im = new Image();
            im.src = R.imgSrc(p);
          });
      }, 600);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
