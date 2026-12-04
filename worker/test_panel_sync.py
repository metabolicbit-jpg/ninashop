# -*- coding: utf-8 -*-
"""
v45 — آزمونِ همگام‌سازیِ پنلِ چندنفره (مرورگرِ واقعی با Playwright)
ریشه‌هایی که این آزمون‌ها برای همیشه می‌بندند:
  ۱. تغییرِ همکار (حذفِ پست، شعارِ تازه) به پنلِ دستگاهِ دیگر می‌رسد.
  ۲. قطعیِ شبکه هرگز فایلِ پشتیبانِ ریپو را جای محتوایِ زندهٔ D1 نمی‌گذارد
     (ریشهٔ «پستِ حذف‌شده و شعارِ قدیمی برمی‌گشتند»).
  ۳. کلیدی که هرگز در D1 منتشر نشده، از پشتیبانِ ریپو می‌آید (جوابِ سالمِ سرور).
  ۴. کلیدِ «فقط در D1 منتشرشده» (گیت‌هاب قطع) همچنان همگام می‌ماند.
  ۵. ویرایشِ منتشرنشدهٔ واقعی (زیرِ یک روز) حفظ می‌شود.
  ۶. نشانِ کهنهٔ تبِ سایت (بیش از یک ساعت بی‌ذخیره) همگام‌سازی را بلاک نمی‌کند.
  ۷. نشانِ تازهٔ تبِ سایت (مدیر در حالِ تایپ) فرم را نگه می‌دارد.
  ۸. بارِ اولِ دستگاهِ نو از D1 می‌آید، نه از فایلِ ریپو.
اجرا:  python3 worker/test_panel_sync.py
"""
import http.server
import json
import os
import socketserver
import threading
import functools
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PASS = 0
FAIL = 0

MIME = {
    ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
}

LIVE = {
    "site": {"name": "بانویی", "tagline": "شعارِ تازهٔ همکار", "about": "", "domain": "banooi.ir", "channels": {}},
    "products": [{"id": "p1", "title": "محصولِ زنده", "price": 1000, "status": "active"}],
    "testimonials": [],
    "posts": [{"id": "b1", "title": "پستِ زنده"}],  # پست‌هایِ پیش‌فرض حذف شده‌اند
    "faq": [],
    "categories": [],
}
REPO = {
    "site": {"name": "بانویی", "tagline": "شعارِ قدیمی", "about": "", "domain": "banooi.ir", "channels": {}},
    "products": [{"id": "p0", "title": "محصولِ پیش‌فرض", "price": 500, "status": "active"}],
    "testimonials": [],
    "posts": [
        {"id": "b1", "title": "پستِ زنده"},
        {"id": "b-old-1", "title": "پستِ پیش‌فرضِ حذف‌شده"},
        {"id": "b-old-2", "title": "پستِ پیش‌فرضِ حذف‌شدهٔ ۲"},
    ],
    "faq": [],
    "categories": [],
}

K_DATA = "nina_v1_admin_data"
K_DIRTY = "nina_v1_admin_dirty"
K_D1ONLY = "nina_v1_admin_d1only"
K_TOKEN = "nina_v1_gh_token"


def check(name, ok, extra=""):
    global PASS, FAIL
    if ok:
        PASS += 1
        print("  ✅ " + name)
    else:
        FAIL += 1
        print("  ❌ " + name + ((" — " + str(extra)) if extra else ""))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass

    def guess_type(self, path):
        ext = os.path.splitext(path)[1]
        return MIME.get(ext, "application/octet-stream")


def serve():
    srv = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Handler))
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv


def content_all_body(mode):
    if mode == "missing-posts":
        c = {k: {"updated": 1, "data": v} for k, v in LIVE.items() if k != "posts"}
    else:
        c = {k: {"updated": 1, "data": v} for k, v in LIVE.items()}
    return json.dumps({"ok": True, "content": c})


def route_api(page, mode="ok", live=None):
    """مسیرِ api.banooi.ir را می‌گیرد: content/all بر اساسِ حالت، بقیه ساکت.
    live اگر داده شود، منبعِ زندهٔ قابلِ تغییرِ در جریانِ آزمون است."""
    live = live if live is not None else LIVE

    def handler(route, request):
        if "/api/content/all" in request.url:
            if mode == "fail":
                route.abort("connectionreset")
            else:
                keys = [k for k in live if not (mode == "missing-posts" and k == "posts")]
                c = {k: {"updated": 1, "data": live[k]} for k in keys}
                route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "content": c}))
            return
        route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "orders": [], "content": []}))

    page.route("**/api.banooi.ir/**", handler)


