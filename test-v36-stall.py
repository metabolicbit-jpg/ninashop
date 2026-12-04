# تستِ v37: فچِ معلقِ همیشگی نباید نصبِ سرویس‌ورکر را بلاک کند.
# سناریو: سرور یک فایل از CORE را برایِ همیشه بی‌جواب نگه می‌دارد (شبیهِ
# اینترنتِ همراهِ اول). سرویس‌ورکرِ جدید باید با مهلتِ ۲۰ ثانیه‌ایِ فچ‌ها
# باز هم نصب و فعال شود (تلاشِ دوبارهٔ نصب حذف شده؛ جامانده را fillGaps
# ترمیم می‌کند). در v35 نصب هرگز تمام نمی‌شد و کشِ آلودهٔ قدیمی
# سرِ جایش می‌ماند (ERR_FAILED فوری در علاقه‌مندی/حساب/محصول).
import subprocess, time, sys, re
from http.server import HTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = str(Path(__file__).resolve().parent)
STALL = '/js/blog.js'   # این فایل هرگز جواب نمی‌گیرد

# نامِ کش از خودِ sw.js خوانده می‌شود تا با هر bump نسخه (nina_v45، nina_v46، …)
# آزمون بدونِ تغییر سبز بماند
_m = re.search(r"var CACHE = '([^']+)'", (Path(ROOT) / 'sw.js').read_text(encoding='utf-8'))
CACHE_NAME = _m.group(1) if _m else 'nina_v45'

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
        # قراردادِ v37: فچِ معلق در ثانیهٔ ۲۰ قطع می‌شود و نصب تمام می‌شود
        # (فعال‌سازی شروع می‌شود). فعال‌شدنِ کامل چند ثانیهٔ دیگر طول می‌کشد
        # چون fillGaps در activate دوباره سراغِ فایلِ معلق می‌رود (ترمیمِ بی‌صدا).
        # پس: شروعِ فعال‌سازی زیرِ ۳۰ ثانیه + فعال‌شدنِ کامل زیرِ ۶۰ ثانیه.
        res = page.evaluate("""(async function (cacheName) {
          var firstActive = -1, activated = false;
          for (var t = 0; t < 360; t++) {
            var r = await navigator.serviceWorker.getRegistration();
            if (r && r.active && r.active.scriptURL.indexOf('sw.js') !== -1) {
              if (firstActive < 0) firstActive = t * 0.25;
              if (r.active.state === 'activated') {
                var ks = await caches.keys();
                if (ks.some(function (k) { return k.indexOf(cacheName) === 0; })) {
                  activated = true; break;
                }
              }
            }
            await new Promise(function (res2) { setTimeout(res2, 250); });
          }
          var r = await navigator.serviceWorker.getRegistration();
          return { firstActive: firstActive, activated: activated,
                   finalState: (r && r.active) ? r.active.state : null };
        })""", CACHE_NAME)
        dt = time.time() - t0
        check('با یک فچِ معلقِ همیشگی، فعال‌سازیِ سرویس‌ورکرِ جدید شروع شد (' + CACHE_NAME + ')',
              res['firstActive'] > 0 and res['firstActive'] < 30, 'شروع: ' + str(res['firstActive']) + 's')
        check('سرویس‌ورکرِ جدید کامل فعال شد (' + CACHE_NAME + ')', res['activated'],
              'زمان: ' + str(round(dt)) + 's، وضعیتِ نهایی: ' + str(res['finalState']))

        # کنترل‌کننده باید همان سرویس‌ورکرِ جدید باشد
        has_ctrl = page.evaluate("!!(navigator.serviceWorker.controller)")
        check('صفحه زیرِ کنترلِ سرویس‌ورکرِ جدید است', has_ctrl)

        browser.close()
finally:
    srv.shutdown()

print()
print('نتیجه: ' + str(pass_n) + ' موفق، ' + str(fail_n) + ' ناموفق')
sys.exit(1 if fail_n else 0)
