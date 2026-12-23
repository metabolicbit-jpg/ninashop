-- ============================================================
-- نینا شاپ — طرحِ دیتابیسِ D1
-- در داشبوردِ کلودفلر: Storage & Databases → D1 → nina-db →
-- Console → کلِ این فایل را پیست کن و Run بزن.
-- ============================================================

CREATE TABLE IF NOT EXISTS orders (
  code          TEXT PRIMARY KEY,              -- N-XXXXXXX
  status        TEXT NOT NULL DEFAULT 'created', -- created|sent|paid|shipped|mismatch|rejected|expired
  items         TEXT NOT NULL,                 -- JSON: [{id,name,price,qty,size,color}]
  pricing       TEXT NOT NULL,                 -- JSON: {itemsTotal,shipping,offset,payAmount}
  buyer_name    TEXT NOT NULL,
  buyer_phone   TEXT NOT NULL,
  buyer_province TEXT NOT NULL DEFAULT '',
  buyer_city    TEXT NOT NULL DEFAULT '',
  buyer_address TEXT NOT NULL,
  buyer_note    TEXT NOT NULL DEFAULT '',
  buyer_email   TEXT NOT NULL DEFAULT '',      -- ایمیلِ خریدار (اختیاری؛ اتصالِ سفارش به حسابِ کاربری)
  note          TEXT NOT NULL DEFAULT '',      -- یادداشتِ فروشنده برایِ مشتری
  tracking      TEXT NOT NULL DEFAULT '',      -- کدِ رهگیریِ پست
  receipt_text  TEXT NOT NULL DEFAULT '',      -- متنِ رسیدِ مشتری (پیامکِ بانکی)
  receipt_img   TEXT NOT NULL DEFAULT '',      -- عکسِ رسید (dataURL، اختیاری)
  paid_via      TEXT NOT NULL DEFAULT '',      -- ''|'admin'|'sms' — تأییدِ خودکارِ پیامکی
  paid_at       INTEGER NOT NULL DEFAULT 0,
  stock_done    INTEGER NOT NULL DEFAULT 0,    -- کاهشِ موجودیِ یک‌باره
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_phone  ON orders (buyer_phone, created_at DESC);

-- دفترِ کاهشِ موجودی (برایِ کاهشِ یک‌باره و ضدِ تکرار)
CREATE TABLE IF NOT EXISTS stock_ledger (
  product_id TEXT NOT NULL,
  order_code TEXT NOT NULL,
  qty        INTEGER NOT NULL,
  at         INTEGER NOT NULL,
  PRIMARY KEY (product_id, order_code)
);

-- محتوایِ منتشرشده (فاز ۲): محصولات، تنظیمات، پست‌ها و … به‌صورتِ JSON.
-- پنل با PUT /api/admin/content/{key} می‌نویسد؛ سایت از GET /api/content/{key} می‌خواند.
CREATE TABLE IF NOT EXISTS content (
  key        TEXT PRIMARY KEY,
  json       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- حسابِ کاربریِ مشتری (ورود با ایمیل و رمز). رمز هرگز خام ذخیره نمی‌شود:
-- PBKDF2-SHA256 با ۱۰۰هزار دور و نمکِ تصادفی، به شکل pbkdf2$dor$salt$hash.
CREATE TABLE IF NOT EXISTS users (
  email        TEXT PRIMARY KEY,                -- کلیدِ کاربر: ایمیل یا (v60) شمارهٔ موبایل
  name         TEXT NOT NULL DEFAULT '',
  pass         TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  phone        TEXT,                            -- v60: شمارهٔ موبایلِ کاربرِ موبایلی
  family       TEXT DEFAULT '',                 -- v60: نام خانوادگی
  national_id  TEXT DEFAULT '',                 -- v60: کد ملی (الگوریتمِ کنترلی سمتِ سرور)
  card_number  TEXT DEFAULT ''                  -- v60: شمارهٔ کارت برایِ بازگشتِ وجه (Luhn)
);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users (phone);

-- v60: کدهایِ تأییدِ پیامکی (ورود با موبایل). هشِ کد با فلفل؛ ۲ دقیقه اعتبار.
CREATE TABLE IF NOT EXISTS otp_codes (
  phone      TEXT PRIMARY KEY,
  code_hash  TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- نشستِ ورود: توکنِ تصادفی که مرورگر با Bearer می‌فرستد (۳۰ روز اعتبار)
CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_email ON sessions (email, expires_at);
CREATE INDEX IF NOT EXISTS idx_orders_email   ON orders (buyer_email, created_at DESC);

-- وب‌پوشِ مدیران (v41): اشتراکِ مرورگرِ هر مدیر. Worker این جدول را
-- در اولین ثبتِ اشتراک خودش می‌سازد؛ اینجا برایِ نصبِ تازه است.
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint   TEXT PRIMARY KEY,               -- آدرسِ سرویسِ پوش (FCM و ...)
  p256dh     TEXT NOT NULL,                  -- کلیدِ عمومیِ رمزنگاری (base64url)
  auth       TEXT NOT NULL,                  -- رازِ رمزنگاری (base64url)
  label      TEXT DEFAULT '',                -- برچسبِ مدیر
  created_at INTEGER
);
