# تستِ مرورگریِ پنلِ کاربری: تب‌ها، ورود/ثبت‌نام، سفارش‌هایِ سرور، خروج
# اجرا: python3 test-account-ui.py  (عرضِ ۳۶۰ مثلِ گوشی)
import json, threading, sys
from http.server import HTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = str(Path(__file__).resolve().parent)

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)
    def log_message(self, *a):
        pass

srv = HTTPServer(('127.0.0.1', 8972), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()

pass_n = fail_n = 0
def check(name, cond, extra=''):
    global pass_n, fail_n
    if cond:
        pass_n += 1
        print('  ✓ ' + name)
    else:
        fail_n += 1
        print('  ✗ ' + name + (' — ' + str(extra) if extra else ''))

fake_server_orders = {
    'ok': True,
    'orders': [{
        'code': 'N-SRV001', 'status': 'shipped',
        'items': [{'id': 'x', 'qty': 1}], 'pricing': {'payAmount': 186055},
        'buyer': {'name': 'سارا'}, 'note': '', 'tracking': '98765',
        'paidAt': 1, 'created': 1700000000000, 'expiresAt': 1, 'updated': 1
    }]
}

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 360, 'height': 800})
    errors = []
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errors.append('console: ' + m.text)
            if m.type == 'error' and 'Failed to load resource' not in m.text else None)

    page.goto('http://127.0.0.1:8972/account.html')
    page.wait_for_timeout(700)

    # --- بدونِ ورود ---
    check('بدونِ خطایِ جاوااسکریپت', not errors, ' | '.join(errors[:3]))
    check('۴ تب', page.locator('.acctab').count() == 4, page.locator('.acctab').count())
    check('تبِ پیش‌فرض: سفارش‌ها', page.locator('.acctab.active').text_content().strip().find('سفارش') > -1)
    check('کارتِ دعوتِ به ورود در تبِ سفارش‌ها', page.locator('#accTabBody [data-goto-tab="profile"]').count() == 1)

    page.click('[data-goto-tab="profile"]')
    page.wait_for_timeout(200)
    check('تبِ حساب: فرمِ ورود باز شد', page.locator('#accLogin').count() == 1)
    check('فیلدِ ایمیل و رمز هست', page.locator('#l-email').count() == 1 and page.locator('#l-pass').count() == 1)
    check('فیلدِ نام در حالتِ ورود نیست', page.locator('#l-name').count() == 0)

    page.click('[data-lmode="register"]')
    page.wait_for_timeout(200)
    check('سوییچ به «ساختِ حساب»: فیلدِ نام آمد', page.locator('#l-name').count() == 1)
    check('دکمهٔ ساختِ حساب', 'ساختِ حساب' in page.locator('#l-submit').text_content())

    # اعتبارسنجیِ سمتِ مرورگر: ایمیلِ بد پیام می‌دهد و به سرور نمی‌رود
    page.click('#l-submit')
    page.wait_for_timeout(200)
    check('ایمیلِ خالی → پیامِ خطا', page.locator('#l-msg').is_visible() and 'ایمیل' in page.locator('#l-msg').text_content())

    # تب‌هایِ سبد و علاقه‌مندی‌ها
    page.click('.acctab[data-acctab="cart"]')
    page.wait_for_timeout(200)
    check('تبِ سبد: پیامِ خالی', 'خالی' in page.locator('#accTabBody').text_content())
    page.click('.acctab[data-acctab="wish"]')
    page.wait_for_timeout(200)
    check('تبِ علاقه‌مندی‌ها رندر شد', page.locator('#accTabBody .panel-card').count() >= 1)

    # بدونِ اسکرولِ افقی
    scroll_w = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
    check('بدونِ اسکرولِ افقی', scroll_w <= 0, 'اضافه: ' + str(scroll_w) + 'px')

    # --- با ورود (نشستِ ساختگی + سرورِ ساختگی) در صفحهٔ تازه ---
    # (پنل نشست را هنگامِ بوت از localStorage می‌خواند، پس قبل از load ست می‌شود)
    page2 = browser.new_page(viewport={'width': 360, 'height': 800})
    page2.on('pageerror', lambda e: errors.append('pageerror2: ' + str(e)))
    page2.add_init_script("""
      localStorage.setItem('nina_v1_session', JSON.stringify({token: 'a'.repeat(48), email: 'sara@example.com', name: 'سارا'}));
    """)
    page2.goto('http://127.0.0.1:8972/account.html')
    page2.wait_for_timeout(700)
    page2.evaluate("""(fake) => {
      window.NinaAPI = Object.assign(window.NinaAPI || {}, {
        myOrders: () => Promise.resolve(fake),
        status: () => Promise.resolve({status: 'created'}),
        logout: () => Promise.resolve({ok: true})
      });
      document.dispatchEvent(new Event('visibilitychange'));
    }""", fake_server_orders)
    page2.wait_for_timeout(700)

    page2.click('.acctab[data-acctab="orders"]')
    page2.wait_for_timeout(300)
    body_txt = page2.locator('#accTabBody').text_content()
    check('سفارشِ سرور در تبِ سفارش‌ها دیده شد', 'N-SRV001' in body_txt, body_txt[:120])
    check('کدِ رهگیریِ سفارشِ سرور هست', '98765' in body_txt)

    page2.click('.acctab[data-acctab="profile"]')
    page2.wait_for_timeout(200)
    check('پروفایل: ایمیل نشان داده شد', page2.locator('#accTabBody b[dir="ltr"]').text_content() == 'sara@example.com')
    check('دکمهٔ خروج هست', page2.locator('#logoutBtn').count() == 1)

    page2.click('#logoutBtn')
    page2.wait_for_timeout(300)
    check('بعد از خروج: فرمِ ورود برگشت', page2.locator('#accLogin').count() == 1)
    check('بعد از خروج: نشست از localStorage پاک شد', page2.evaluate("localStorage.getItem('nina_v1_session')") is None)

    scroll_w2 = page2.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
    check('بدونِ اسکرولِ افقی (واردشده)', scroll_w2 <= 0, 'اضافه: ' + str(scroll_w2) + 'px')

    check('بدونِ خطایِ جاوااسکریپت (کلِ تست)', not errors, ' | '.join(errors[:3]))
    browser.close()

print(f"\n{pass_n} پاسخ، {fail_n} شکست" if fail_n else f"\nهمه‌ی {pass_n} تست سبز است")
sys.exit(1 if fail_n else 0)
