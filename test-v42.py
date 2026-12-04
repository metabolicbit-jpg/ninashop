# تستِ v42: پنل روی اینترنتِ کند — با سرویس‌ورکرِ واقعی (Playwright)
#   ریشهٔ باگ: از v40 همهٔ درخواست‌هایِ برخاسته از پنل از کش می‌گذشتند و
#   admin.js (۱۳۱KB) و style.css (۷۵KB) هر بار از شبکهٔ کند دانلود می‌شدند.
#   ۱) کدِ پنل (admin.js و style.css) از کشِ سرویس‌ورکر سرو می‌شود (نسخهٔ A
#      می‌ماند حتی وقتی شبکه به B عوض شده) — یعنی پنل روی اینترنتِ کند فوری باز می‌شود
#   ۲) دادهٔ پنل (data/*.json و api) از کش می‌گذرد و همیشه تازه است (B می‌آید)
#      — ریشهٔ «پنلِ هر همکار یک چیزِ دیگر نشان می‌داد» همچنان بسته است
#   ۳) ناوبریِ /admin همچنان مستقیم از شبکه می‌آید (بازنشانی، محتوایِ تازه می‌دهد)
#   ۴) رفتارِ صفحه‌هایِ سایت تغییری نکرده (cache-first مثل قبل)
#   ۵) کشِ فعال nina_v44 است
import json, subprocess, time, sys
from playwright.sync_api import sync_playwright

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

ver = {'js': 'A', 'css': 'A', 'data': 'A', 'api': 'A', 'html': 'A'}

PANEL_HTML = ('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">'
              '</head><body><div id="marker">پنلِ نسخهٔ {v}</div></body></html>')

def routes(route):
    url = route.request.url
    if url.endswith('/sw.js'):
        route.continue_()   # سرویس‌ورکرِ واقعی
    elif url.endswith('/admin/admin.js'):
        route.fulfill(status=200, content_type='text/javascript',
                      body='/* VER-' + ver['js'] + ' */')
    elif url.endswith('/css/style.css'):
        route.fulfill(status=200, content_type='text/css',
                      body='/* VER-' + ver['css'] + ' */')
    elif url.endswith('/data/site.json'):
        route.fulfill(status=200, content_type='application/json',
                      body=json.dumps({'tagline': 'دادهٔ ' + ver['data']}, ensure_ascii=False))
    elif '/api/content/site' in url:
        route.fulfill(status=200, content_type='application/json',
                      body=json.dumps({'tagline': 'apiِ ' + ver['api']}, ensure_ascii=False))
    elif '/admin/index' in url or url.endswith('/admin/'):
        route.fulfill(status=200, content_type='text/html; charset=utf-8',
                      body=PANEL_HTML.replace('{v}', ver['html']))
    else:
        route.continue_()

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 360, 'height': 800})
        ctx.route('**/*', routes)

        page = ctx.new_page()
        page.goto('http://127.0.0.1:8899/index.html')
        page.wait_for_timeout(2500)
        active = page.evaluate(
            "navigator.serviceWorker.getRegistration().then(function (r) { return !!r && !!r.active; })")
        check('سرویس‌ورکر فعال شد', bool(active))
        cache_name = page.evaluate(
            "caches.keys().then(function (ks) { return ks.find(function (k) { return k.indexOf('nina_v') === 0; }); })")
        check('کشِ فعال nina_v44 است', cache_name == 'nina_v44', cache_name)

        # ---------- ۴) رفتارِ صفحه‌هایِ سایت مثلِ قبل ----------
        r1 = page.evaluate("fetch('data/site.json').then(function (r) { return r.text(); })")
        check('صفحهٔ سایت: داده از کش، نسخهٔ A', 'دادهٔ A' in r1, r1[:40])
        ver['data'] = 'B'
        r2 = page.evaluate("fetch('data/site.json').then(function (r) { return r.text(); })")
        check('صفحهٔ سایت بعد از تغییرِ شبکه: هنوز کش (A) — cache-first',
              'دادهٔ A' in r2, r2[:40])

        # ---------- ۱) کدِ پنل از کش سرو می‌شود ----------
        page2 = ctx.new_page()
        page2.goto('http://127.0.0.1:8899/admin/index.html')
        page2.wait_for_timeout(800)
        ver['js'] = 'B'; ver['css'] = 'B'
        j1 = page2.evaluate("fetch('admin.js').then(function (r) { return r.text(); })")
        check('پنل: admin.js از کشِ سرویس‌ورکر آمد (A، نه Bِ تازهٔ شبکه)',
              'VER-A' in j1, j1[:40])
        c1 = page2.evaluate("fetch('../css/style.css').then(function (r) { return r.text(); })")
        check('پنل: style.css هم از کش آمد', 'VER-A' in c1, c1[:40])

        # ---------- ۲) دادهٔ پنل همچنان تازه ----------
        d1 = page2.evaluate("fetch('../data/site.json').then(function (r) { return r.text(); })")
        check('پنل: data/site.json از کش گذشت و نسخهٔ تازهٔ B آمد', 'دادهٔ B' in d1, d1[:40])
        a1 = page2.evaluate("fetch('/api/content/site').then(function (r) { return r.text(); })")
        ver['api'] = 'B'
        a2 = page2.evaluate("fetch('/api/content/site').then(function (r) { return r.text(); })")
        check('پنل: api/content از کش گذشت (نسخهٔ تازهٔ B آمد)', 'apiِ B' in a2, a2[:40])

        # ---------- ۳) ناوبریِ /admin مستقیم از شبکه ----------
        ver['html'] = 'B'
        page2.goto('http://127.0.0.1:8899/admin/index.html')
        page2.wait_for_timeout(600)
        marker = page2.eval_on_selector('#marker', "function (el) { return el.textContent; }")
        check('ناوبریِ /admin از شبکه آمد (محتوایِ تازهٔ B)', 'نسخهٔ B' in marker, marker)

        browser.close()
finally:
    srv.terminate()

print()
print('نتیجه: ' + str(pass_n) + ' موفق، ' + str(fail_n) + ' ناموفق')
sys.exit(1 if fail_n else 0)
