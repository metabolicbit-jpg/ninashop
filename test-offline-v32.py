# تستِ v32: بازدیدکنندهٔ بازگشتی حتی با اینترنتِ کاملاً قطع، سایت را از حافظهٔ
# سرویس‌ورکر می‌بیند (همان وعدهٔ «راهِ حلِ رایگان برایِ همراه اول»).
# سناریو: بار اول سایت با شبکه باز و کش می‌شود → اینترنت قطع می‌شود →
# صفحهٔ اصلی و صفحهٔ دسته‌بندی دوباره باز می‌شوند و محتوا رندر می‌شود.
import threading, sys
from http.server import HTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = str(Path(__file__).resolve().parent)

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)
    def log_message(self, *a):
        pass

srv = HTTPServer(('127.0.0.1', 8974), H)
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

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={'width': 360, 'height': 800})
    page = ctx.new_page()

    # بار اول: با شبکه، تا سرویس‌ورکر نصب شود و CORE در کش بنشیند
    page.goto('http://127.0.0.1:8974/index.html')
    page.evaluate("navigator.serviceWorker.ready")
    # صبر تا کشِ نسخهٔ تازه پر شود (نصب همهٔ CORE را کش می‌کند)
    cached = page.evaluate("""(async function () {
      for (var t = 0; t < 40; t++) {
        var ks = await caches.keys();
        for (var i = 0; i < ks.length; i++) {
          var c = await caches.open(ks[i]);
          var hit = await c.match('index.html');
          if (hit) return ks[i];
        }
        await new Promise(function (r) { setTimeout(r, 250); });
      }
      return null;
    })()""")
    check('سرویس‌ورکر نصب شد و index.html در کش است', bool(cached), str(cached))

    # اینترنت کاملاً قطع می‌شود (شبیهِ بدترین حالتِ همراه اول)
    ctx.set_offline(True)

    # بازدیدِ دوم: صفحهٔ اصلی باید از کش رندر شود، نه صفحهٔ «تلاش دوباره»
    page.reload()
    page.wait_for_timeout(1500)
    body = page.evaluate("document.body ? document.body.innerText : ''")
    check('صفحهٔ اصلی با اینترنتِ قطع باز شد', 'اتصال برقرار نشد' not in body and len(body) > 40, body[:80])
    brand = page.evaluate("(document.querySelector('[data-site=name]') || {}).textContent || ''")
    check('برندِ سایت در صفحهٔ آفلاین رندر شد', bool(brand and brand.strip()), brand)

    # صفحهٔ دیگر (دسته‌بندی) هم از کش
    page.goto('http://127.0.0.1:8974/category.html')
    page.wait_for_timeout(1500)
    body2 = page.evaluate("document.body ? document.body.innerText : ''")
    check('صفحهٔ دسته‌بندی با اینترنتِ قطع باز شد', 'اتصال برقرار نشد' not in body2 and len(body2) > 40, body2[:80])

    ctx.set_offline(False)
    browser.close()

print(('همه‌چیز سبز است' if not fail_n else str(fail_n) + ' شکست'))
srv.shutdown()
sys.exit(1 if fail_n else 0)
