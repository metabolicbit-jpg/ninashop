# بازتولیدِ دقیقِ مسیرِ مشتری با تنظیماتِ واقعیِ سایت (data/site.json فعلی)
import json, subprocess, time, sys
from playwright.sync_api import sync_playwright

srv = subprocess.Popen(['node', '/home/thaura/swtest/server.mjs'],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)

pass_n = fail_n = 0
def check(name, cond, extra=''):
    global pass_n, fail_n
    if cond: pass_n += 1; print('  ✓ ' + name)
    else: fail_n += 1; print('  ✗ ' + name + (' — ' + str(extra) if extra else ''))

def pick(page, inp, dd, text):
    page.fill(inp, text)
    page.wait_for_timeout(300)
    page.click('#' + dd + ' .geo-item:first-child')
    page.wait_for_timeout(300)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
        ctx.add_init_script(
            "localStorage.setItem('nina_v1_cart', JSON.stringify([{id:'p1796290289731',qty:1,size:'',color:''}]));")
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        # بدونِ route: فایل‌هایِ واقعیِ ریپو سرو می‌شوند (site.json واقعیِ کاربر)
        page.goto('http://127.0.0.1:8899/checkout.html')
        page.wait_for_timeout(1500)

        # آیا اصلاً ردیفِ ارسال در فاکتور هست؟
        row = page.query_selector('#shipRow')
        check('ردیفِ «هزینهٔ ارسال» در فاکتور هست', bool(row))
        grand = page.eval_on_selector('#grandVal', "function (el) { return el.textContent; }") if page.query_selector('#grandVal') else 'NO-GRAND'
        ship0 = page.eval_on_selector('#shipVal', "function (el) { return el.textContent; }") if row else 'NO-ROW'
        check('پیش از انتخابِ استان: «پس از انتخابِ استان» + جمعِ کل = کالاها (۱۹۰٬۰۰۰)',
              'پس از انتخاب' in ship0 and '۱۹۰' in grand, ship0 + ' / ' + grand)

        # استان و شهر را انتخاب کن
        pick(page, '#f-prov', 'dd-prov', 'تهران')
        pick(page, '#f-city', 'dd-city', 'تهران')
        page.wait_for_timeout(2500)   # فرصتِ کامل: تأخیرِ ۵۰۰ms + فراخوانِ نرخِ زنده
        ship = page.eval_on_selector('#shipVal', "function (el) { return el.textContent; }")
        grand = page.eval_on_selector('#grandVal', "function (el) { return el.textContent; }")
        check('بعد از انتخابِ تهران: هزینهٔ ارسال نمایش داده شد (۱۰۰٫۰۰۰ یا نرخِ زنده)',
              '۱۰۰' in ship or ('رایگان' not in ship and 'پس از انتخاب' not in ship), ship)
        check('جمعِ کل شاملِ ارسال شد (۱۹۰٬۰۰۰ + ۱۰۰٬۰۰۰ = ۲۹۰٬۰۰۰)', '۲۹۰' in grand, grand)
        print('   وضعیتِ نهایی: ارسال=' + ship + ' | جمع=' + grand)
        if errors: print('   خطاهایِ صفحه:', errors[:3])
        browser.close()
finally:
    srv.terminate()

print()
print('نتیجه: ' + str(pass_n) + ' موفق، ' + str(fail_n) + ' ناموفق')
sys.exit(1 if fail_n else 0)
