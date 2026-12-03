# تستِ v38: سه قابلیتِ تازه، با مرورگرِ واقعی (Playwright) رویِ شبیه‌سازِ کلودفلر
#   ۱) عکسِ خالص در هوم دیگر بریده نمی‌شود: object-fit عکسِ اصلی = contain
#      (ریشهٔ باگ: object-fit:cover عکس را برایِ پرکردنِ قابِ ۲۳۰ پیکسلی می‌بُرید)
#      + پس‌زمینهٔ تاریِ خودِ عکس (bare-bg) پشتِ آن هست
#   ۲) گالریِ صفحهٔ محصول: با بیش از یک عکس، نوارِ بندانگشتی می‌آید و
#      لمسِ بندانگشتی، عکسِ کاورِ اصلی را عوض می‌کند
#   ۳) جلوهٔ «به سبد اضافه شد»: توست می‌آید و دکمهٔ سبد کلاسِ bump می‌گیرد
# دادهٔ محصولات با route رهگیری می‌شود تا محصولِ آزمایشیِ خودمان را ببینیم
# (بدونِ دست‌زدن به data/products.json واقعیِ ریپو)
import base64, subprocess, time, sys
from playwright.sync_api import sync_playwright

# یک عکسِ عمودیِ آزمایشی (۱۰۰×۴۰۰): با cover بریده می‌شد، با contain کامل دیده می‌شود
PNG = base64.b64decode(
  'iVBORw0KGgoAAAANSUhEUgAAAGQAAAGQCAYAAABk1XxpAAAABmJLR0QA/wD/AP+gvaeTAAAA'
  'AXRSTlMAQObYZgAAAAlwSFlzAAALEwAACxMBAJqcGAAAAB1pVFh0Q29tbWVudAAAAAAAQ2Fw'
  'dHVyZWQgYnkgUGFpbnQgMy4xNb6zrCwAAAAgdEVYdGljYzoAAGQAAAGQAABkAABkAACAP1ty'
  'zgAAAABJRU5ErkJggg==')

PRODUCTS = [
  {
    'id': 'p-test-bare', 'name': 'محصولِ آزمایشیِ خالص', 'price': 100000,
    'category': 'آزمایش', 'status': 'active', 'bare': 1,
    'cover': ['#f8c8d8', '#fde8ef'], 'icon': 'heart',
    'image': 'assets/products/test-bare.jpg', 'imgVer': 1700000000000,
    'images': ['assets/products/test-bare.jpg', 'assets/products/test-bare-2.jpg']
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
                          body=__import__('json').dumps(PRODUCTS))
        elif url.endswith('data/site.json'):
            route.fulfill(status=200, content_type='application/json',
                          body=__import__('json').dumps(SITE))
        elif 'assets/products/test-bare.jpg' in url:
            route.fulfill(status=200, content_type='image/png', body=PNG)
        elif 'assets/products/test-bare-2.jpg' in url:
            route.fulfill(status=200, content_type='image/png', body=PNG)
        else:
            route.continue_()
    page.route('**/*', handle)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        # سرویس‌ورکر مسدود: وگرنه درخواستِ داده از کشِ خودش (دادهٔ واقعیِ ریپو)
        # جواب می‌گیرد و محصولِ آزمایشیِ ما به صفحه نمی‌رسد
        ctx = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        page = ctx.new_page()
        route_data(page)

        # ---------- ۱) عکسِ خالص در هوم ----------
        page.goto('http://127.0.0.1:8899/index.html')
        page.wait_for_timeout(800)
        fg = page.query_selector('.card .cover.with-img.bare img.bare-fg')
        bg = page.query_selector('.card .cover.with-img.bare img.bare-bg')
        check('هوم: عکسِ خالص دو لایه رندر شد (پس‌زمینهٔ تاری + عکسِ کامل)', bool(fg and bg))
        if fg:
            fit = fg.evaluate("function (el) { return getComputedStyle(el).objectFit; }")
            check('هوم: عکسِ اصلی با object-fit:contain است (بدونِ برش و زوم)', fit == 'contain', fit)
        if bg:
            filt = bg.evaluate("function (el) { return getComputedStyle(el).filter; }")
            check('هوم: پس‌زمینهٔ پشتِ عکس، تاریِ خودِ عکس است', 'blur' in filt, filt)

        # ---------- ۲) گالریِ صفحهٔ محصول ----------
        page.goto('http://127.0.0.1:8899/product.html?id=p-test-bare')
        page.wait_for_timeout(800)
        thumbs = page.query_selector_all('.gal-thumbs .gal-thumb')
        check('صفحهٔ محصول: نوارِ بندانگشتی با ۲ عکس ساخته شد', len(thumbs) == 2, str(len(thumbs)))
        if len(thumbs) == 2:
            before = page.eval_on_selector('#mainCover img.bare-fg', "function (el) { return el.src; }")
            thumbs[1].click()
            page.wait_for_timeout(300)
            after = page.eval_on_selector('#mainCover img.bare-fg', "function (el) { return el.src; }")
            on2 = page.eval_on_selector_all('.gal-thumb', "function (els) { return els.map(function (e) { return e.classList.contains('on'); }); }")
            check('لمسِ بندانگشتیِ دوم، عکسِ کاورِ اصلی را عوض کرد', before != after, before + ' → ' + after)
            check('بندانگشتیِ انتخاب‌شده نشانِ «فعال» گرفت', on2 == [False, True], str(on2))

        # ---------- ۳) جلوهٔ «به سبد اضافه شد» ----------
        page.goto('http://127.0.0.1:8899/product.html?id=p-test-plain')
        page.wait_for_timeout(800)
        add = page.query_selector('#addCart')
        check('دکمهٔ «افزودن به سبد» هست', bool(add))
        if add:
            add.click()
            page.wait_for_timeout(400)
            toast = page.query_selector('#ninaCartToast.show')
            txt = toast.inner_text() if toast else ''
            check('توستِ «به سبد اضافه شد» با نامِ محصول آمد',
                  bool(toast) and ('محصولِ آزمایشیِ ساده' in txt), txt[:60])
            bumped = page.evaluate("function () { var el = document.querySelector('.cart-btn') || document.querySelector('.bottom-nav a.cart-tab'); return el ? el.classList.contains('bump') : false; }")
            check('دکمهٔ سبد کلاسِ جهش (bump) گرفت', bumped)
            cnt = page.eval_on_selector('.cart-btn .cart-count', "function (el) { return el.textContent; }")
            check('شمارندهٔ سبد به ۱ رسید', cnt == '۱', cnt)

        browser.close()
finally:
    srv.terminate()

print()
print('نتیجه: ' + str(pass_n) + ' موفق، ' + str(fail_n) + ' ناموفق')
sys.exit(1 if fail_n else 0)
