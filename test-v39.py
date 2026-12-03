# تستِ v39: قابلیت‌هایِ تازه، با مرورگرِ واقعی (Playwright) رویِ شبیه‌سازِ کلودفلر
#   ۱) قابِ عکسِ خالص: تک‌لایه، پرشده با رنگِ نمونه‌برداری‌شده از حاشیهٔ عکس
#      (لایهٔ تاریِ قبلی رویِ عکسِ پس‌زمینه‌سفید لبهٔ سفیدِ ناهموار می‌ساخت)
#   ۲) سایهٔ جداکنندهٔ قابِ عکس و باکسِ توضیحات (پستِ یک‌تکه‌سفید)
#   ۳) نشانِ فوریتِ موجودیِ کم (۲ عدد یا کمتر: رنگِ اصلی + تپش)
#   ۴) نمایشِ تمام‌صفحهٔ عکس‌ها: لمسِ کاور، شمارنده، فلشِ بعدی، بستن با Esc
#   ۵) پُپِ قلبِ علاقه‌مندی: کلاسِ pop + ذره‌هایِ رنگی
#   ۶) تعویضِ عکسِ گالری: رنگِ قاب برایِ عکسِ تازه دوباره نمونه‌برداری می‌شود
# دادهٔ محصولات با route رهگیری می‌شود تا محصولِ آزمایشیِ خودمان را ببینیم
import json, struct, subprocess, time, sys, zlib
from playwright.sync_api import sync_playwright

def make_png(w, h, rgb):
    """یک PNGِ تک‌رنگِ ساده برایِ آزمایش (رنگِ حاشیه = رنگِ کلِ عکس)"""
    def chunk(typ, data):
        return struct.pack('>I', len(data)) + typ + data + \
               struct.pack('>I', zlib.crc32(typ + data) & 0xffffffff)
    row = bytes(rgb) * w
    raw = b''.join(b'\x00' + row for _ in range(h))
    return (b'\x89PNG\r\n\x1a\n' +
            chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) +
            chunk(b'IDAT', zlib.compress(raw)) +
            chunk(b'IEND', b''))

PINK = (214, 108, 145)   # رنگِ معلومِ عکسِ آزمایشی: نمونه‌برداری باید همین را بدهد
PNG = make_png(300, 300, PINK)

PRODUCTS = [
  {
    'id': 'p-test-bare', 'name': 'محصولِ آزمایشیِ خالص', 'price': 100000,
    'category': 'آزمایش', 'status': 'active', 'bare': 1,
    'cover': ['#f8c8d8', '#fde8ef'], 'icon': 'heart',
    'image': 'assets/products/test-bare.jpg', 'imgVer': 1700000000000,
    'images': ['assets/products/test-bare.jpg', 'assets/products/test-bare-2.jpg']
  },
  {
    'id': 'p-test-urgent', 'name': 'محصولِ کم‌مانده', 'price': 150000,
    'category': 'آزمایش', 'status': 'active', 'stock': 2,
    'cover': ['#f8c8d8', '#fde8ef'], 'icon': 'heart'
  },
  {
    'id': 'p-test-plain', 'name': 'محصولِ آزمایشیِ ساده', 'price': 200000,
    'category': 'آزمایش', 'status': 'active',
    'cover': ['#f8c8d8', '#fde8ef'], 'icon': 'heart'
  }
]

SITE = {'name': 'بانویی', 'domain': '', 'channels': {}}

srv = subprocess.Popen(['node', '/home/thaura/swtest/server.mjs'],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)

pass_n = fail_n = 0
def check(name, cond, extra=''):
    global pass_n, fail_n
    if cond:
        pass_n += 1
        print('  ✓ ' + name)
    else:
        fail_n += 1
        print('  ✗ ' + name + (' — ' + str(extra) if extra else ''))

