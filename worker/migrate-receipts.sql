-- ============================================================
-- نینا شاپ — مهاجرت: ستون‌هایِ رسید و تأییدِ خودکارِ پیامکی
-- (برایِ دیتابیسِ موجود؛ دیتابیسِ تازه schema.sql کامل را می‌سازد)
-- در داشبوردِ کلودفلر: Storage & Databases → D1 → nina-db →
-- Console → کلِ این فایل را پیست کن و Run بزن.
-- ============================================================

ALTER TABLE orders ADD COLUMN receipt_text TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN receipt_img  TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN paid_via     TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN paid_at      INTEGER NOT NULL DEFAULT 0;
