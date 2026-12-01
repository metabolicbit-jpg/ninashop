-- ============================================================
-- مهاجرتِ حسابِ کاربری (ورود با ایمیل) — فقط یک‌بار رویِ دیتابیسِ موجود
-- در داشبوردِ کلودفلر: Storage & Databases → D1 SQL Database → nina-db
-- → دکمهٔ Console (یا Get query console) → کلِ این فایل را پیست کن
-- → دکمهٔ Run. اگر یکی از دستورها خطایِ «duplicate column» داد،
-- یعنی همان ستون/جدول از قبل هست؛ بی‌خطر است و بقیه را اجرا کن.
-- ============================================================

ALTER TABLE orders ADD COLUMN buyer_email TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS users (
  email      TEXT PRIMARY KEY,
  name       TEXT NOT NULL DEFAULT '',
  pass       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_email ON sessions (email, expires_at);
CREATE INDEX IF NOT EXISTS idx_orders_email   ON orders (buyer_email, created_at DESC);
