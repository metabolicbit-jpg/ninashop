# تستِ v33: همهٔ محتوایِ صفحه با «یک» درخواستِ /api/content/all می‌آید،
# نه ۶ درخواستِ جدا؛ کلیدِ منتشرنشده مستقیم به فایلِ ریپو می‌رود.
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

srv = HTTPServer(('127.0.0.1', 8975), H)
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

site = json.loads((Path(ROOT) / 'data/site.json').read_text(encoding='utf-8'))
products = json.loads((Path(ROOT) / 'data/products.json').read_text(encoding='utf-8'))
categories = json.loads((Path(ROOT) / 'data/categories.json').read_text(encoding='utf-8'))

# جوابِ ساختگیِ /api/content/all: فقط site و products منتشر شده‌اند؛
# categories و testimonials منتشرنشده‌اند و باید از فایلِ ریپو بیایند.
ALL = {'ok': True, 'content': {
    'site': {'updated': 1, 'data': site},
    'products': {'updated': 1, 'data': products},
}}

counts = {'all': 0, 'single': 0}
def grab(route, request):
    url = request.url
    if '/api/content/all' in url:
        counts['all'] += 1
        route.fulfill(status=200, content_type='application/json', body=json.dumps(ALL))
    elif '/api/content/' in url:
        counts['single'] += 1
        route.abort()
    else:
        route.continue_()

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 360, 'height': 800})
    errors = []
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.route('**api.banooi.ir/**', grab)

    page.goto('http://127.0.0.1:8975/index.html')
    page.wait_for_timeout(2500)

    check('دقیقاً یک درخواستِ /api/content/all رفت', counts['all'] == 1, str(counts))
    check('هیچ درخواستِ تک‌کلیدیِ /api/content/<key> نرفت', counts['single'] == 0, str(counts))
    n_products = page.evaluate("document.querySelectorAll('#products .card, #products a').length")
    check('محصولات از جوابِ مشترک رندر شد', n_products > 0, str(n_products))
    check('بدونِ خطایِ جاوااسکریپت', not errors, ' | '.join(errors[:3]))

    # سناریوی ۲ (v34): بار دوم، API کاملاً قطع می‌شود؛ صفحه باید از کشِ
    # مرورگر «همان لحظه» رندر شود، نه منتظرِ سرور بماند (شبیه‌سازیِ
    # بدترین حالتِ همراه اول در بازدیدِ دوم)
    import time as _t
    page.unroute('**api.banooi.ir/**')
    counts2 = {'all': 0}
    def grab2(route, request):
        if '/api/content/all' in request.url:
            counts2['all'] += 1
            route.abort()
        elif '/api/content/' in request.url:
            route.abort()
        else:
            route.continue_()
    page.route('**api.banooi.ir/**', grab2)
    t0 = _t.time()
    page.reload()
    page.wait_for_timeout(2500)
    dt = _t.time() - t0
    n2 = page.evaluate("document.querySelectorAll('#products .card, #products a').length")
    check('با APIِ کاملاً قطع، صفحهٔ دوم از کش فوری رندر شد', n2 > 0 and dt < 3.5, str(n2) + ' در ' + str(round(dt, 1)) + 's')
    browser.close()

print(('همه‌چیز سبز است' if not fail_n else str(fail_n) + ' شکست'))
srv.shutdown()
sys.exit(1 if fail_n else 0)
