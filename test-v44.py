# تستِ v44: نرخِ زندهٔ پست (پستکس) در فاکتورِ خرید
#   ۱) پستکسِ خاموش: نرخِ پنل می‌ماند و هیچ درخواستی به سرورِ نرخ نمی‌رود
#   ۲) پستکسِ روشن: بعد از انتخابِ استان/شهر، نرخِ زنده جایِ نرخِ پنل می‌نشیند
#      و جمعِ کل هم به‌روز می‌شود
#   ۳) سرورِ نرخ خطا بدهد: نرخِ پنل می‌ماند، هیچ خطایی به مشتری نشان داده نمی‌شود
#   ۴) سقفِ رایگان: ارسالِ «رایگان» و هیچ درخواستِ نرخِ زنده‌ای نمی‌رود
#   ۵) سایت سالم بالا می‌آید
import json, subprocess, time, sys
from playwright.sync_api import sync_playwright

PRODUCTS = [
  {'id': 'p-t44', 'name': 'محصولِ پستکس', 'price': 300000, 'category': 'آزمایش',
   'status': 'active', 'cover': ['#f8c8d8', '#fde8ef'], 'icon': 'heart'}
]

def mk_site(postex_on):
    s = {
      'name': 'بانویی', 'domain': '', 'channels': {},
      'payments': {'cardToCard': {'shippingFee': 0}},
      'shippingRates': {
        'enabled': True, 'default': 90000, 'freeAbove': 1000000,
        'byProvince': {'تهران': 60000, 'اصفهان': 80000},
        'byCity': {'تبریز': 70000}
      }
    }
    if postex_on:
        s['postex'] = {'enabled': True, 'fromCity': 'تهران',
                       'collectionType': 'postex_drop_off', 'boxId': 1,
                       'weightGrams': 500, 'lenCm': 20, 'widCm': 15, 'heiCm': 5}
    return s

LIVE = {'ok': True, 'free': False, 'panel': 60000,
        'live': {'cost': 25000, 'courier': 'IR_POST', 'service': 'EXPRESS'}}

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

def route_data(page, site, quote_mode='ok'):
    """quote_mode: 'ok' | 'off' (هیچ) | 'err' (خطایِ 500)"""
    calls = {'quote': 0}
    def handle(route):
        url = route.request.url
        if url.endswith('data/products.json'):
            route.fulfill(status=200, content_type='application/json', body=json.dumps(PRODUCTS))
        elif url.endswith('data/site.json'):
            route.fulfill(status=200, content_type='application/json', body=json.dumps(site))
        elif '/api/shipping/quote' in url:
            calls['quote'] += 1
            if quote_mode == 'err':
                route.fulfill(status=500, content_type='application/json', body='{"error":"boom"}')
            else:
                route.fulfill(status=200, content_type='application/json', body=json.dumps(LIVE))
        elif 'assets/products/' in url:
            route.fulfill(status=200, content_type='image/png', body=b'x')
        else:
            route.continue_()
    page.route('**/*', handle)
    return calls

def pick(page, inp, dd, text):
    page.fill(inp, text)
    page.wait_for_timeout(300)
    page.click('#' + dd + ' .geo-item:first-child')
    page.wait_for_timeout(300)

