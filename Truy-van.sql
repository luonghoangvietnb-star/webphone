-- Truy-van.sql | Kiem chung & thao tac truc tiep tren TechMobile.sqlite
-- Mo bang DB Browser for SQLite hoac chay qua Python sqlite3

-- 1. Kiem tra toan ven khoa ngoai (ket qua rong = dat)
PRAGMA foreign_keys = ON;
PRAGMA foreign_key_check;

-- 2. Doi chieu doanh thu & loi nhuan gop cac don da giao (View: sales)
SELECT * FROM sales;

-- 3. Tong hop ton kho theo mau san pham (View: inventory_summary)
SELECT * FROM inventory_summary;

-- 4. Dem so luong thiet bi theo IMEI va trang thai
SELECT COUNT(*) AS tong_may FROM devices;
SELECT status, COUNT(*) AS so_luong FROM devices GROUP BY status;

-- 5. Xem danh sach phieu bao hanh & lich su xu ly
SELECT id, imei, status, issue, created_at FROM tickets;
SELECT ticket_id, seq, step, actor, note, logged_at FROM history ORDER BY ticket_id, seq;

-- 6. Xem va them ma giam gia moi (F5 lai trang web se tu nhan tu SQLite)
SELECT code, discount, discount_type, active FROM coupons;

INSERT OR REPLACE INTO coupons (code, discount, discount_type, active, raw_json) VALUES
  ('SALE200', 200000, 'amount', 1, '{"code":"SALE200","discount":200000,"active":true}'),
  ('GIAM500', 500000, 'amount', 1, '{"code":"GIAM500","discount":500000,"active":true}'),
  ('SALE300', 300000, 'amount', 0, '{"code":"SALE300","discount":300000,"active":false}');