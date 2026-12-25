/* ============================================================
   بانویی — js/support.js  (v70 — گفتگویِ پشتیبانیِ آنلاین)
   دکمهٔ شناورِ زیبا در گوشهٔ صفحه؛ پنجرهٔ گفتگو با دو پرده:
   ۱. خانه: سوالاتِ متداولِ بانویی + دکمهٔ شروعِ گفتگو
   ۲. گفتگو: مهمان اول نام، موبایل و موضوع را ثبت می‌کند؛
      عضوِ سایت فقط موضوع را انتخاب می‌کند (بقیه از نشست).
   عکس با همان فشرده‌سازِ بی‌افتِ کیفیتِ سایت ارسال می‌شود.
   پایانِ گفتگو هم برایِ مشتری هم برایِ پشتیبانی.
   ============================================================ */
(function () {
  'use strict';
  var R = window.Nina;
  if (!R) return;

  var K_THREAD = 'nina_v1_chat_thread';   /* گفتگویِ بازِ همین مرورگر */
  var pollTimer = null;

  /* ---------- موضوع‌هایِ پیش‌فرضِ گفتگو ---------- */
  var SUBJECTS = [
    'پیگیریِ سفارش',
    'مشاورهٔ انتخابِ سایز',
    'تعویض یا مرجوعی',
    'سوالِ دربارهٔ محصول',
    'مشکلِ در پرداخت',
    'سایرِ موضوعات'
  ];

  /* ---------- سوالاتِ متداولِ بانویی (پردهٔ اول) ----------
     هر پاسخ با موضوعِ خودش گره خورده؛ «ادامهٔ این گفتگو» همان
     موضوع را در فرمِ گفتگو پیش‌فرض می‌کند. */
  var FAQ = [
    { q: 'امکان تعویض یا مرجوعی هست؟', s: 'تعویض یا مرجوعی',
      a: 'سوتین تا زمانی که اتیکت به آن وصل است و شسته نشده، قابلِ تعویض است.\n' +
         'شورت و مایو به دلیلِ تماسِ مستقیم با پوست، بهداشتی است و مرجوع نمی‌شود؛ مگر عیبِ تولیدی داشته باشد.\n' +
         'اگر سفارش هنوز به پست تحویل نشده باشد، می‌توانید لغو یا تعویض بخواهید.\n' +
         'شرایطِ کامل در بخشِ «خدماتِ مشتریان» در پاورقیِ سایت آمده است.' },
    { q: 'از انتخابِ سایز مطمئن نیستم، چه کنم؟', s: 'مشاورهٔ انتخابِ سایز',
      a: 'در صفحهٔ هر محصولِ سوتین و شورت، دکمهٔ «راهنمایِ سایز و اندازه‌گیری» هست؛ با دو اندازهٔ ساده، جدولِ سایزِ دقیقِ خودتان را پیدا می‌کنید.\n' +
         'اگر باز هم شک داشتید، همین‌جا موضوعِ «مشاورهٔ انتخابِ سایز» را انتخاب کنید تا راهنمایی‌تان کنیم.' },
    { q: 'حدوداً چه قدر طول می‌کشد سفارش برسد؟', s: 'پیگیریِ سفارش',
      a: 'سفارش‌ها با پستِ پیشتاز ارسال می‌شوند.\n' +
         'تهران: معمولاً ۲ تا ۳ روزِ کاری.\n' +
         'سایرِ شهرها: معمولاً ۳ تا ۷ روزِ کاری.\n' +
         'بعد از ارسال، کدِ رهگیریِ پست با پیامک برایتان ارسال می‌شود.' },
    { q: 'سفارشم را چطور پیگیری کنم؟', s: 'پیگیریِ سفارش',
      a: 'کدِ رهگیریِ پست با پیامک برایتان ارسال می‌شود؛ آن را در سایتِ post.ir وارد کنید.\n' +
         'اگر کدِ رهگیری را ندارید، کدِ سفارشِ خود را در همین گفتگو بفرستید تا پیگیری کنیم.' },
    { q: 'امکان ارسالِ محرمانه و بسته‌بندیِ ساده هست؟', s: 'سایرِ موضوعات',
      a: 'بله. همهٔ بسته‌ها بدونِ درجِ نامِ جنس و با بسته‌بندیِ کاملاً ساده و محرمانه ارسال می‌شوند؛ رویِ بسته هیچ چیزی از محتوایِ آن مشخص نیست.' },
    { q: 'پرداخت چطور انجام می‌شود؟', s: 'مشکلِ در پرداخت',
      a: 'پرداخت از طریقِ درگاهِ امنِ بانکی انجام می‌شود.\n' +
         'اگر در پرداخت به مشکل خوردید، موضوعِ «مشکلِ در پرداخت» را انتخاب کنید و کدِ سفارش را بفرستید تا بررسی کنیم.' }
  ];

  /* ---------- نشستِ عضو (اگر وارد شده باشد) ---------- */
  function member() {
    try {
      var s = JSON.parse(localStorage.getItem('nina_v1_session') || 'null');
      return (s && s.token) ? s : null;
    } catch (e) { return null; }
  }
  function faToLatin(s) {
    return String(s || '').replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); })
      .replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).trim();
  }
  function validPhone(p) { return /^09\d{9}$/.test(p); }

  /* ---------- فشرده‌سازِ عکس — همان روشِ بی‌افتِ کیفیتِ پنل ---------- */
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
          resolve(cv.toDataURL('image/jpeg', quality));
        };
        img.onerror = function () { reject(new Error('عکس خوانده نشد')); };
        img.src = fr.result;
      };
      fr.onerror = function () { reject(new Error('فایل خوانده نشد')); };
      fr.readAsDataURL(file);
    });
  }
  /* تا زیرِ سقف، کیفیت را نرم کم می‌کند؛ افتِ محسوسی در عکس نیست */
  function compressToLimit(file, limitChars) {
    var q = 0.72;
    function step() {
      return compressImage(file, 1000, q).then(function (data) {
        if (data.length <= limitChars || q <= 0.32) return data;
        q -= 0.1;
        return step();
      });
    }
    return step();
  }

  /* ---------- ساختِ المان‌ها ---------- */
  var fab, ov, sheet, homeView, chatView, msgList, composer, pollId = null;

  function el(html) {
    var d = document.createElement('div');
    d.innerHTML = html.trim();
    return d.firstChild;
  }
  function timeFa(ts) {
    try {
      var d = new Date(ts), now = new Date();
      var hm = d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
      if (d.toDateString() === now.toDateString()) return hm;
      return d.toLocaleDateString('fa-IR', { month: 'numeric', day: 'numeric' }) + '، ' + hm;
    } catch (e) { return ''; }
  }

  function build() {
    /* دکمهٔ شناور */
    fab = el('<button type="button" class="sp-fab" aria-label="گفتگویِ پشتیبانیِ آنلاین">' + R.gfxImg('chat', 'sp-fab-img', 30) + '</button>');
    document.body.appendChild(fab);
    fab.addEventListener('click', openPanel);

    /* پنجرهٔ گفتگو */
    ov = el('<div class="sp-overlay"></div>');
    sheet = el(
      '<div class="sp-sheet" role="dialog" aria-modal="true" aria-label="پشتیبانیِ بانویی">' +
        '<div class="sp-head">' +
          '<div class="sp-head-ava">' + R.gfxImg('headset', 'sp-ava-img', 26) + '</div>' +
          '<div class="sp-head-t"><b>پشتیبانیِ بانویی</b><span>پاسخگویِ سوالاتِ شما هستیم</span></div>' +
          '<button type="button" class="sp-close" aria-label="بستن">' + R.icon('x') + '</button>' +
        '</div>' +
        '<div class="sp-views"></div>' +
      '</div>');
    ov.appendChild(sheet);
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) closePanel(); });
    sheet.querySelector('.sp-close').addEventListener('click', closePanel);

    homeView = buildHome();
    chatView = buildChat();
    chatView.style.display = 'none';   /* تا اولین باز شدن، فقط خانه دیده می‌شود */
    sheet.querySelector('.sp-views').appendChild(homeView);
    sheet.querySelector('.sp-views').appendChild(chatView);
  }

  /* ---------- پردهٔ اول: سوالاتِ متداول ---------- */
  function buildHome() {
    var v = el('<div class="sp-view sp-home"></div>');
    var intro = el(
      '<div class="sp-intro">' +
        '<p>چطور می‌توانیم کمکتان کنیم؟ سوالِ خود را در فهرستِ زیر پیدا کنید یا گفتگو را شروع کنید.</p>' +
      '</div>');
    v.appendChild(intro);
    var list = el('<div class="sp-faq"></div>');
    FAQ.forEach(function (f, i) {
      var item = el(
        '<div class="sp-faq-item">' +
          '<button type="button" class="sp-faq-q"><span>' + R.esc(f.q) + '</span>' + R.icon('chevron-down') + '</button>' +
          '<div class="sp-faq-a"></div>' +
        '</div>');
      var a = item.querySelector('.sp-faq-a');
      String(f.a).split('\n').forEach(function (line) {
        if (!line.trim()) return;
        a.appendChild(el('<p>' + R.esc(line) + '</p>'));
      });
      a.appendChild(el('<button type="button" class="sp-faq-go">ادامهٔ این گفتگو</button>'));
      (function (idx) {
        item.querySelector('.sp-faq-q').addEventListener('click', function () { item.classList.toggle('open'); });
        a.querySelector('.sp-faq-go').addEventListener('click', function () { startChatFlow(FAQ[idx].s); });
      })(i);
      list.appendChild(item);
    });
    v.appendChild(list);
    var foot = el('<div class="sp-home-foot"></div>');
    var btn = el('<button type="button" class="sp-start-btn">' + R.icon('chat') + ' شروعِ گفتگو با پشتیبانی</button>');
    btn.addEventListener('click', function () { startChatFlow(''); });
    foot.appendChild(btn);
    v.appendChild(foot);
    return v;
  }

  /* ---------- پردهٔ دوم: گفتگو ---------- */
  function buildChat() {
    var v = el('<div class="sp-view sp-chat"></div>');
    v.innerHTML =
      '<div class="sp-form"></div>' +
      '<div class="sp-msgs" aria-live="polite"></div>' +
      '<div class="sp-thumb"></div>' +
      '<div class="sp-composer">' +
        '<button type="button" class="sp-attach" aria-label="پیوستِ عکس">' + R.icon('image') + '</button>' +
        '<input type="file" accept="image/*" class="sp-file" hidden>' +
        '<input type="text" class="sp-text" placeholder="پیامی بنویسید..." maxlength="2000">' +
        '<button type="button" class="sp-send" aria-label="ارسال">' + R.icon('send') + '</button>' +
      '</div>' +
      '<div class="sp-ended"></div>';
    return v;
  }

  /* فرمِ شروع: مهمان = نام + موبایل + موضوع؛ عضو = فقط موضوع */
  function renderForm(container, presetSubject) {
    container.innerHTML = '';
    var m = member();
    var box = el('<div class="sp-form-in"></div>');
    if (m) {
      box.appendChild(el('<p class="sp-hello">' + R.esc((m.name || '') + ' ' + (m.family || '')).trim() +
        ' عزیز، خوش آمدید. فقط موضوعِ گفتگو را انتخاب کنید:</p>'));
    } else {
      box.appendChild(el('<p class="sp-hello">برایِ شروعِ گفتگو، لطفاً مشخصاتِ زیر را کامل کنید:</p>'));
      box.appendChild(el('<div class="sp-field"><label for="sp-name">نام و نامِ خانوادگی</label>' +
        '<input id="sp-name" type="text" autocomplete="name" placeholder="مثلاً: نینا محمدی"></div>'));
      box.appendChild(el('<div class="sp-field"><label for="sp-phone">شمارهٔ موبایل</label>' +
        '<input id="sp-phone" type="tel" dir="ltr" inputmode="tel" autocomplete="tel" placeholder="09123456789"></div>'));
    }
    var opts = SUBJECTS.map(function (s) {
      return '<option value="' + R.esc(s) + '"' + (s === presetSubject ? ' selected' : '') + '>' + R.esc(s) + '</option>';
    }).join('');
    box.appendChild(el('<div class="sp-field"><label for="sp-subject">موضوعِ گفتگو</label>' +
      '<select id="sp-subject"><option value="">انتخابِ موضوع...</option>' + opts + '</select></div>'));
    var btn = el('<button type="button" class="sp-start-btn">' + R.icon('chat') + ' شروعِ گفتگو</button>');
    btn.addEventListener('click', function () { doStart(); });
    box.appendChild(btn);
    container.appendChild(box);

    function doStart() {
      var subject = container.querySelector('#sp-subject').value;
      if (!subject) { alert('لطفاً موضوعِ گفتگو را انتخاب کنید.'); return; }
      var payload;
      if (m) {
        payload = { token: m.token, subject: subject };
      } else {
        var name = container.querySelector('#sp-name').value.trim();
        var phone = faToLatin(container.querySelector('#sp-phone').value).replace(/\D/g, '');
        if (phone.length === 10 && phone.charAt(0) === '9') phone = '0' + phone;
        if (!name) { alert('لطفاً نام و نامِ خانوادگی را بنویسید.'); return; }
        if (!validPhone(phone)) { alert('شمارهٔ موبایل معتبر نیست؛ مثلاً ۰۹۱۲۳۴۵۶۷۸۹'); return; }
        payload = { name: name, phone: phone, subject: subject };
      }
      btn.disabled = true;
      window.NinaAPI.chatStart(payload).then(function (r) {
        if (!r || !r.id) throw new Error(r && r.error ? r.error : 'شروعِ گفتگو ناموفق بود');
        pollId = r.id;
        try { sessionStorage.setItem(K_THREAD, r.id); } catch (e) {}
        enterChat(r.id, subject);
      }).catch(function (e) {
        btn.disabled = false;
        alert(e.message || 'اتصال برقرار نشد؛ دوباره تلاش کنید.');
      });
    }
  }

  /* ---------- نمایشِ پیام‌ها ---------- */
  function msgHTML(m) {
    var mine = m.side === 'user';
    var img = m.img ? '<img class="sp-msg-img" src="' + R.esc(m.img) + '" alt="عکسِ پیام" loading="lazy">' : '';
    var txt = m.text ? '<p>' + R.esc(m.text) + '</p>' : '';
    if (m.side === 'sys') return '<div class="sp-msg sys"><span>' + R.esc(m.text) + '</span></div>';
    return '<div class="sp-msg ' + (mine ? 'me' : 'them') + '">' + img + txt +
      '<time>' + R.esc(timeFa(m.ts)) + '</time></div>';
  }
  function renderMsgs(msgs) {
    msgList.innerHTML = (msgs || []).map(msgHTML).join('');
    msgList.scrollTop = msgList.scrollHeight;
  }
  function fetchThread() {
    if (!pollId) return;
    window.NinaAPI.chatThread(pollId).then(function (r) {
      if (!r || !r.thread) return;
      renderMsgs(r.msgs);
      var ended = r.thread.status !== 'open';
      composer.classList.toggle('disabled', ended);
      chatView.querySelector('.sp-ended').textContent = ended ? 'این گفتگو پایان یافته است. برایِ سوالِ تازه، گفتگویِ جدیدی شروع کنید.' : '';
      updateEndBtn();
      if (ended && pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    }).catch(function () {});
  }

  /* ---------- ورود به صفحهٔ گفتگو ---------- */
  function enterChat(id, subject) {
    pollId = id;
    homeView.style.display = 'none';
    chatView.style.display = '';
    var form = chatView.querySelector('.sp-form');
    form.style.display = 'none';   /* فرم فقط پیش از شروع است */
    msgList = chatView.querySelector('.sp-msgs');
    composer = chatView.querySelector('.sp-composer');
    chatView.querySelector('.sp-ended').textContent = '';
    composer.classList.remove('disabled');
    bindComposer();
    fetchThread();
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(fetchThread, 4000);
  }

  var pendingImg = '';
  var endBtn = null;   /* دکمهٔ پایانِ گفتگو در هدر */
  function updateEndBtn() {
    if (!endBtn) return;
    var ended = chatView.querySelector('.sp-composer').classList.contains('disabled');
    endBtn.hidden = chatView.style.display === 'none' || !pollId || ended;
  }
  function bindComposer() {
    if (composer._bound) return;
    composer._bound = true;
    var textIn = composer.querySelector('.sp-text');
    var fileIn = composer.querySelector('.sp-file');
    var thumb = chatView.querySelector('.sp-thumb');
    function send() {
      var text = textIn.value.trim();
      if (!text && !pendingImg) return;
      var img = pendingImg; pendingImg = ''; thumb.innerHTML = '';
      textIn.value = '';
      window.NinaAPI.chatMsg(pollId, text, img).then(function () {
        fetchThread();
      }).catch(function (e) {
        textIn.value = text; if (img) { pendingImg = img; showThumb(img); }
        alert(e.message || 'ارسال نشد؛ دوباره تلاش کنید.');
      });
    }
    function showThumb(data) {
      thumb.innerHTML = '<div class="sp-thumb-in"><img src="' + R.esc(data) + '" alt="عکسِ پیوست">' +
        '<button type="button" class="sp-thumb-x" aria-label="حذفِ عکس">' + R.icon('x') + '</button></div>';
      thumb.querySelector('.sp-thumb-x').addEventListener('click', function () {
        pendingImg = ''; thumb.innerHTML = '';
      });
    }
    composer.querySelector('.sp-send').addEventListener('click', send);
    textIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') send(); });
    composer.querySelector('.sp-attach').addEventListener('click', function () { fileIn.click(); });
    fileIn.addEventListener('change', function () {
      var f = fileIn.files && fileIn.files[0];
      fileIn.value = '';
      if (!f) return;
      if (f.size > 15 * 1024 * 1024) { alert('حجمِ عکس بیش از حدِ مجاز است؛ عکسِ کوچک‌تری انتخاب کنید.'); return; }
      compressToLimit(f, 220000).then(function (data) {
        pendingImg = data;
        showThumb(data);
      }).catch(function () { alert('عکس خوانده نشد.'); });
    });
  }

  /* ---------- پایانِ گفتگو (مشتری) ---------- */
  function endChat() {
    if (!pollId) return;
    if (!confirm('گفتگو را پایان بدهیم؟')) return;
    window.NinaAPI.chatEnd(pollId).then(function () {
      try { sessionStorage.removeItem(K_THREAD); } catch (e) {}
      fetchThread();
    }).catch(function (e) { alert(e.message || 'انجام نشد.'); });
  }

  /* ---------- باز و بستهٔ پنجره ---------- */
  function openPanel() {
    ov.classList.add('open');
    document.body.style.overflow = 'hidden';
    var saved = null;
    try { saved = sessionStorage.getItem(K_THREAD); } catch (e) {}
    if (saved) {
      /* گفتگویِ بازِ قبلی: مستقیم به همان گفتگو */
      pollId = saved;
      homeView.style.display = 'none';
      chatView.style.display = '';
      msgList = chatView.querySelector('.sp-msgs');
      composer = chatView.querySelector('.sp-composer');
      chatView.querySelector('.sp-form').style.display = 'none';
      bindComposer();
      updateEndBtn();
      fetchThread();
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(fetchThread, 4000);
    } else {
      homeView.style.display = '';
      chatView.style.display = 'none';
      pollId = null;
    }
    requestAnimationFrame(function () { requestAnimationFrame(function () { ov.classList.add('in'); }); });
  }
  function closePanel() {
    ov.classList.remove('in');
    document.body.style.overflow = '';
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    setTimeout(function () { ov.classList.remove('open'); }, 200);
  }

  /* شروعِ گفتگو از دکمه‌ها و «ادامهٔ این گفتگو» */
  function startChatFlow(presetSubject) {
    homeView.style.display = 'none';
    chatView.style.display = '';
    msgList = chatView.querySelector('.sp-msgs');
    composer = chatView.querySelector('.sp-composer');
    msgList.innerHTML = '';
    chatView.querySelector('.sp-ended').textContent = '';
    var form = chatView.querySelector('.sp-form');
    form.style.display = '';
    renderForm(form, presetSubject);
    /* دکمهٔ پایان و بازگشت به خانه در بالایِ فرم */
    var back = el('<button type="button" class="sp-back">' + R.icon('chevron-right') + ' بازگشت به سوالاتِ متداول</button>');
    back.addEventListener('click', function () {
      form.style.display = 'none';
      homeView.style.display = '';
    });
    form.insertBefore(back, form.firstChild);
    updateEndBtn();
  }

  function boot() {
    build();
    /* دکمهٔ پایانِ گفتگو در هدرِ گفتگو (سمتِ مشتری) */
    endBtn = el('<button type="button" class="sp-end-btn" hidden>' + R.icon('end') + ' پایانِ گفتگو</button>');
    endBtn.addEventListener('click', endChat);
    sheet.querySelector('.sp-head').appendChild(endBtn);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