def texts(page):
    ship = page.eval_on_selector('#shipVal', "function (el) { return el.textContent; }")
    grand = page.eval_on_selector('#grandVal', "function (el) { return el.textContent; }")
    return ship, grand

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ---------- ۱) پستکسِ خاموش: نرخِ پنل، بدونِ درخواستِ نرخِ زنده ----------
        ctx = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        ctx.add_init_script(
            "localStorage.setItem('nina_v1_cart', JSON.stringify([{id:'p-t44',qty:1,size:'',color:''}]));")
        page = ctx.new_page()
        calls = route_data(page, mk_site(False), 'off')
        page.goto('http://127.0.0.1:8899/checkout.html')
        page.wait_for_timeout(1000)
        pick(page, '#f-prov', 'dd-prov', 'تهران')
        pick(page, '#f-city', 'dd-city', 'تهران')
        page.wait_for_timeout(1500)   # فرصتِ کامل برایِ هر فراخوانِ احتمالی
        ship, grand = texts(page)
        check('پستکسِ خاموش: نرخِ پنلِ تهران (۶۰٫۰۰۰) می‌ماند', '۶۰' in ship, ship)
        check('پستکسِ خاموش: جمعِ کل = ۳۶۰٫۰۰۰', '۳۶۰' in grand, grand)
        check('پستکسِ خاموش: هیچ درخواستِ نرخِ زنده‌ای نمی‌رود', calls['quote'] == 0, calls['quote'])
        ctx.close()

        # ---------- ۲) پستکسِ روشن: نرخِ زنده جایِ نرخِ پنل می‌نشیند ----------
        ctx2 = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        ctx2.add_init_script(
            "localStorage.setItem('nina_v1_cart', JSON.stringify([{id:'p-t44',qty:1,size:'',color:''}]));")
        page2 = ctx2.new_page()
        calls2 = route_data(page2, mk_site(True), 'ok')
        page2.goto('http://127.0.0.1:8899/checkout.html')
        page2.wait_for_timeout(1000)
        pick(page2, '#f-prov', 'dd-prov', 'تهران')
        pick(page2, '#f-city', 'dd-city', 'تهران')
        page2.wait_for_timeout(1500)   # تأخیرِ ۵۰۰ms + رفت‌وبرگشت
        ship, grand = texts(page2)
        check('پستکسِ روشن: نرخِ زنده (۲۵٫۰۰۰) جایِ نرخِ پنل نشست', '۲۵' in ship, ship)
        check('پستکسِ روشن: جمعِ کل با نرخِ زنده = ۳۲۵٫۰۰۰', '۳۲۵' in grand, grand)
        check('پستکسِ روشن: درخواستِ نرخِ زنده رفت', calls2['quote'] >= 1, calls2['quote'])

        # تغییرِ استان → نرخِ تازه پرسیده می‌شود (کلیدِ تازه)
        pick(page2, '#f-prov', 'dd-prov', 'اصفهان')
        pick(page2, '#f-city', 'dd-city', 'اصفهان')
        page2.wait_for_timeout(1500)
        ship, grand = texts(page2)
        check('تغییرِ استان: نرخِ زنده دوباره پرسیده و اعمال شد', '۲۵' in ship and '۳۲۵' in grand, ship + ' / ' + grand)
        check('برایِ استانِ دوم هم درخواست رفت', calls2['quote'] >= 2, calls2['quote'])
        ctx2.close()

        # ---------- ۳) خطایِ سرورِ نرخ: نرخِ پنل می‌ماند، خطایی دیده نمی‌شود ----------
        ctx3 = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        ctx3.add_init_script(
            "localStorage.setItem('nina_v1_cart', JSON.stringify([{id:'p-t44',qty:1,size:'',color:''}]));")
        page3 = ctx3.new_page()
        route_data(page3, mk_site(True), 'err')
        page3.goto('http://127.0.0.1:8899/checkout.html')
        page3.wait_for_timeout(1000)
        pick(page3, '#f-prov', 'dd-prov', 'تهران')
        pick(page3, '#f-city', 'dd-city', 'تهران')
        page3.wait_for_timeout(1500)
        ship, grand = texts(page3)
        check('خطایِ سرورِ نرخ: نرخِ پنل (۶۰٫۰۰۰) می‌ماند', '۶۰' in ship, ship)
        check('خطایِ سرورِ نرخ: جمعِ کل = ۳۶۰٫۰۰۰', '۳۶۰' in grand, grand)
        ctx3.close()

        # ---------- ۴) سقفِ رایگان: رایگان و بدونِ درخواستِ نرخِ زنده ----------
        ctx4 = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        ctx4.add_init_script(
            "localStorage.setItem('nina_v1_cart', JSON.stringify([{id:'p-t44',qty:4,size:'',color:''}]));")
        page4 = ctx4.new_page()
        calls4 = route_data(page4, mk_site(True), 'ok')
        page4.goto('http://127.0.0.1:8899/checkout.html')
        page4.wait_for_timeout(1000)
        pick(page4, '#f-prov', 'dd-prov', 'تهران')
        pick(page4, '#f-city', 'dd-city', 'تهران')
        page4.wait_for_timeout(1500)
        ship, grand = texts(page4)
        check('خریدِ بالای سقف: ارسالِ رایگان حتی با پستکسِ روشن', 'رایگان' in ship, ship)
        check('جمعِ کل با ارسالِ رایگان = ۱٬۲۰۰٫۰۰۰', '۱٬۲۰۰' in grand, grand)
        check('بالای سقف: هیچ درخواستِ نرخِ زنده‌ای نمی‌رود', calls4['quote'] == 0, calls4['quote'])
        ctx4.close()

        # ---------- ۵) سایت سالم ----------
        ctx5 = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        page5 = ctx5.new_page()
        route_data(page5, mk_site(True), 'ok')
        page5.goto('http://127.0.0.1:8899/index.html')
        page5.wait_for_timeout(600)
        check('سایت سالم بالا آمد (بعد از تغییراتِ v44)', bool(page5.query_selector('.bottom-nav')))
        ctx5.close()
        browser.close()
finally:
    srv.terminate()

print()
print('نتیجه: ' + str(pass_n) + ' موفق، ' + str(fail_n) + ' ناموفق')
sys.exit(1 if fail_n else 0)
