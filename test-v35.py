# تستِ v35/v37: ریشهٔ «اتصال برقرار نشد» در صفحهٔ علاقه‌مندی و حساب.
# کلودفلر پیجز .html را به نسخهٔ بدونِ پسوند ریدایرکت می‌کند؛ نصبِ قدیمیِ
# سرویس‌ورکر جوابِ ریدایرکت‌شده را ذخیره می‌کرد و مرورگر برایِ ناوبری
# net::ERR_FAILED می‌داد. شبیه‌سازِ server.mjs (پورت ۸۸۹۹) همان ریدایرکتِ
# ۳۰۸ را برای .html می‌سازد؛ پس رفتارِ واقعیِ کلودفلر اینجا بازتولید می‌شود.
# سناریوها:
#   ۱) نصب با putCore → جوابِ ذخیره‌شدهٔ wishlist.html «تمیز» است (redirected=false)
#   ۱ب) v37: آن جواب مستقیم از آدرسِ بدونِ پسوند گرفته شده (url بدونِ .html)
#       یعنی ریدایرکتِ اضافه در نصب حذف شده است
#   ۲) آفلاین: ناوبری به wishlist.html از کش رندر می‌شود، نه صفحهٔ «تلاش دوباره»
#   ۳) fillGaps: حذفِ عمدیِ account.html از کش → باز شدنِ صفحه (پیام FILL_GAPS)
#      → فایل جامانده بی‌صدا ترمیم می‌شود → آفلاین دوباره کار می‌کند
import subprocess, time, sys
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

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 360, 'height': 800})
        page = ctx.new_page()

        # بار اول: با شبکه، سرویس‌ورکر نصب می‌شود (ریدایرکت‌های ۳۰۸ فعال‌اند)
        page.goto('http://127.0.0.1:8899/index.html')
        page.evaluate("navigator.serviceWorker.ready")
        # صبر تا نصب تمام شود و CORE در کش بنشیند
        ok = page.evaluate("""(async function () {
          var ks = (await caches.keys()).filter(function (k) { return k.indexOf('nina_') === 0; });
          function newestCache() { return ks[ks.length - 1]; }
          for (var t = 0; t < 60; t++) {
            var c = await caches.open(newestCache());
            var hit = await c.match('wishlist.html');
            if (hit) return true;
            await new Promise(function (r) { setTimeout(r, 250); });
          }
          return false;
        })()""")
        check('سرویس‌ورکر نصب شد و wishlist.html در کشِ سرویس‌ورکر است', ok)

        # ۱) جوابِ ذخیره‌شده باید تمیز باشد (بدونِ ریدایرکت)
        redir = page.evaluate("""(async function () {
          var ks = (await caches.keys()).filter(function (k) { return k.indexOf('nina_') === 0; });
          function newestCache() { return ks[ks.length - 1]; }
          var c = await caches.open(newestCache());
          var hit = await c.match('wishlist.html');
          return hit ? { redirected: hit.redirected, status: hit.status, url: hit.url } : null;
        })()""")
        check('جوابِ ذخیره‌شدهٔ wishlist.html ریدایرکت‌شده نیست (redirected=false)',
              redir and redir['redirected'] == False, str(redir))

        # ۱ب) v37: جواب باید مستقیم از آدرسِ بدونِ پسوند آمده باشد (نه با ریدایرکت)
        u = (redir or {}).get('url') or ''
        check('v37: جواب از آدرسِ بدونِ پسوند گرفته شده (ریدایرکتِ اضافه حذف شد)',
              ('/wishlist' in u) and ('.html' not in u), u)

        # ۲) آفلاین: ناوبری به wishlist.html باید از کش رندر شود
        ctx.set_offline(True)
        page.goto('http://127.0.0.1:8899/wishlist.html')
        page.wait_for_timeout(1200)
        body = page.evaluate("document.body ? document.body.innerText : ''")
        check('آفلاین: wishlist.html باز شد و صفحهٔ «تلاش دوباره» نیست',
              ('تلاش دوباره' not in body) and len(body) > 50, body[:80])
        ctx.set_offline(False)

        # ۳) fillGaps: account.html را عمداً از کش حذف می‌کنیم (شبیهِ نصبِ ناقص)
        page.evaluate("""(async function () {
          var ks = (await caches.keys()).filter(function (k) { return k.indexOf('nina_') === 0; });
          function newestCache() { return ks[ks.length - 1]; }
          var c = await caches.open(newestCache());
          await c.delete('account.html');
        })()""")
        gone = page.evaluate("""(async function () {
          var ks = (await caches.keys()).filter(function (k) { return k.indexOf('nina_') === 0; });
          function newestCache() { return ks[ks.length - 1]; }
          var c = await caches.open(newestCache());
          return !(await c.match('account.html'));
        })()""")
        check('account.html از کش حذف شد (شبیه‌سازیِ نصبِ ناقص)', gone)

        # باز شدنِ صفحه → icons.js پیام FILL_GAPS می‌فرستد → ترمیمِ بی‌صدا
        page.reload()
        repaired = page.evaluate("""(async function () {
          var ks = (await caches.keys()).filter(function (k) { return k.indexOf('nina_') === 0; });
          var cname = ks[ks.length - 1];
          for (var t = 0; t < 40; t++) {
            var c = await caches.open(cname);
            var hit = await c.match('account.html');
            if (hit && !hit.redirected) return true;
            await new Promise(function (r) { setTimeout(r, 250); });
          }
          return false;
        })()""")
        check('fillGaps فایلِ جامانده را بی‌صدا ترمیم کرد (و تمیز ذخیره شد)', repaired)

        # ۴) آفلاینِ دوباره: حالا account.html هم باید باز شود
        ctx.set_offline(True)
        page.goto('http://127.0.0.1:8899/account.html')
        page.wait_for_timeout(1200)
        body = page.evaluate("document.body ? document.body.innerText : ''")
        check('آفلاین: account.html بعد از ترمیم باز شد',
              ('تلاش دوباره' not in body) and len(body) > 50, body[:80])
        ctx.set_offline(False)

        browser.close()
finally:
    srv.terminate()

print()
print('نتیجه: ' + str(pass_n) + ' موفق، ' + str(fail_n) + ' ناموفق')
sys.exit(1 if fail_n else 0)
