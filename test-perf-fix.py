# تستِ اصلاحاتِ سرعت (v31): GET بدونِ Content-Type (بدونِ پیش‌پروازِ CORS)،
# POST همچنان با Content-Type، و decoding="async" رویِ عکس‌ها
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

srv = HTTPServer(('127.0.0.1', 8973), H)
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

captured = []

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 360, 'height': 800})
    errors = []
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))

    def grab(route, request):
        captured.append({'method': request.method, 'headers': request.headers})
        route.abort()
    page.route('**api.banooi.ir/**', grab)

    page.goto('http://127.0.0.1:8973/index.html')
    page.wait_for_timeout(800)

    # GET خواندنی: نباید Content-Type داشته باشد (پیش‌پروازِ CORS نمی‌گیرد)
    page.evaluate("window.NinaAPI.content('site').catch(function(){})")
    page.wait_for_timeout(500)
    gets = [c for c in captured if c['method'] == 'GET']
    check('GET به API رفت', len(gets) >= 1, str(captured))
    if gets:
        check('GET بدونِ Content-Type است', 'content-type' not in gets[0]['headers'], str(gets[0]['headers']))
    n_before = len(captured)
    # POST نوشتنی: باید Content-Type داشته باشد
    page.evaluate("window.NinaAPI.register('t@t.ir','x12345','تست').catch(function(){})")
    page.wait_for_timeout(500)
    posts = [c for c in captured[n_before:] if c['method'] == 'POST']
    check('POST به API رفت', len(posts) >= 1, str(captured[n_before:]))
    if posts:
        check('POST با Content-Type است', posts[0]['headers'].get('content-type') == 'application/json', str(posts[0]['headers']))
    # هیچ OPTIONS پیش‌پروازی برایِ GET فرستاده نشده باشد
    opts = [c for c in captured if c['method'] == 'OPTIONS']
    check('هیچ پیش‌پروازِ OPTIONS نبود', len(opts) == 0, str(opts))

    # عکس‌هایِ رندرشدهٔ صفحهٔ اصلی: decoding="async" داشته باشند
    n_imgs = page.evaluate("document.querySelectorAll('#products img').length")
    n_async = page.evaluate("document.querySelectorAll('#products img[decoding=\"async\"]').length")
    check('عکس‌هایِ محصولات decoding="async" دارند', n_imgs == 0 or n_async == n_imgs,
          str(n_async) + '/' + str(n_imgs))
    n_b = page.evaluate("document.querySelectorAll('.hero img, .banner img, [class*=banner] img').length")
    if n_b:
        n_ba = page.evaluate("document.querySelectorAll('.hero img[decoding=\"async\"], .banner img[decoding=\"async\"], [class*=banner] img[decoding=\"async\"]').length")
        check('عکس‌هایِ اسلایدر decoding="async" دارند', n_ba == n_b, str(n_ba) + '/' + str(n_b))

    check('بدونِ خطایِ جاوااسکریپت', not errors, ' | '.join(errors[:3]))
    browser.close()

print(('همه‌چیز سبز است' if not fail_n else str(fail_n) + ' شکست'))
srv.shutdown()
sys.exit(1 if fail_n else 0)