def route_repo_posts(page):
    """فایلِ پشتیبانِ ریپو (data/posts.json) را با دادهٔ آزمایشی جواب می‌دهد
    تا آزمون به محتوایِ واقعیِ ریپو وابسته نباشد."""
    page.route("**/data/posts.json", lambda route, request: route.fulfill(
        status=200, content_type="application/json",
        body=json.dumps(REPO["posts"], ensure_ascii=False)))


def new_panel(pw_browser, base, storage=None, mode="ok", fake_clock=False, live=None, repo_posts=False):
    ctx = pw_browser.new_context()
    if storage:
        payload = json.dumps(storage, ensure_ascii=False)
        ctx.add_init_script(
            script="(() => { const s = %s; Object.keys(s).forEach((k) => { try { localStorage.setItem(k, s[k]); } catch (e) {} }); })();" % payload
        )
    page = ctx.new_page()
    if fake_clock:
        page.clock.install()
    route_api(page, mode, live)
    if repo_posts:
        route_repo_posts(page)
    page.goto(base + "/admin/index.html")
    page.wait_for_timeout(1600)
    return ctx, page


def local_data(tagline, posts=None):
    return json.dumps({
        "site": {"name": "بانویی", "tagline": tagline, "about": "", "domain": "banooi.ir", "channels": {}},
        "products": REPO["products"],
        "testimonials": [],
        "posts": posts if posts is not None else REPO["posts"],
        "faq": [],
        "categories": [],
        "orders": [],
    }, ensure_ascii=False)


def tagline_of(page):
    return page.evaluate("() => { const el = document.getElementById('s-tagline'); return el ? el.value : ''; }")


def body_text(page):
    return page.evaluate("() => document.body.innerText")


def posts_text(page):
    """متنِ پنلِ پست‌ها حتی وقتی تبش فعال نیست (innerTextِ body پنهان‌ها را نمی‌گیرد)"""
    return page.evaluate("() => { const el = document.getElementById('pane-posts'); return el ? el.innerText : ''; }")


def base_storage():
    return {K_TOKEN: "t"}  # ورودِ پنل بدونِ گیت‌هابِ واقعی؛ فقط برایِ نمایشِ پنل


