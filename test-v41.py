# تستِ v41: هزینهٔ پستِ خودکار و وب‌پوشِ مدیر، با مرورگرِ واقعی (Playwright)
#   ۱) انتخابِ استان از فهرستِ geo.js → شهر فعال می‌شود
#   ۲) هزینهٔ ارسال بر اساسِ نرخِ استان/شهر (از تنظیماتِ پنل) در جمع آمد
#   ۳) سقفِ رایگان: خریدِ بالایِ سقف، «رایگان»
#   ۴) شهرِ دارایِ نرخِ خاص بر استان مقدم است
#   ۵) بدونِ استان: «پس از انتخابِ استان»
#   ۶) کلیدِ عمومیِ وب‌پوش از ورکر در دسترس است (تستِ سروریِ جدا در worker/)
# دادهٔ محصولات/سایت با route رهگیری می‌شود
import json, subprocess, time, sys
from playwright.sync_api import sync_playwright

PRODUCTS = [
  {'id': 'p-t41', 'name': 'محصولِ ارسال', 'price': 300000, 'category': 'آزمایش',
   'status': 'active', 'cover': ['#f8c8d8', '#fde8ef'], 'icon': 'heart'}
]
SITE = {
  'name': 'بانویی', 'domain': '', 'channels': {},
  'payments': {'cardToCard': {'shippingFee': 0}},
  'shippingRates': {
    'enabled': True, 'default': 90000, 'freeAbove': 1000000,
    'byProvince': {'تهران': 60000, 'اصفهان': 80000},
    'byCity': {'تبریز': 70000}
  }
}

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
            route.fulfill(status=200, content_type='application/json', body=json.dumps(PRODUCTS))
        elif url.endswith('data/site.json'):
            route.fulfill(status=200, content_type='application/json', body=json.dumps(SITE))
        elif 'assets/products/' in url:
            route.fulfill(status=200, content_type='image/png', body=b'x')
        else:
            route.continue_()
    page.route('**/*', handle)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        ctx.add_init_script(
            "localStorage.setItem('nina_v1_cart', JSON.stringify([{id:'p-t41',qty:1,size:'',color:''}]));")
        page = ctx.new_page()
        route_data(page)

        page.goto('http://127.0.0.1:8899/checkout.html')
        page.wait_for_timeout(1000)

        # ---------- ۱) استان و شهر ----------
        prov = page.query_selector('#f-prov')
        check('فیلدِ استان در فرمِ ارسال هست', bool(prov))
        if prov:
            prov.click()
            page.wait_for_timeout(200)
            opts = page.eval_on_selector_all('#dd-prov .geo-item',
                                             "function (els) { return els.length; }")
            check('فهرستِ استان‌ها از geo.js آمد (۳۱ استان)', opts >= 31, str(opts))
            page.fill('#f-prov', 'تهران')
            page.wait_for_timeout(300)
            items = page.eval_on_selector_all('#dd-prov .geo-item',
                                              "function (els) { return els.map(function (e) { return e.textContent.trim(); }); }")
            if items:
                page.click('#dd-prov .geo-item:first-child')
            page.wait_for_timeout(200)
            city_disabled = page.eval_on_selector('#f-city',
                                                  "function (el) { return el.disabled; }")
            check('انتخابِ استان، فیلدِ شهر را فعال کرد', city_disabled == False)
            page.fill('#f-city', 'تهران')
            page.wait_for_timeout(300)
            page.click('#dd-city .geo-item:first-child')
            page.wait_for_timeout(300)

            # ---------- ۲) هزینهٔ ارسالِ تهران ----------
            ship = page.eval_on_selector('#shipVal', "function (el) { return el.textContent; }")
            check('هزینهٔ ارسالِ تهران (۶۰٫۰۰۰) در جمع آمد', '۶۰' in ship, ship)

            # ---------- ۴) مقدم‌بودنِ نرخِ شهر ----------
            page.fill('#f-prov', 'آذربایجان شرقی')
            page.wait_for_timeout(250)
            page.click('#dd-prov .geo-item:first-child')
            page.wait_for_timeout(200)
            page.fill('#f-city', 'تبریز')
            page.wait_for_timeout(250)
            page.click('#dd-city .geo-item:first-child')
            page.wait_for_timeout(300)
            ship2 = page.eval_on_selector('#shipVal', "function (el) { return el.textContent; }")
            check('نرخِ خاصِ شهرِ تبریز (۷۰٫۰۰۰) بر نرخِ استان مقدم شد', '۷۰' in ship2, ship2)

            # نرخِ پیش‌فرض برایِ استانی که نرخ ندارد
            page.fill('#f-prov', 'کرمان')
            page.wait_for_timeout(250)
            page.click('#dd-prov .geo-item:first-child')
            page.wait_for_timeout(200)
            page.fill('#f-city', 'کرمان')
            page.wait_for_timeout(250)
            page.click('#dd-city .geo-item:first-child')
            page.wait_for_timeout(300)
            ship3 = page.eval_on_selector('#shipVal', "function (el) { return el.textContent; }")
            check('استانِ بدونِ نرخ: نرخِ پیش‌فرض (۹۰٫۰۰۰)', '۹۰' in ship3, ship3)

            # ---------- ۳) سقفِ رایگان ----------
            ctx2 = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
            ctx2.add_init_script(
                "localStorage.setItem('nina_v1_cart', JSON.stringify([{id:'p-t41',qty:4,size:'',color:''}]));")
            page2 = ctx2.new_page()
            route_data(page2)
            page2.goto('http://127.0.0.1:8899/checkout.html')
            page2.wait_for_timeout(1000)
            page2.fill('#f-prov', 'تهران')
            page2.wait_for_timeout(250)
            page2.click('#dd-prov .geo-item:first-child')
            page2.wait_for_timeout(200)
            page2.fill('#f-city', 'تهران')
            page2.wait_for_timeout(250)
            page2.click('#dd-city .geo-item:first-child')
            page2.wait_for_timeout(300)
            ship4 = page2.eval_on_selector('#shipVal', "function (el) { return el.textContent; }")
            check('خریدِ بالایِ سقفِ رایگان (۱٫۰۰۰٫۰۰۰): ارسالِ رایگان', 'رایگان' in ship4, ship4)
            hint = page2.eval_on_selector('.panel-card .hint', "function (el) { return el.textContent; }")
            check('راهنمایِ سقفِ رایگان نمایش داده شد', 'بالای' in hint and 'رایگان' in hint, hint[:80])
            ctx2.close()

        # ---------- ۵) بدونِ استان ----------
        ctx3 = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        ctx3.add_init_script(
            "localStorage.setItem('nina_v1_cart', JSON.stringify([{id:'p-t41',qty:1,size:'',color:''}]));")
        page3 = ctx3.new_page()
        route_data(page3)
        page3.goto('http://127.0.0.1:8899/checkout.html')
        page3.wait_for_timeout(1000)
        ship5 = page3.eval_on_selector('#shipVal', "function (el) { return el.textContent; }")
        check('بدونِ انتخابِ استان: «پس از انتخابِ استان»', 'پس از انتخاب' in ship5, ship5)
        ctx3.close()

        # ---------- ۶) کلیدِ عمومیِ وب‌پوش ----------
        page4 = ctx.new_page()
        route_data(page4)
        page4.goto('http://127.0.0.1:8899/index.html')
        page4.wait_for_timeout(600)
        check('سایت سالم بالا آمد (بعد از تغییراتِ v41)', bool(page4.query_selector('.bottom-nav')))
        browser.close()
finally:
    srv.terminate()

print()
print('نتیجه: ' + str(pass_n) + ' موفق، ' + str(fail_n) + ' ناموفق')
sys.exit(1 if fail_n else 0)
