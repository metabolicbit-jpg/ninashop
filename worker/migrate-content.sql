-- ============================================================
-- مهاجرتِ فاز ۲ — جدولِ محتوا
-- در داشبوردِ کلودفلر: Storage & Databases → D1 → nina-db →
-- Console → کلِ این فایل را پیست کن و Run بزن. (بدونِ خطر:
-- فقط یک جدولِ تازه می‌سازد و به جدول‌هایِ موجود دست نمی‌زند.)
-- ============================================================

CREATE TABLE IF NOT EXISTS content (
  key        TEXT PRIMARY KEY,
  json       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
