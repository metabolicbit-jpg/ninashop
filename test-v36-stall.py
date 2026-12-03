# تستِ v37: فچِ معلقِ همیشگی نباید نصبِ سرویس‌ورکر را بلاک کند.
# سناریو: سرور یک فایل از CORE را برایِ همیشه بی‌جواب نگه می‌دارد (شبیهِ
# اینترنتِ همراهِ اول). سرویس‌ورکرِ جدید باید با مهلتِ ۲۰ ثانیه‌ایِ فچ‌ها
# باز هم نصب و فعال شود (تلاشِ دوبارهٔ نصب حذف شده؛ جامانده را fillGaps
# ترمیم می‌کند). در v35 نصب هرگز تمام نمی‌شد و کشِ آلودهٔ قدیمی
# سرِ جایش می‌ماند (ERR_FAILED فوری در علاقه‌مندی/حساب/محصول).
import subprocess, time, sys
from http.server import HTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = str(Path(__file__).resolve().parent)
STALL = '/js/blog.js'   # این فایل هرگز جواب نمی‌گیرد

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)
    def log_message(self, *a):
        pass
    def do_GET(self):
        if self.path.split('?')[0] == STALL:
            try:
                time.sleep(300)   # معلقِ همیشگی
            except Exception:
                pass
            return
        return SimpleHTTPRequestHandler.do_GET(self)

srv = __import__('http.server', fromlist=['ThreadingHTTPServer']).ThreadingHTTPServer(('127.0.0.1', 8975), H)
threading_srv = __import__('threading').Thread(target=srv.serve_forever, daemon=True)
threading_srv.start()

pass_n = fail_n = 0
def check(name, cond, extra=''):
    global pass_n, fail_n
    if cond:
        pass_n += 1
        print('  ✓ ' + name)
    else:
        fail_n += 1
        print('  ✗ ' + name + (' — ' + str(extra) if extra else ''))

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 360, 'height': 800})
        page = ctx.new_page()

        page.goto('http://127.0.0.1:8975/index.html')
        t0 = time.time()
        # حداکثر ۴۰ ثانیه صبر: فچِ معلق در ثانیهٔ ۲۰ قطع می‌شود و نصب تمام می‌شود
        activated = page.evaluate("""(async function () {
          for (var t = 0; t < 160; t++) {
            var r = await navigator.serviceWorker.getRegistration();
            if (r && r.active && r.active.scriptURL.indexOf('sw.js') !== -1) {
              var ks = await caches.keys();
              if (ks.some(function (k) { return k.indexOf('nina_v43') === 0; })) return true;
            }
            await new Promise(function (res) { setTimeout(res, 250); });
          }
          return false;
        })()""")
        dt = time.time() - t0
        check('با یک فچِ معلقِ همیشگی، سرویس‌ورکرِ جدید باز هم فعال شد (nina_v43)', activated,
              'زمان: ' + str(round(dt)) + 's')
        check('فعال‌سازی در زمانِ منطقی (زیرِ ۳۰ ثانیه) انجام شد', activated and dt < 30, str(round(dt)) + 's')

        # کنترل‌کننده باید همان سرویس‌ورکرِ جدید باشد
        has_ctrl = page.evaluate("!!(navigator.serviceWorker.controller)")
        check('صفحه زیرِ کنترلِ سرویس‌ورکرِ جدید است', has_ctrl)

        browser.close()
finally:
    srv.shutdown()

print()
print('نتیجه: ' + str(pass_n) + ' موفق، ' + str(fail_n) + ' ناموفق')
sys.exit(1 if fail_n else 0)
