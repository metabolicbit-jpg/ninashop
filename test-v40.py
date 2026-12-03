# تستِ v40: پنلِ چندنفره و آیکنِ سبد، با مرورگرِ واقعی (Playwright)
#   ۱) همگام‌سازیِ زندهٔ پنل: محتوایِ D1 (تغییرِ همکار) در پنلِ دیگر می‌آید؛
#      حتی وقتی سرویس‌ورکر کشِ کهنه دارد (درخواستِ صفحهٔ /admin از کش می‌گذرد)
#   ۲) محافظت از ویرایشِ در جریان: تایپِ مدیر، با همگام‌سازی رونویسی نمی‌شود
#   ۳) انقضایِ «منتشرنشده»هایِ کهنه: ویرایشِ رهاشدهٔ بیش از یک شبانه‌روز
#      دیگر همگام‌سازی را بلاک نمی‌کند و بعداً رویِ تغییرِ همکار نمی‌نویسد
#   ۴) تامنیلِ عکس‌ها در پنل: مسیرِ درست نسبت به ریشهٔ سایت، نه /admin/assets
#   ۵) آیکنِ سبد: خالی = سبدِ خطی، پر = سبدِ پر + شمارنده؛ بدونِ رقابت با paintIcons
# دادهٔ D1 با route رهگیری می‌شود؛ به دادهٔ واقعیِ ریپو دست نمی‌زنیم
import json, subprocess, time, sys
from playwright.sync_api import sync_playwright

D1_SITE = {'name': 'بانویی', 'tagline': 'زندهٔ D1', 'about': '', 'domain': '',
           'shipping': '', 'guarantee': '', 'noindex': False,
           'channels': {}, 'payments': {}, 'banners': []}
REPO_SITE = {'name': 'بانویی', 'tagline': 'قدیمیِ ریپو'}
D1_PRODUCTS = [
  {'id': 'p-t40', 'name': 'محصولِ آزمایش', 'price': 100000, 'category': 'آزمایش',
   'status': 'active', 'image': 'assets/products/t40.jpg', 'imgVer': 1700000000000,
   'images': ['assets/products/t40.jpg'], 'cover': ['#f8c8d8', '#fde8ef'], 'icon': 'heart'}]
D1_CATS = [{'name': 'آزمایش'}]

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

def d1_body(key, data):
    return json.dumps({'key': key, 'data': data})

