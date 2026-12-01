# تستِ مرورگریِ ظاهرِ تازهٔ حسابداری: صفحهٔ پنل را با دادهٔ ساختگی رندر می‌کند
import json, threading, functools, sys
from http.server import HTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = str(Path(__file__).resolve().parent)
os_cwd = str(ROOT)

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=os_cwd, **kw)
    def log_message(self, *a):
        pass

srv = HTTPServer(('127.0.0.1', 8971), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()

now = __import__('time').time() * 1000
D = 86400000
fake = {
    'ok': True,
    'paid': [
        {'code': 'N-A1', 'amount': 186055, 'paidAt': now - 2 * 3600e3},
        {'code': 'N-A2', 'amount': 245000, 'paidAt': now - D - 3600e3},
        {'code': 'N-A3', 'amount': 99000, 'paidAt': now - 3 * D},
        {'code': 'N-A4', 'amount': 320000, 'paidAt': now - 9 * D},
        {'code': 'N-A5', 'amount': 150000, 'paidAt': now - 40 * D},
        {'code': 'N-A6', 'amount': 500000, 'paidAt': now - 70 * D},
    ],
    'stock': [{'id': 'x', 'qty': 3}],
    'counts': {},
    'expenses': [{'label': 'خریدِ جنس', 'amount': 500000, 'at': now - 5 * D}],
}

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
    page = browser.new_page(viewport={'width': 360, 'height': 800})
    errors = []
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errors.append('console: ' + m.text)
            if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    # («Failed to load resource» فقط قطعِ شبکهٔ سندباکس است، نه خطایِ کد)

    page.add_init_script(f"""
      localStorage.setItem('nina_v1_admin_token', 'test-token');
      localStorage.setItem('nina_v1_gh_token', 'test-gh');
      localStorage.setItem('nina_v1_gh_user', 'u');
      localStorage.setItem('nina_v1_gh_repo', 'r');
      window.__accFake = {json.dumps(fake, ensure_ascii=False)};
    """)
    page.goto('http://127.0.0.1:8971/admin/index.html')
    page.wait_for_timeout(600)
    # پلِ API را بعد از بارگذاری رونویسی می‌کنیم (js/api.js خودش window.NinaAPI را می‌سازد)
    page.evaluate("""
      window.NinaAPI = Object.assign(window.NinaAPI || {}, {
        adminAccounting: () => Promise.resolve(window.__accFake)
      });
    """)

    # برو به تبِ حسابداری از نوارِ پایین
    page.click('.bottom-nav a[data-pane="accounting"]')
    page.wait_for_timeout(800)

    check('بدونِ خطایِ جاوااسکریپت', not errors, ' | '.join(errors[:3]))
    check('عنوانِ بزرگِ حسابداری هست', page.locator('#pane-accounting .acc-hero h2').text_content() == 'حسابداری')
    check('کارتِ تاریخِ شمسی پر شد', '۱۴۰۵' in (page.locator('#acc-date-j').text_content() or ''), page.locator('#acc-date-j').text_content())
    check('کارتِ تاریخِ میلادی پر شد', '/' in (page.locator('#acc-date-g').text_content() or ''), page.locator('#acc-date-g').text_content())
    check('خلاصهٔ امروز: ۴ کاشی', page.locator('#acc-today .stat-tile').count() == 4)
    check('نمودارِ SVG رندر شد', page.locator('#acc-chart svg').count() == 1)
    check('راهنمایِ دو خط (این هفته/هفتهٔ قبل)', 'هفتهٔ قبل' in page.locator('#acc-chart .chart-legend').text_content())
    check('کاشیِ فروشِ امروز با مقایسهٔ دیروز', 'دیروز' in page.locator('#acc-mini .stat-tile').first.text_content(), page.locator('#acc-mini .stat-tile').first.text_content())
    check('کارت‌هایِ بازه‌ای: ۴ کاشی', page.locator('#acc-cards .stat-tile').count() == 4)

    # کلیدِ ماهانه
    page.click('#acc-chart-toggle button[data-chartmode="month"]')
    page.wait_for_timeout(300)
    check('حالتِ ماهانه هم SVG داد', page.locator('#acc-chart svg').count() == 1)
    check('برچسبِ ماهانه', '۶ ماه' in page.locator('#acc-chart .chart-legend').text_content())

    # زیرِ تبِ هزینه و سود — با چکِ «دیده‌شدنِ واقعی» (باگِ v5: هندلر به اشتباه
    # به اولین .acc-subtabs یعنی تب‌هایِ سفارش‌ها وصل شده بود و تب عوض نمی‌شد)
    page.click('.acc-subtab[data-accsub="expenses"]')
    page.wait_for_timeout(200)
    check('کلیکِ «هزینه و سود» بخشِ فروش را مخفی کرد', not page.locator('#acc-sec-sales').is_visible(), 'فروش هنوز دیده می‌شود')
    check('کلیکِ «هزینه و سود» بخشِ هزینه را نشان داد', page.locator('#acc-sec-expenses').is_visible(), 'هزینه مخفی ماند')
    check('کاشی‌هایِ سود: ۳ کاشی', page.locator('#acc-profit .stat-tile').count() == 3)
    check('سودِ ناخالص = ۱٬۵۰۰٬۰۵۵−۵۰۰٬۰۰۰', '۱٬۰۰۰٬۰۵۵' in page.locator('#acc-profit').text_content(), page.locator('#acc-profit').text_content())

    # زیرِ تبِ انبار
    page.click('.acc-subtab[data-accsub="stock"]')
    page.wait_for_timeout(200)
    check('کلیکِ «انبار» بخشِ هزینه را مخفی کرد', not page.locator('#acc-sec-expenses').is_visible(), 'هزینه هنوز دیده می‌شود')
    check('کلیکِ «انبار» بخشِ انبار را نشان داد', page.locator('#acc-sec-stock').is_visible(), 'انبار مخفی ماند')
    check('جدولِ انبار رندر شد', page.locator('#acc-stock table').count() == 1)

    # تب‌هایِ سفارش‌ها نباید از این کلیک‌ها آسیب ببینند و برعکس
    page.click('.acc-subtab[data-accsub="sales"]')
    page.wait_for_timeout(200)
    check('بازگشت به تبِ «فروش»', page.locator('#acc-sec-sales').is_visible(), 'فروش مخفی ماند')

    # اسکرولِ افقی نباشد (باگِ قبلی)
    scroll_w = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
    check('بدونِ اسکرولِ افقی', scroll_w <= 0, 'اضافه: ' + str(scroll_w) + 'px')

    # حالتِ شب هم تست شود
    page.click('.theme-btn')
    page.wait_for_timeout(400)
    check('حالتِ شب: نمودار همچنان هست', page.locator('#acc-chart svg').count() == 1)
    check('حالتِ شب: بدونِ خطا', not errors, ' | '.join(errors[:3]))

    # --- بخشِ سفارش‌ها: تب‌بندی و شمارنده‌ها ---
    page.click('.bottom-nav a[data-pane="orders"]')
    page.wait_for_timeout(400)
    check('عنوانِ بزرگِ سفارش‌ها هست', page.locator('#pane-orders .acc-hero h2').text_content() == 'سفارش‌ها')
    check('شمارنده‌ها: ۴ کاشی', page.locator('#orders-counts .stat-tile').count() == 4)
    check('تب‌هایِ سفارش: ۴ تب', page.locator('#orders-subtabs .acc-subtab').count() == 4)
    # (لیستِ سفارش‌ها به دادهٔ واقعیِ ریپو وابسته است؛ فقط نبودِ خطا و رندر چک می‌شود)

    # هیچ متنی از کاشی‌ها بیرون نمی‌زند (عرضِ ۳۶۰ مثلِ A50): یا کامل جا شود
    # یا با text-overflow:ellipsis بریده شود — هیچ‌کدام نباید عمودی بشکند
    overflow = page.evaluate("""(() => {
      let bad = [];
      document.querySelectorAll('.stat-tile, .acc-date-card').forEach(el => {
        if (el.scrollWidth > el.clientWidth + 1) bad.push('box: ' + el.textContent.trim().slice(0, 20));
      });
      document.querySelectorAll('.stat-tile .lbl, .stat-tile .val, .stat-tile .sub, .acc-date-card b').forEach(el => {
        if (el.scrollWidth > el.clientWidth + 1) bad.push('cut: ' + el.textContent.trim().slice(0, 20));
      });
      return bad;
    })()""")
    check('بدونِ سرریز یا بریدگیِ متن در کاشی‌ها (۳۶۰px)', len(overflow) == 0, ' | '.join(overflow[:3]))
    scroll_w2 = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
    check('سفارش‌ها هم بدونِ اسکرولِ افقی', scroll_w2 <= 0, 'اضافه: ' + str(scroll_w2) + 'px')

    # تبِ «در انتظارِ بررسی»: فیلتر باید فقط سفارش‌هایِ همان وضعیت را بگذارد
    page.click('#orders-subtabs button[data-ofilter="sent"]')
    page.wait_for_timeout(200)
    list_txt = page.locator('#ordersList').text_content()
    n_sent = page.evaluate("document.querySelectorAll('#ordersList .order-item').length")
    check('تبِ وضعیت: فیلتر اعمال شد (لیست یا پیامِ خالی)',
          n_sent > 0 or 'با این وضعیت نیست' in list_txt, 'items=' + str(n_sent))
    page.click('#orders-subtabs button[data-ofilter="all"]')

    # --- همگام‌سازیِ محتوایِ زنده (باگِ «سایت محتوا دارد، پنل خالی است») ---
    # کشِ کهنه با وبلاگ/پرسشِ خالی، بعد محتوایِ منتشرشدهٔ D1 باید بیاید
    page.evaluate("""
      () => {
        const d = JSON.parse(localStorage.getItem('nina_v1_admin_data'));
        d.posts = []; d.faq = [];
        localStorage.setItem('nina_v1_admin_data', JSON.stringify(d));
      }
    """)
    stale = json.dumps({'site': {'name': 'نینا شاپ'}, 'products': [], 'testimonials': [], 'posts': [], 'faq': [], 'categories': [], 'orders': []}, ensure_ascii=False)
    ctx2 = browser.new_context(viewport={'width': 360, 'height': 800})
    page2 = ctx2.new_page()
    page2.on('pageerror', lambda e: errors.append('pageerror2: ' + str(e)))
    page2.add_init_script(f"""
      localStorage.setItem('nina_v1_admin_token', 'test-token');
      localStorage.setItem('nina_v1_gh_token', 'test-gh');
      localStorage.setItem('nina_v1_gh_user', 'u');
      localStorage.setItem('nina_v1_gh_repo', 'r');
      localStorage.setItem('nina_v1_admin_data', {json.dumps(stale)});
    """)
    page2.goto('http://127.0.0.1:8971/admin/index.html')
    page2.wait_for_timeout(600)
    page2.evaluate("""
      () => {
        window.NinaAPI = Object.assign(window.NinaAPI || {}, {
          content: (key) => key === 'posts'
            ? Promise.resolve({ data: [{ id: 'p-live', title: 'مقالهٔ زنده', date: '۱۴۰۵/۰۹/۱۰', body: 'متن', img: '' }] })
            : Promise.reject({ status: 404 })
        });
        window.__syncContent();
      }
    """)
    page2.wait_for_timeout(500)
    posts_txt = page2.locator('#postList').text_content()
    check('همگام‌سازی: مقالهٔ منتشرشدهٔ D1 در پنل آمد', 'مقالهٔ زنده' in posts_txt, posts_txt[:100])
    check('همگام‌سازی: پرسشِ منتشرنشده از فایلِ ریپو آمد', page2.locator('#faqList > *').count() > 0 or 'پرسش' in page2.locator('#faqList').text_content())
    page2.close()
    ctx2.close()

    page.screenshot(path='/home/thaura/acc-night.png', full_page=True)

print(('همه‌چیز سبز است' if not fail_n else str(fail_n) + ' شکست'))
srv.shutdown()
sys.exit(1 if fail_n else 0)