def route_data(page):
    def handle(route):
        url = route.request.url
        if url.endswith('data/products.json'):
            route.fulfill(status=200, content_type='application/json',
                          body=json.dumps(PRODUCTS))
        elif url.endswith('data/site.json'):
            route.fulfill(status=200, content_type='application/json',
                          body=json.dumps(SITE))
        elif 'assets/products/test-bare' in url:
            route.fulfill(status=200, content_type='image/png', body=PNG)
        else:
            route.continue_()
    page.route('**/*', handle)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        # سرویس‌ورکر مسدود: وگرنه درخواستِ داده از کشِ خودش جواب می‌گیرد
        ctx = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        page = ctx.new_page()
        route_data(page)

        # ---------- ۱ و ۲ و ۳) هوم: قابِ یکدست، سایهٔ جداکننده، نشانِ فوریت ----------
        page.goto('http://127.0.0.1:8899/index.html')
        page.wait_for_timeout(900)
        cover = page.query_selector('.card .cover.with-img.bare')
        if cover:
            bgc = cover.evaluate("function (el) { return el.style.background; }").replace(' ', '')
            want = 'rgb(' + str(PINK[0]) + ',' + str(PINK[1]) + ',' + str(PINK[2]) + ')'
            check('قابِ عکسِ خالص با رنگِ نمونه‌برداری‌شده پر شد (' + want + ')', bgc == want, bgc)
            after = cover.evaluate("""function (el) {
              var s = getComputedStyle(el, '::after');
              return { img: s.content, bg: s.backgroundImage };
            }""")
            has_grad = cover.evaluate("""function (el) {
              var s = getComputedStyle(el, '::after');
              return (s.content !== 'none' && s.content !== '') &&
                     s.backgroundImage.indexOf('gradient') !== -1;
            }""")
            check('سایهٔ جداکنندهٔ پایینِ قاب هست (گرادیانِ ::after)', has_grad, str(after))
            bb = cover.evaluate("function (el) { return getComputedStyle(el).borderBottomWidth; }")
            check('مرزِ خطِ ظریفِ پایینِ قاب هست', bb not in ('0px', ''), bb)
        urgent = page.query_selector('.card .stock-badge.urgent')
        check('نشانِ فوریتِ «فقط ۲ عدد مانده» با رنگِ اصلی آمد', bool(urgent),
              urgent.inner_text() if urgent else 'پیدا نشد')

        # ---------- ۴) پُپِ قلبِ علاقه‌مندی ----------
        wish = page.query_selector('.card .wish-btn')
        if wish:
            wish.click()
            page.wait_for_timeout(250)
            popped = wish.evaluate("function (el) { return el.classList.contains('pop'); }")
            parts = page.eval_on_selector_all('.wish-btn .hp', "function (els) { return els.length; }")
            check('قلب با لمس، کلاسِ پُپ گرفت', popped)
            check('ذره‌هایِ رنگیِ دورِ قلب پخش شدند', parts >= 5, str(parts) + ' ذره')
        else:
            check('قلبِ کارت پیدا نشد', False)

        # ---------- ۵) نمایشِ تمام‌صفحه در صفحهٔ محصول ----------
        page.goto('http://127.0.0.1:8899/product.html?id=p-test-bare')
        page.wait_for_timeout(900)
        mc = page.query_selector('#mainCover')
        check('کاورِ اصلیِ صفحهٔ محصول هست', bool(mc))
        if mc:
            mc.click()
            page.wait_for_timeout(300)
            v = page.query_selector('#fsViewer.open')
            check('لمسِ عکس، نمایشِ تمام‌صفحه را باز کرد', bool(v))
            if v:
                cnt = v.eval_on_selector('.fs-count', "function (el) { return el.textContent; }") \
                    if False else page.eval_on_selector('#fsViewer .fs-count', "function (el) { return el.textContent; }")
                check('شمارندهٔ «۱ از ۲» درست است', cnt == '۱ از ۲', cnt)
                page.click('#fsViewer .fs-arrow.next')
                page.wait_for_timeout(250)
                cnt2 = page.eval_on_selector('#fsViewer .fs-count', "function (el) { return el.textContent; }")
                check('فلشِ بعدی، عکسِ دوم را نشان داد («۲ از ۲»)', cnt2 == '۲ از ۲', cnt2)
                page.keyboard.press('Escape')
                page.wait_for_timeout(200)
                gone = page.eval_on_selector('#fsViewer', "function (el) { return !el.classList.contains('open'); }")
                check('کلیدِ Esc، نمایشِ تمام‌صفحه را بست', gone)

        # ---------- ۶) تعویضِ گالری: رنگِ قاب دوباره نمونه‌برداری می‌شود ----------
        if mc:
            thumbs = page.query_selector_all('.gal-thumb')
            if len(thumbs) == 2:
                thumbs[1].click()
                page.wait_for_timeout(500)
                bgc2 = mc.evaluate("function (el) { return el.style.background; }").replace(' ', '')
                check('بعد از تعویضِ عکسِ گالری، قاب دوباره رنگِ نمونه‌برداری‌شده گرفت',
                      bgc2.startswith('rgb('), bgc2)

        browser.close()
finally:
    srv.terminate()

print()
print('نتیجه: ' + str(pass_n) + ' موفق، ' + str(fail_n) + ' ناموفق')
sys.exit(1 if fail_n else 0)
