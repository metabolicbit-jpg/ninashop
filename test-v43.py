# تستِ v43: فاکتورِ خرید — جمعِ کل بعد از همهٔ ردیف‌ها + برجستگیِ ردیفِ ارسال
#   ۱) پیش از انتخابِ استان: جمعِ کل = جمعِ کالاها (ارسال هنوز «پس از انتخابِ استان»)
#   ۲) با انتخابِ استان/شهر: ردیفِ ارسال برجسته (ship-set) و جمعِ کل = کالاها + ارسال
#   ۳) نرخِ خاصِ شهر بر استان مقدم است و جمعِ کل هم عوض می‌شود
#   ۴) سقفِ رایگان: ارسال «رایگان» و جمعِ کل = جمعِ کالاها
#   ۵) سایت سالم بالا می‌آید
import json, subprocess, time, sys
from playwright.sync_api import sync_playwright

PRODUCTS = [
  {'id': 'p-t43', 'name': 'محصولِ فاکتور', 'price': 300000, 'category': 'آزمایش',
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

def pick(page, inp, dd, text):
    page.fill(inp, text)
    page.wait_for_timeout(300)
    page.click('#' + dd + ' .geo-item:first-child')
    page.wait_for_timeout(300)

def ship_row_set(page):
    return page.eval_on_selector('#shipRow',
        "function (el) { return el.classList.contains('ship-set'); }")

def texts(page):
    ship = page.eval_on_selector('#shipVal', "function (el) { return el.textContent; }")
    grand = page.eval_on_selector('#grandVal', "function (el) { return el.textContent; }")
    return ship, grand

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        ctx.add_init_script(
            "localStorage.setItem('nina_v1_cart', JSON.stringify([{id:'p-t43',qty:1,size:'',color:''}]));")
        page = ctx.new_page()
        route_data(page)
        page.goto('http://127.0.0.1:8899/checkout.html')
        page.wait_for_timeout(1000)

        # ---------- ۱) پیش از انتخابِ استان ----------
        ship, grand = texts(page)
        check('پیش از انتخابِ استان: جمعِ کل = جمعِ کالاها (۳۰۰٫۰۰۰)',
              '۳۰۰' in grand and 'پس از انتخاب' in ship, ship + ' / ' + grand)
        check('ردیفِ ارسال هنوز برجسته نیست', ship_row_set(page) == False)

        # ---------- ۲) تهران: ارسالِ ۶۰ و جمعِ کلِ ۳۶۰ ----------
        pick(page, '#f-prov', 'dd-prov', 'تهران')
        pick(page, '#f-city', 'dd-city', 'تهران')
        ship, grand = texts(page)
        check('تهران: هزینهٔ ارسالِ ۶۰٫۰۰۰ در فاکتور آمد', '۶۰' in ship, ship)
        check('جمعِ کل بعد از همهٔ ردیف‌ها: ۳۶۰٫۰۰۰ (کالا + ارسال)', '۳۶۰' in grand, grand)
        check('ردیفِ ارسال با انتخابِ استان برجسته شد', ship_row_set(page) == True)

        # ---------- ۳) تبریز: نرخِ شهر بر استان مقدم و جمعِ کل به‌روز ----------
        pick(page, '#f-prov', 'dd-prov', 'آذربایجان شرقی')
        pick(page, '#f-city', 'dd-city', 'تبریز')
        ship, grand = texts(page)
        check('تبریز: نرخِ خاصِ شهر (۷۰٫۰۰۰) اعمال شد', '۷۰' in ship, ship)
        check('جمعِ کل با نرخِ تبریز: ۳۷۰٫۰۰۰', '۳۷۰' in grand, grand)

        # ---------- ۴) سقفِ رایگان ----------
        ctx2 = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        ctx2.add_init_script(
            "localStorage.setItem('nina_v1_cart', JSON.stringify([{id:'p-t43',qty:4,size:'',color:''}]));")
        page2 = ctx2.new_page()
        route_data(page2)
        page2.goto('http://127.0.0.1:8899/checkout.html')
        page2.wait_for_timeout(1000)
        pick(page2, '#f-prov', 'dd-prov', 'تهران')
        pick(page2, '#f-city', 'dd-city', 'تهران')
        ship, grand = texts(page2)
        check('خریدِ بالایِ سقف: ارسالِ رایگان', 'رایگان' in ship, ship)
        check('جمعِ کل با ارسالِ رایگان = جمعِ کالاها (۱٬۲۰۰٬۰۰۰)', '۱٬۲۰۰' in grand, grand)
        ctx2.close()

        # ---------- ۵) سایت سالم ----------
        page3 = ctx.new_page()
        route_data(page3)
        page3.goto('http://127.0.0.1:8899/index.html')
        page3.wait_for_timeout(600)
        check('سایت سالم بالا آمد (بعد از تغییراتِ v43)', bool(page3.query_selector('.bottom-nav')))
        browser.close()
finally:
    srv.terminate()

print()
print('نتیجه: ' + str(pass_n) + ' موفق، ' + str(fail_n) + ' ناموفق')
sys.exit(1 if fail_n else 0)