def admin_routes(page, site_tagline='زندهٔ D1', products=None):
    products = products if products is not None else D1_PRODUCTS
    def handle(route):
        url = route.request.url
        if '/api/content/site' in url:
            body = dict(D1_SITE); body['tagline'] = site_tagline
            route.fulfill(status=200, content_type='application/json', body=d1_body('site', body))
        elif '/api/content/products' in url:
            route.fulfill(status=200, content_type='application/json', body=d1_body('products', products))
        elif '/api/content/categories' in url:
            route.fulfill(status=200, content_type='application/json', body=d1_body('categories', D1_CATS))
        elif '/api/' in url:
            route.fulfill(status=404, content_type='application/json', body='{"error":"nf"}')
        elif url.endswith('data/site.json'):
            route.fulfill(status=200, content_type='application/json', body=json.dumps(REPO_SITE))
        elif url.endswith('data/products.json') or url.endswith('data/categories.json'):
            route.fulfill(status=200, content_type='application/json', body='{}')
        elif 'assets/products/t40.jpg' in url:
            route.fulfill(status=200, content_type='image/png', body=b'x')
        else:
            route.continue_()
    page.route('**/*', handle)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ================= الف) پنل: همگام‌سازیِ زنده، تامنیل، انقضا =================
        ctx = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        ctx.add_init_script(
            "localStorage.setItem('nina_v1_admin_token', 'test-token');"
            "localStorage.setItem('nina_v1_gh_token', 'test-gh');"
            "localStorage.setItem('nina_v1_gh_user', 'u');"
            "localStorage.setItem('nina_v1_gh_repo', 'r');")
        page = ctx.new_page()
        admin_routes(page)

        # ---------- ۱) محتوایِ زندهٔ D1 جای فایلِ ریپو ----------
        page.goto('http://127.0.0.1:8899/admin/index.html')
        page.wait_for_timeout(1200)
        tag = page.eval_on_selector('#s-tagline', "function (el) { return el.value; }")
        check('پنل: شعارِ زندهٔ D1 آمد (نه فایلِ کهنهٔ ریپو)', tag == 'زندهٔ D1', tag)

        # ---------- ۲) محافظت از ویرایشِ در جریان ----------
        page.click('.bottom-nav a[data-pane="site"]')
        page.wait_for_timeout(200)
        page.fill('#s-tagline', 'ویرایشِ خودم')
        page.evaluate('window.__syncContent()')
        page.wait_for_timeout(500)
        tag2 = page.eval_on_selector('#s-tagline', "function (el) { return el.value; }")
        check('تایپِ مدیر با همگام‌سازی رونویسی نشد', tag2 == 'ویرایشِ خودم', tag2)

        # ---------- ۳) تامنیل‌ها: مسیرِ درست نسبت به ریشهٔ سایت ----------
        page.click('.bottom-nav a[data-pane="products"]')
        page.wait_for_timeout(400)
        sw_src = page.eval_on_selector('#productList .swatch img', "function (el) { return el.getAttribute('src'); }")
        check('تامنیلِ فهرستِ محصولات از ریشهٔ سایت می‌آید (../assets/…)',
              sw_src.startswith('../assets/products/'), sw_src)
        page.click('#productList [data-edit="0"]')
        page.wait_for_timeout(400)
        gal_src = page.eval_on_selector('#galStrip .gal-item img', "function (el) { return el.getAttribute('src'); }")
        check('تامنیلِ گالریِ ویرایشگر هم از ریشهٔ سایت می‌آید',
              gal_src.startswith('../assets/products/'), gal_src)

        # ---------- ۴) انقضایِ «منتشرنشده»هایِ کهنه ----------
        old_ts = int((time.time() - 25 * 3600) * 1000)
        now_ts = int(time.time() * 1000)
        ctx.add_init_script(
            "localStorage.setItem('nina_v1_admin_token', 'test-token');"
            "localStorage.setItem('nina_v1_gh_token', 'test-gh');"
            "localStorage.setItem('nina_v1_gh_user', 'u');"
            "localStorage.setItem('nina_v1_gh_repo', 'r');"
            "localStorage.setItem('nina_v1_admin_dirty', JSON.stringify({'data/site.json': " + str(old_ts) +
            ", 'data/products.json': " + str(now_ts) + "}));")
        page2 = ctx.new_page()
        admin_routes(page2)
        page2.goto('http://127.0.0.1:8899/admin/index.html')
        page2.wait_for_timeout(1200)
        dirty = page2.evaluate("JSON.parse(localStorage.getItem('nina_v1_admin_dirty') || '{}')")
        check('«منتشرنشده»یِ کهنهٔ بیش از یک شبانه‌روز منقضی شد',
              'data/site.json' not in dirty and 'data/products.json' in dirty, str(dirty))
        tag3 = page2.eval_on_selector('#s-tagline', "function (el) { return el.value; }")
        check('بعد از انقضا، شعارِ زندهٔ D1 به پنل آمد', tag3 == 'زندهٔ D1', tag3)
        dirty_txt = page2.eval_on_selector('#dirtyList', "function (el) { return el.textContent; }")
        check('فقط «منتشرنشده»یِ تازه در نوارِ وضعیت ماند', 'data/products.json' in dirty_txt, dirty_txt[:60])
        ctx.close()

        # ================= ب) آیکنِ سبد: خالی و پر =================
        ctx2 = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        page3 = ctx2.new_page()

        def route_simple(route):
            url = route.request.url
            if url.endswith('data/products.json') or url.endswith('data/site.json'):
                route.fulfill(status=200, content_type='application/json', body='{}')
            elif 'assets/products/' in url:
                route.fulfill(status=200, content_type='image/png', body=b'x')
            else:
                route.continue_()
        page3.route('**/*', route_simple)

        # ---------- ۵) سبدِ خالی ----------
        page3.goto('http://127.0.0.1:8899/index.html')
        page3.wait_for_timeout(1000)
        ic = page3.eval_on_selector('.bottom-nav a.cart-tab i[data-ic]',
                                    "function (el) { return el.getAttribute('data-ic'); }")
        pill = page3.query_selector('.bottom-nav a.cart-tab .tab-count')
        check('سبدِ خالی: آیکنِ سبدِ خطی و بدونِ شمارنده', ic == 'bag' and pill is None, ic)

        # ---------- ۶) سبدِ پر + آزمایشِ رقابتِ paintIcons ----------
        ctx2.add_init_script(
            "localStorage.setItem('nina_v1_cart', JSON.stringify([{id:'t1',qty:2,size:'',color:''}]));")
        page4 = ctx2.new_page()
        page4.route('**/*', route_simple)
        page4.goto('http://127.0.0.1:8899/index.html')
        page4.wait_for_timeout(1000)
        page4.wait_for_timeout(600)   # فرصتِ کافی برای paintIconsِ بعدی
        ic2 = page4.eval_on_selector('.bottom-nav a.cart-tab i[data-ic]',
                                     "function (el) { return el.getAttribute('data-ic'); }")
        cnt2 = page4.eval_on_selector('.bottom-nav a.cart-tab .tab-count',
                                      "function (el) { return el.textContent; }")
        has = page4.eval_on_selector('.bottom-nav a.cart-tab',
                                     "function (el) { return el.classList.contains('has-items'); }")
        check('سبدِ پر: آیکنِ سبدِ پر و شمارندهٔ ۲ آمد', ic2 == 'bag-full' and cnt2 == '۲', ic2 + ' / ' + str(cnt2))
        check('تبِ سبد نشانِ «پر» گرفت', bool(has))
        # رقابت: paintIcons نباید آیکنِ پر را با نسخهٔ خطی بازنویسی کند
        ic2b = page4.eval_on_selector('.bottom-nav a.cart-tab i[data-ic]',
                                      "function (el) { return el.getAttribute('data-ic'); }")
        check('paintIcons آیکنِ پر را بازنویسی نکرد (بدونِ رقابت)', ic2b == 'bag-full', ic2b)
        svg_ic = page4.evaluate("!!document.querySelector('.cart-btn')")
        check('هوم: دکمهٔ سبدِ سربرگ تزریق نشد (فقط تبِ پایین)', svg_ic == False, svg_ic)

        # ---------- ۷) برگشت به خالی ----------
        page4.evaluate("Nina.Cart.clear()")
        page4.wait_for_timeout(300)
        ic3 = page4.eval_on_selector('.bottom-nav a.cart-tab i[data-ic]',
                                     "function (el) { return el.getAttribute('data-ic'); }")
        pill3 = page4.query_selector('.bottom-nav a.cart-tab .tab-count')
        check('خالی‌شدنِ سبد: برگشت به آیکنِ خطی و حذفِ شمارنده', ic3 == 'bag' and pill3 is None, ic3)

        # ---------- ۸) افزودن از صفحهٔ محصول ----------
        page4.goto('http://127.0.0.1:8899/product.html?id=p-t40')
        page4.wait_for_timeout(800)
        add = page4.query_selector('#addCart')
        if add:
            add.click()
            page4.wait_for_timeout(400)
            ic4 = page4.eval_on_selector('.bottom-nav a.cart-tab i[data-ic]',
                                         "function (el) { return el.getAttribute('data-ic'); }")
            cnt4 = page4.eval_on_selector('.bottom-nav a.cart-tab .tab-count',
                                          "function (el) { return el.textContent; }")
            check('افزودن به سبد: آیکنِ پر + شمارندهٔ ۱', ic4 == 'bag-full' and cnt4 == '۱', ic4 + ' / ' + str(cnt4))
            svg4 = page4.eval_on_selector('.cart-btn svg.ic',
                                          "function (el) { return el.getAttribute('data-ic'); }")
            check('صفحهٔ محصول: دکمهٔ سبدِ سربرگ هم آیکنِ پر گرفت', svg4 == 'bag-full', svg4)

        # ================= پ) عبورِ پنل از کشِ سرویس‌ورکر =================
        ctx3 = browser.new_context(viewport={'width': 360, 'height': 800})
        ver = {'v': 'A'}
        def route_sw(route):
            url = route.request.url
            if url.endswith('data/site.json'):
                route.fulfill(status=200, content_type='application/json',
                              body=json.dumps({'tagline': 'نسخهٔ ' + ver['v']}, ensure_ascii=False))
            else:
                route.continue_()
        ctx3.route('**/*', route_sw)
        page5 = ctx3.new_page()
        page5.goto('http://127.0.0.1:8899/index.html')
        page5.wait_for_timeout(2500)
        active = page5.evaluate("navigator.serviceWorker.getRegistration().then(function (r) { return !!r && !!r.active; })")
        check('سرویس‌ورکر فعال شد', bool(active))
        r1 = page5.evaluate("fetch('data/site.json').then(function (r) { return r.text(); })")
        check('صفحهٔ سایت: از کشِ سرویس‌ورکر، نسخهٔ A', 'نسخهٔ A' in r1, r1[:40])
        ver['v'] = 'B'
        r2 = page5.evaluate("fetch('data/site.json').then(function (r) { return r.text(); })")
        check('صفحهٔ سایت بعد از تغییرِ شبکه: هنوز کش (A) — رفتارِ cache-first',
              'نسخهٔ A' in r2, r2[:40])
        page6 = ctx3.new_page()
        page6.goto('http://127.0.0.1:8899/admin/index.html')
        page6.wait_for_timeout(600)
        r3 = page6.evaluate("fetch('../data/site.json').then(function (r) { return r.text(); })")
        check('صفحهٔ پنل: از کش گذشت و نسخهٔ تازهٔ B آمد (عبورِ پنل از کش)',
              'نسخهٔ B' in r3, r3[:40])
        ctx3.close()

        browser.close()
finally:
    srv.terminate()

print()
print('نتیجه: ' + str(pass_n) + ' موفق، ' + str(fail_n) + ' ناموفق')
sys.exit(1 if fail_n else 0)