def run():
    srv = serve()
    base = "http://127.0.0.1:" + str(srv.server_address[1])
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ---------- آزمون ۱ ----------
        print("\n— آزمون ۱: تغییرِ همکار (حذفِ پست، شعارِ تازه) به پنلِ دستگاهِ دیگر می‌رسد")
        st = dict(base_storage())
        st[K_DATA] = local_data("شعارِ قدیمی")
        ctx, page = new_panel(browser, base, st)
        check("شعارِ تازهٔ همکار در فرمِ تبِ سایت هست", tagline_of(page) == "شعارِ تازهٔ همکار", tagline_of(page))
        check("پستِ پیش‌فرضِ حذف‌شده دیگر در پنل نیست", "پستِ پیش‌فرضِ حذف‌شده" not in posts_text(page))
        ctx.close()

        # ---------- آزمون ۲ ----------
        print("\n— آزمون ۲: قطعیِ D1 → دادهٔ محلی دست‌نخورده می‌ماند (ریشهٔ «برگشتن به قبل»)")
        st = dict(base_storage())
        st[K_DATA] = local_data("شعارِ محلیِ خودم")
        ctx, page = new_panel(browser, base, st, mode="fail")
        check("با قطعیِ شبکه، شعارِ محلی سرِ جایش است", tagline_of(page) == "شعارِ محلیِ خودم", tagline_of(page))
        stored = page.evaluate(f"() => JSON.parse(localStorage.getItem('{K_DATA}')).site.tagline")
        check("کشِ محلی هم بازنویسی نشده", stored == "شعارِ محلیِ خودم", stored)
        ctx.close()

        # ---------- آزمون ۳ ----------
        print("\n— آزمون ۳: کلیدِ غایب در D1 → پشتیبانِ ریپو (جوابِ سالمِ سرور)")
        ctx, page = new_panel(browser, base, dict(base_storage()), mode="missing-posts", repo_posts=True)
        check("پستِ پیش‌فرضِ ریپو (هرگزمنتشرنشده) دیده می‌شود", "پستِ پیش‌فرضِ حذف‌شده" in posts_text(page))
        ctx.close()

        # ---------- آزمون ۴ ----------
        print("\n— آزمون ۴: dirtyِ «فقط در D1 منتشرشده» → تغییرِ تازهٔ همکار همچنان می‌آید")
        now_ms = int(time.time() * 1000)
        st = dict(base_storage())
        st[K_DATA] = local_data("شعارِ قدیمی")
        st[K_DIRTY] = json.dumps({"data/posts.json": now_ms})
        st[K_D1ONLY] = json.dumps({"data/posts.json": True})
        ctx, page = new_panel(browser, base, st)
        check("با dirtyِ فقط-D1، پستِ حذف‌شده از پنل حذف شد (همگام شد)", "پستِ پیش‌فرضِ حذف‌شده" not in posts_text(page))
        check("یادداشتِ بک‌آپِ گیت‌هاب پاک نشده", page.evaluate(f"() => !!localStorage.getItem('{K_DIRTY}')"))
        ctx.close()

        # ---------- آزمون ۵ ----------
        print("\n— آزمون ۵: ویرایشِ منتشرنشدهٔ واقعی → فرمِ خودم حفظ می‌شود")
        st = dict(base_storage())
        st[K_DATA] = local_data("ویرایشِ نیمه‌کارهٔ خودم")
        st[K_DIRTY] = json.dumps({"data/site.json": int(time.time() * 1000)})
        ctx, page = new_panel(browser, base, st)
        check("ویرایشِ نیمه‌کارهٔ زیرِ یک روز، دست‌نخورده می‌ماند", tagline_of(page) == "ویرایشِ نیمه‌کارهٔ خودم", tagline_of(page))
        ctx.close()

        # ---------- آزمون ۶ و ۷ (یک صفحه، ساعتِ جعلی) ----------
        print("\n— آزمون ۶: تایپِ در جریان → فرم فوری عوض نمی‌شود")
        live = {k: (dict(v) if isinstance(v, dict) else list(v)) for k, v in LIVE.items()}
        live["site"] = dict(LIVE["site"])
        st = dict(base_storage())
        st[K_DATA] = local_data("شعارِ محلیِ رهاشده")
        ctx, page = new_panel(browser, base, st, fake_clock=True, live=live)
        page.evaluate("""() => {
            const el = document.getElementById('s-tagline');
            el.value = 'تایپِ در جریان';
            el.dispatchEvent(new Event('input', { bubbles: true }));
        }""")
        # همکار همین حالا چیزِ تازه‌ای منتشر می‌کند
        live["site"]["tagline"] = "شعارِ تازه‌ترِ همکار"
        page.evaluate("() => window.__syncContent()")
        page.wait_for_timeout(400)
        check("فرمِ در حالِ ویرایش فوری عوض نمی‌شود", tagline_of(page) == "تایپِ در جریان", tagline_of(page))

        # ---------- آزمون ۷ ----------
        print("\n— آزمون ۷: نشانِ کهنهٔ تبِ سایت (بیش از یک ساعت) → محتوایِ زنده می‌آید")
        page.clock.fast_forward(61 * 60 * 1000)
        page.evaluate("() => window.__syncContent()")
        page.wait_for_timeout(600)
        check("بعد از یک ساعتِ بی‌ذخیره، محتوایِ زنده جای تایپِ رهاشده را گرفت", tagline_of(page) == "شعارِ تازه‌ترِ همکار", tagline_of(page))
        ctx.close()

        # ---------- آزمون ۸ ----------
        print("\n— آزمون ۸: دستگاهِ نو (کشِ خالی) → دادهٔ اولیه از D1 می‌آید")
        ctx, page = new_panel(browser, base, dict(base_storage()))
        check("شعار از D1 آمد (نه شعارِ قدیمیِ ریپو)", tagline_of(page) == "شعارِ تازهٔ همکار", tagline_of(page))
        check("پستِ پیش‌فرضِ ریپو در پنلِ تازه نیست", "پستِ پیش‌فرضِ حذف‌شده" not in posts_text(page))
        ctx.close()

        browser.close()
    srv.shutdown()
    print(f"\nنتیجه: {PASS} سبز، {FAIL} قرمز")
    raise SystemExit(1 if FAIL else 0)


if __name__ == "__main__":
    run()
