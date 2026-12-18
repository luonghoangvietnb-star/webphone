#!/usr/bin/env python3
"""
TechMobile Local Server + SQLite Bridge (ho tro chay song song nhieu tai khoan)
Chay: python run.py       (mac dinh: http://127.0.0.1:8000)
Doi cong: python run.py 8080
"""

import hashlib
import json
import os
import sqlite3
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("TECHMOBILE_DB", os.path.join(BASE_DIR, "TechMobile.sqlite"))
DEFAULT_PORT = 8000
DB_LOCK = threading.Lock()

SYNCED_KEYS = ("users", "tm_products", "tm_imeis", "tm_orders", "tm_warranties", "tm_coupons")
MAX_BODY_BYTES = 10 * 1024 * 1024  # 10 MB


def get_conn(db_path=None):
    db_path = db_path or DB_PATH
    conn = sqlite3.connect(db_path, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


def hash_password(raw_pw):
    if not raw_pw:
        return ""
    return hashlib.sha256(str(raw_pw).encode("utf-8")).hexdigest()


def clean_fk(val):
    if val is None:
        return None
    s = str(val).strip()
    return s if s else None


def _get_meta_int(conn, key, default=0):
    row = conn.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
    if not row:
        return default
    try:
        return int(row["value"])
    except (TypeError, ValueError):
        return default


def init_db(db_path=None):
    db_path = db_path or DB_PATH
    with DB_LOCK:
        conn = get_conn(db_path)
        try:
            conn.executescript("""
                CREATE TABLE IF NOT EXISTS meta (
                    key   TEXT PRIMARY KEY,
                    value TEXT
                );

                CREATE TABLE IF NOT EXISTS accounts (
                    username      TEXT PRIMARY KEY,
                    email         TEXT,
                    role          TEXT NOT NULL DEFAULT 'customer',
                    password_hash TEXT,
                    raw_json      TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS products (
                    id       TEXT PRIMARY KEY,
                    name     TEXT NOT NULL,
                    brand    TEXT,
                    price    INTEGER NOT NULL DEFAULT 0,
                    msrp     INTEGER,
                    status   TEXT DEFAULT 'Đang bán',
                    raw_json TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS devices (
                    imei         TEXT PRIMARY KEY,
                    product_id   TEXT REFERENCES products(id) ON DELETE SET NULL,
                    product_name TEXT,
                    supplier     TEXT,
                    cost         INTEGER,
                    status       TEXT NOT NULL DEFAULT 'available',
                    order_id     TEXT,
                    warranty_end TEXT,
                    raw_json     TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS coupons (
                    code          TEXT PRIMARY KEY,
                    discount      INTEGER NOT NULL DEFAULT 0,
                    discount_type TEXT NOT NULL DEFAULT 'amount',
                    active        INTEGER NOT NULL DEFAULT 1,
                    raw_json      TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS orders (
                    id              TEXT PRIMARY KEY,
                    username        TEXT REFERENCES accounts(username) ON DELETE SET NULL,
                    status          TEXT NOT NULL,
                    method          TEXT,
                    payment         TEXT,
                    created_at      TEXT,
                    total           INTEGER NOT NULL DEFAULT 0,
                    receiver        TEXT,
                    phone           TEXT,
                    address         TEXT,
                    coupon_code     TEXT REFERENCES coupons(code) ON DELETE SET NULL,
                    coupon_discount INTEGER NOT NULL DEFAULT 0,
                    raw_json        TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS items (
                    order_id   TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
                    line       INTEGER NOT NULL,
                    product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
                    imei       TEXT REFERENCES devices(imei) ON DELETE SET NULL,
                    name       TEXT,
                    price      INTEGER NOT NULL DEFAULT 0,
                    raw_json   TEXT NOT NULL,
                    PRIMARY KEY (order_id, line)
                );

                CREATE TABLE IF NOT EXISTS tickets (
                    id            TEXT PRIMARY KEY,
                    imei          TEXT NOT NULL REFERENCES devices(imei) ON DELETE CASCADE,
                    order_id      TEXT REFERENCES orders(id) ON DELETE SET NULL,
                    product_name  TEXT,
                    customer_name TEXT,
                    issue         TEXT NOT NULL,
                    status        TEXT NOT NULL,
                    created_at    TEXT,
                    updated_at    TEXT,
                    raw_json      TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS history (
                    ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
                    seq       INTEGER NOT NULL,
                    step      TEXT NOT NULL,
                    note      TEXT,
                    actor     TEXT,
                    logged_at TEXT,
                    PRIMARY KEY (ticket_id, seq)
                );

                -- View 1: Doanh thu & loi nhuan gop cac don da giao / hoan thanh
                DROP VIEW IF EXISTS sales;
                CREATE VIEW sales AS
                SELECT
                    o.id AS order_id,
                    o.created_at,
                    o.username,
                    o.method,
                    o.payment,
                    o.status,
                    o.total AS revenue,
                    COUNT(i.line) AS item_count,
                    SUM(CASE WHEN d.cost IS NOT NULL THEN d.cost ELSE 0 END) AS known_cost,
                    SUM(CASE WHEN d.cost IS NULL THEN 1 ELSE 0 END) AS missing_cost_count,
                    CASE
                        WHEN SUM(CASE WHEN d.cost IS NULL THEN 1 ELSE 0 END) = 0
                        THEN o.total - SUM(COALESCE(d.cost, 0))
                        ELSE NULL
                    END AS gross_profit
                FROM orders o
                LEFT JOIN items i ON i.order_id = o.id
                LEFT JOIN devices d ON d.imei = i.imei
                WHERE o.status IN ('Đã giao hàng', 'Hoàn thành', 'delivered', 'completed')
                GROUP BY o.id;

                -- View 2: Tong hop ton kho theo mau san pham
                DROP VIEW IF EXISTS inventory_summary;
                CREATE VIEW inventory_summary AS
                SELECT
                    p.id AS product_id,
                    p.name AS product_name,
                    p.status AS sale_status,
                    COUNT(d.imei) AS total_devices,
                    SUM(CASE WHEN d.status = 'available' THEN 1 ELSE 0 END) AS available,
                    SUM(CASE WHEN d.status IN ('allocated', 'shipping') THEN 1 ELSE 0 END) AS processing,
                    SUM(CASE WHEN d.status = 'sold' THEN 1 ELSE 0 END) AS sold,
                    SUM(CASE WHEN d.status = 'warranty' THEN 1 ELSE 0 END) AS warranty,
                    SUM(CASE WHEN d.status IN ('return_pending', 'quarantine') THEN 1 ELSE 0 END) AS return_or_quarantine
                FROM products p
                LEFT JOIN devices d ON d.product_id = p.id
                GROUP BY p.id;
            """)

            if conn.execute("SELECT COUNT(*) FROM coupons").fetchone()[0] == 0:
                sale100 = {"code": "SALE100", "discount": 100000, "active": True}
                conn.execute(
                    "INSERT INTO coupons (code, discount, discount_type, active, raw_json) VALUES (?, ?, ?, ?, ?)",
                    ("SALE100", 100000, "amount", 1, json.dumps(sale100, ensure_ascii=False)),
                )

            conn.execute("INSERT OR IGNORE INTO meta (key, value) VALUES ('initialized', '0')")
            conn.execute("INSERT OR IGNORE INTO meta (key, value) VALUES ('version', '0')")
            conn.commit()
        finally:
            conn.close()


def read_version(db_path=None):
    db_path = db_path or DB_PATH
    with DB_LOCK:
        conn = get_conn(db_path)
        try:
            row = conn.execute("SELECT value FROM meta WHERE key = 'initialized'").fetchone()
            initialized = bool(row and row["value"] == "1")
            return {"initialized": initialized, "version": _get_meta_int(conn, "version", 0)}
        finally:
            conn.close()


def read_all_data(db_path=None):
    db_path = db_path or DB_PATH
    with DB_LOCK:
        conn = get_conn(db_path)
        try:
            row = conn.execute("SELECT value FROM meta WHERE key = 'initialized'").fetchone()
            initialized = bool(row and row["value"] == "1")
            data = {
                "initialized": initialized,
                "version": _get_meta_int(conn, "version", 0),
                "tm_coupons": [
                    json.loads(r["raw_json"])
                    for r in conn.execute("SELECT raw_json FROM coupons ORDER BY code").fetchall()
                ],
            }
            if initialized:
                data["users"] = [
                    json.loads(r["raw_json"])
                    for r in conn.execute("SELECT raw_json FROM accounts ORDER BY rowid").fetchall()
                ]
                data["tm_products"] = [
                    json.loads(r["raw_json"])
                    for r in conn.execute("SELECT raw_json FROM products ORDER BY rowid").fetchall()
                ]
                data["tm_imeis"] = [
                    json.loads(r["raw_json"])
                    for r in conn.execute("SELECT raw_json FROM devices ORDER BY rowid").fetchall()
                ]
                data["tm_orders"] = [
                    json.loads(r["raw_json"])
                    for r in conn.execute("SELECT raw_json FROM orders ORDER BY rowid").fetchall()
                ]
                data["tm_warranties"] = [
                    json.loads(r["raw_json"])
                    for r in conn.execute("SELECT raw_json FROM tickets ORDER BY rowid").fetchall()
                ]
            return data
        finally:
            conn.close()


def _delete_absent(conn, table, pk_col, keep_ids, known_ids=None, upper_pk=False):
    """
    Neu co known_ids (tu db-sync.js): chi xoa ban ghi ma tab nay DA biet truoc do
    nhung gio khong con trong keep_ids -> KHONG bao gio xoa nham don hang / du lieu
    vua duoc tao o mot tab / tai khoan khac.
    Neu khong co known_ids (goi API kieu cu): dong bo thay the toan bo bang.
    """
    if upper_pk:
        keep_set = {str(x).strip().upper() for x in keep_ids}
    else:
        keep_set = {str(x).strip() for x in keep_ids}

    if known_ids is not None:
        if upper_pk:
            to_delete = [str(x).strip().upper() for x in known_ids if str(x).strip() and str(x).strip().upper() not in keep_set]
        else:
            to_delete = [str(x).strip() for x in known_ids if str(x).strip() and str(x).strip() not in keep_set]
        if to_delete:
            placeholders = ",".join("?" for _ in to_delete)
            conn.execute(f"DELETE FROM {table} WHERE {pk_col} IN ({placeholders})", to_delete)
        return

    if keep_set:
        keep_list = list(keep_set)
        placeholders = ",".join("?" for _ in keep_list)
        conn.execute(f"DELETE FROM {table} WHERE {pk_col} NOT IN ({placeholders})", keep_list)
    else:
        conn.execute(f"DELETE FROM {table}")


def _extract_known(known_map, key):
    if not isinstance(known_map, dict) or key not in known_map:
        return None
    val = known_map[key]
    return val if isinstance(val, list) else None


def sync_data(payload, db_path=None, known_ids=None, base_version=None, only_if_uninitialized=False):
    db_path = db_path or DB_PATH
    if not isinstance(payload, dict):
        raise ValueError("Payload phai la JSON object")

    with DB_LOCK:
        conn = get_conn(db_path)
        try:
            conn.execute("BEGIN IMMEDIATE")

            cur_init_row = conn.execute("SELECT value FROM meta WHERE key = 'initialized'").fetchone()
            cur_initialized = bool(cur_init_row and cur_init_row["value"] == "1")
            cur_version = _get_meta_int(conn, "version", 0)

            if only_if_uninitialized and cur_initialized:
                conn.rollback()
                return {
                    "ok": True,
                    "skipped": True,
                    "db": os.path.basename(db_path),
                    "version": cur_version,
                    "merged_remote_changes": True,
                }

            had_remote_changes = False
            if base_version is not None:
                try:
                    had_remote_changes = int(base_version) < cur_version
                except (TypeError, ValueError):
                    had_remote_changes = False

            # 1. accounts (UPSERT + xoa an toan theo known_ids)
            if "users" in payload and isinstance(payload["users"], list):
                keep_users = []
                seen = set()
                for u in payload["users"]:
                    if not isinstance(u, dict) or not u.get("username"):
                        continue
                    uname = str(u["username"]).strip()
                    if not uname or uname in seen:
                        continue
                    seen.add(uname)
                    keep_users.append(uname)
                    conn.execute(
                        """INSERT INTO accounts (username, email, role, password_hash, raw_json)
                           VALUES (?, ?, ?, ?, ?)
                           ON CONFLICT(username) DO UPDATE SET
                               email = excluded.email,
                               role = excluded.role,
                               password_hash = excluded.password_hash,
                               raw_json = excluded.raw_json""",
                        (
                            uname,
                            u.get("email"),
                            u.get("role") or "customer",
                            hash_password(u.get("password")),
                            json.dumps(u, ensure_ascii=False),
                        ),
                    )
                _delete_absent(conn, "accounts", "username", keep_users, _extract_known(known_ids, "users"))

            # 2. products
            if "tm_products" in payload and isinstance(payload["tm_products"], list):
                keep_products = []
                seen = set()
                for p in payload["tm_products"]:
                    if not isinstance(p, dict) or p.get("id") is None:
                        continue
                    pid = str(p["id"]).strip()
                    if not pid or pid in seen:
                        continue
                    seen.add(pid)
                    keep_products.append(pid)
                    msrp_val = p.get("msrp")
                    conn.execute(
                        """INSERT INTO products (id, name, brand, price, msrp, status, raw_json)
                           VALUES (?, ?, ?, ?, ?, ?, ?)
                           ON CONFLICT(id) DO UPDATE SET
                               name = excluded.name,
                               brand = excluded.brand,
                               price = excluded.price,
                               msrp = excluded.msrp,
                               status = excluded.status,
                               raw_json = excluded.raw_json""",
                        (
                            pid,
                            p.get("name") or "",
                            p.get("brand"),
                            int(round(float(p.get("price") or 0))),
                            int(round(float(msrp_val))) if msrp_val not in (None, "") else None,
                            p.get("status") or "Đang bán",
                            json.dumps(p, ensure_ascii=False),
                        ),
                    )
                _delete_absent(conn, "products", "id", keep_products, _extract_known(known_ids, "tm_products"))

            valid_products = {r[0] for r in conn.execute("SELECT id FROM products").fetchall()}
            valid_accounts = {r[0] for r in conn.execute("SELECT username FROM accounts").fetchall()}

            # 3. coupons
            if "tm_coupons" in payload and isinstance(payload["tm_coupons"], list):
                keep_codes = []
                seen = set()
                for c in payload["tm_coupons"]:
                    if not isinstance(c, dict) or not c.get("code"):
                        continue
                    code = str(c["code"]).strip().upper()
                    if not code or code in seen:
                        continue
                    seen.add(code)
                    keep_codes.append(code)
                    norm = dict(c)
                    norm["code"] = code
                    if "active" in norm:
                        is_active = 1 if norm["active"] else 0
                    else:
                        is_active = 1 if str(norm.get("status", "active")).lower() == "active" else 0
                    norm["active"] = bool(is_active)
                    conn.execute(
                        """INSERT INTO coupons (code, discount, discount_type, active, raw_json)
                           VALUES (?, ?, ?, ?, ?)
                           ON CONFLICT(code) DO UPDATE SET
                               discount = excluded.discount,
                               discount_type = excluded.discount_type,
                               active = excluded.active,
                               raw_json = excluded.raw_json""",
                        (
                            code,
                            int(round(float(norm.get("discount") or 0))),
                            norm.get("discountType") or norm.get("discount_type") or "amount",
                            is_active,
                            json.dumps(norm, ensure_ascii=False),
                        ),
                    )
                _delete_absent(
                    conn, "coupons", "code", keep_codes, _extract_known(known_ids, "tm_coupons"), upper_pk=True
                )

            valid_coupons = {r[0] for r in conn.execute("SELECT code FROM coupons").fetchall()}

            # 4. devices
            if "tm_imeis" in payload and isinstance(payload["tm_imeis"], list):
                keep_imeis = []
                seen = set()
                for d in payload["tm_imeis"]:
                    if not isinstance(d, dict) or not d.get("imei"):
                        continue
                    imei = str(d["imei"]).strip()
                    if not imei or imei in seen:
                        continue
                    seen.add(imei)
                    keep_imeis.append(imei)
                    pid = clean_fk(d.get("productId"))
                    if pid not in valid_products:
                        pid = None
                    cost_val = d.get("cost")
                    cost_int = int(round(float(cost_val))) if cost_val not in (None, "") else None
                    conn.execute(
                        """INSERT INTO devices
                           (imei, product_id, product_name, supplier, cost, status, order_id, warranty_end, raw_json)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                           ON CONFLICT(imei) DO UPDATE SET
                               product_id = excluded.product_id,
                               product_name = excluded.product_name,
                               supplier = excluded.supplier,
                               cost = excluded.cost,
                               status = excluded.status,
                               order_id = excluded.order_id,
                               warranty_end = excluded.warranty_end,
                               raw_json = excluded.raw_json""",
                        (
                            imei,
                            pid,
                            d.get("productName"),
                            d.get("supplier"),
                            cost_int,
                            d.get("status") or "available",
                            clean_fk(d.get("orderId")),
                            clean_fk(d.get("warrantyEnd")),
                            json.dumps(d, ensure_ascii=False),
                        ),
                    )
                _delete_absent(conn, "devices", "imei", keep_imeis, _extract_known(known_ids, "tm_imeis"))

            valid_devices = {r[0] for r in conn.execute("SELECT imei FROM devices").fetchall()}

            # 5. orders + items
            if "tm_orders" in payload and isinstance(payload["tm_orders"], list):
                keep_orders = []
                seen = set()
                for o in payload["tm_orders"]:
                    if not isinstance(o, dict) or not o.get("id"):
                        continue
                    oid = str(o["id"]).strip()
                    if not oid or oid in seen:
                        continue
                    seen.add(oid)
                    keep_orders.append(oid)
                    uname = clean_fk(o.get("username"))
                    if uname not in valid_accounts:
                        uname = None
                    coupon_code = clean_fk(o.get("couponCode") or o.get("coupon_code"))
                    if coupon_code:
                        coupon_code = coupon_code.upper()
                    if coupon_code not in valid_coupons:
                        coupon_code = None

                    conn.execute(
                        """INSERT INTO orders
                           (id, username, status, method, payment, created_at, total,
                            receiver, phone, address, coupon_code, coupon_discount, raw_json)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                           ON CONFLICT(id) DO UPDATE SET
                               username = excluded.username,
                               status = excluded.status,
                               method = excluded.method,
                               payment = excluded.payment,
                               created_at = excluded.created_at,
                               total = excluded.total,
                               receiver = excluded.receiver,
                               phone = excluded.phone,
                               address = excluded.address,
                               coupon_code = excluded.coupon_code,
                               coupon_discount = excluded.coupon_discount,
                               raw_json = excluded.raw_json""",
                        (
                            oid,
                            uname,
                            o.get("status") or "Chờ xác nhận",
                            o.get("paymentMethod") or o.get("method"),
                            o.get("paymentStatus") or o.get("payment"),
                            o.get("createdAt") or o.get("created_at"),
                            int(round(float(o.get("total") or 0))),
                            o.get("receiver"),
                            o.get("phone"),
                            o.get("address"),
                            coupon_code,
                            int(round(float(o.get("couponDiscount") or 0))),
                            json.dumps(o, ensure_ascii=False),
                        ),
                    )
                    conn.execute("DELETE FROM items WHERE order_id = ?", (oid,))
                    for idx, it in enumerate(o.get("items") or [], start=1):
                        if not isinstance(it, dict):
                            continue
                        it_pid = clean_fk(it.get("productId"))
                        if it_pid not in valid_products:
                            it_pid = None
                        it_imei = clean_fk(it.get("imei"))
                        if it_imei not in valid_devices:
                            it_imei = None
                        conn.execute(
                            """INSERT INTO items (order_id, line, product_id, imei, name, price, raw_json)
                               VALUES (?, ?, ?, ?, ?, ?, ?)""",
                            (
                                oid,
                                idx,
                                it_pid,
                                it_imei,
                                it.get("name"),
                                int(round(float(it.get("price") or 0))),
                                json.dumps(it, ensure_ascii=False),
                            ),
                        )
                _delete_absent(conn, "orders", "id", keep_orders, _extract_known(known_ids, "tm_orders"))

            valid_orders = {r[0] for r in conn.execute("SELECT id FROM orders").fetchall()}

            # 6. tickets + history
            if "tm_warranties" in payload and isinstance(payload["tm_warranties"], list):
                keep_tickets = []
                seen = set()
                for w in payload["tm_warranties"]:
                    if not isinstance(w, dict) or not w.get("id"):
                        continue
                    tid = str(w["id"]).strip()
                    imei = clean_fk(w.get("imei"))
                    if not tid or tid in seen or imei not in valid_devices:
                        continue
                    seen.add(tid)
                    keep_tickets.append(tid)
                    oid = clean_fk(w.get("orderId"))
                    if oid not in valid_orders:
                        oid = None
                    conn.execute(
                        """INSERT INTO tickets
                           (id, imei, order_id, product_name, customer_name, issue, status, created_at, updated_at, raw_json)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                           ON CONFLICT(id) DO UPDATE SET
                               imei = excluded.imei,
                               order_id = excluded.order_id,
                               product_name = excluded.product_name,
                               customer_name = excluded.customer_name,
                               issue = excluded.issue,
                               status = excluded.status,
                               created_at = excluded.created_at,
                               updated_at = excluded.updated_at,
                               raw_json = excluded.raw_json""",
                        (
                            tid,
                            imei,
                            oid,
                            w.get("productName"),
                            w.get("customerName"),
                            w.get("issueDesc") or w.get("issue") or "",
                            w.get("status") or "Tiếp nhận",
                            w.get("createdAt"),
                            w.get("updatedAt"),
                            json.dumps(w, ensure_ascii=False),
                        ),
                    )
                    conn.execute("DELETE FROM history WHERE ticket_id = ?", (tid,))
                    for seq, h in enumerate(w.get("history") or [], start=1):
                        if not isinstance(h, dict):
                            continue
                        conn.execute(
                            """INSERT INTO history (ticket_id, seq, step, note, actor, logged_at)
                               VALUES (?, ?, ?, ?, ?, ?)""",
                            (
                                tid,
                                seq,
                                h.get("step") or "",
                                h.get("note") or "",
                                h.get("by") or h.get("actor"),
                                h.get("at") or h.get("logged_at"),
                            ),
                        )
                _delete_absent(conn, "tickets", "id", keep_tickets, _extract_known(known_ids, "tm_warranties"))

            if any(k in payload for k in ("users", "tm_products", "tm_imeis", "tm_orders", "tm_warranties")):
                conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('initialized', '1')")

            new_version = cur_version
            if payload:
                new_version = cur_version + 1
                conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('version', ?)", (str(new_version),))

            fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
            if fk_errors:
                raise ValueError(f"Vi pham khoa ngoai SQLite: {[dict(r) for r in fk_errors]}")

            conn.commit()
            return {
                "ok": True,
                "db": os.path.basename(db_path),
                "version": new_version,
                "merged_remote_changes": had_remote_changes,
            }
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


class TechMobileHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def log_message(self, fmt, *args):
        if args and isinstance(args[0], str) and "/api/version" in args[0]:
            return
        super().log_message(fmt, *args)

    def end_headers(self):
        if urlparse(self.path).path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/version":
            try:
                self._send_json(200, read_version())
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if parsed.path == "/api/data":
            try:
                self._send_json(200, read_all_data())
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if parsed.path == "/api/export-sqlite":
            with DB_LOCK:
                conn = get_conn()
                try:
                    conn.execute("PRAGMA wal_checkpoint(FULL);")
                finally:
                    conn.close()
                with open(DB_PATH, "rb") as f:
                    raw = f.read()
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Disposition", 'attachment; filename="TechMobile.sqlite"')
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return

        return super().do_GET()

    def do_POST(self):
        if urlparse(self.path).path != "/api/sync":
            self._send_json(404, {"ok": False, "error": "Khong tim thay API"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_BODY_BYTES:
                self._send_json(400, {"ok": False, "error": "Kich thuoc du lieu khong hop le"})
                return
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(body, dict):
                raise ValueError("Payload phai la JSON object")

            if "data" in body and isinstance(body["data"], dict):
                raw_data = body["data"]
                known_ids = body.get("known_ids")
                base_version = body.get("base_version")
                only_if_uninit = bool(body.get("only_if_uninitialized"))
            else:
                raw_data = body
                known_ids = None
                base_version = None
                only_if_uninit = False

            filtered = {k: v for k, v in raw_data.items() if k in SYNCED_KEYS}
            self._send_json(
                200,
                sync_data(
                    filtered,
                    known_ids=known_ids,
                    base_version=base_version,
                    only_if_uninitialized=only_if_uninit,
                ),
            )
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PORT
    init_db()
    server = ThreadingHTTPServer(("127.0.0.1", port), TechMobileHandler)
    url = f"http://127.0.0.1:{port}/index.html"
    print(f"TechMobile dang chay tai: {url}")
    print(f"Co so du lieu SQLite: {DB_PATH}")
    print("Ho tro chay song song nhieu tai khoan (tach phien theo tung tab / cua so).")
    print("Nhan Ctrl+C de dung server.")

    if os.environ.get("NO_BROWSER") != "1":
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nDa dung TechMobile server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()