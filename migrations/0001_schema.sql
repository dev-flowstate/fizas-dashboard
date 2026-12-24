-- Money is always an INTEGER number of minor units (paisa). Timestamps are UTC ISO-8601 text.
-- is_demo marks sample data so it can be told apart from, and removed without touching, real records.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE login_attempts (
  id INTEGER PRIMARY KEY,
  bucket TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX idx_login_attempts ON login_attempts(bucket, at);

CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  business_name TEXT NOT NULL,
  business_phone TEXT NOT NULL DEFAULT '',
  business_email TEXT NOT NULL DEFAULT '',
  business_address TEXT NOT NULL DEFAULT '',
  receipt_footer TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'PKR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Karachi',
  updated_at TEXT NOT NULL
);

CREATE TABLE payment_methods (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE expense_categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_customers_name ON customers(name COLLATE NOCASE);
CREATE INDEX idx_customers_phone ON customers(phone);

-- customer_* columns are a snapshot, so old receipts keep the details used at the time.
-- received_minor and refunded_minor are maintained only by the triggers below.
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  order_no TEXT GENERATED ALWAYS AS ('ORD-' || seq) VIRTUAL,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  customer_email TEXT NOT NULL DEFAULT '',
  customer_address TEXT NOT NULL DEFAULT '',
  order_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','processing','completed','cancelled','refunded')),
  status_before_refund TEXT, -- where a fully refunded order returns to if that refund is voided
  notes TEXT NOT NULL DEFAULT '',
  subtotal_minor INTEGER NOT NULL CHECK (subtotal_minor >= 0),
  discount_minor INTEGER NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  charges_minor INTEGER NOT NULL DEFAULT 0 CHECK (charges_minor >= 0),
  received_minor INTEGER NOT NULL DEFAULT 0,
  refunded_minor INTEGER NOT NULL DEFAULT 0,
  total_minor INTEGER GENERATED ALWAYS AS (subtotal_minor - discount_minor + charges_minor) VIRTUAL,
  balance_minor INTEGER GENERATED ALWAYS AS (
    CASE WHEN status IN ('cancelled','refunded') THEN 0
         ELSE MAX(0, subtotal_minor - discount_minor + charges_minor - received_minor) END) VIRTUAL,
  payment_status TEXT GENERATED ALWAYS AS (
    CASE WHEN received_minor > 0 AND refunded_minor >= received_minor THEN 'refunded'
         WHEN received_minor >= subtotal_minor - discount_minor + charges_minor THEN 'paid'
         WHEN received_minor > 0 THEN 'partial'
         ELSE 'unpaid' END) VIRTUAL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  deleted_at TEXT,
  CONSTRAINT total_not_negative CHECK (subtotal_minor - discount_minor + charges_minor >= 0),
  CONSTRAINT refund_within_received CHECK (refunded_minor <= received_minor)
);
CREATE INDEX idx_orders_date ON orders(order_date);
CREATE INDEX idx_orders_customer ON orders(customer_id);
CREATE INDEX idx_orders_status ON orders(status);

CREATE TABLE order_items (
  id INTEGER PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
  line_total_minor INTEGER GENERATED ALWAYS AS (quantity * unit_price_minor) VIRTUAL
);
CREATE INDEX idx_order_items_order ON order_items(order_id);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  txn_no TEXT GENERATED ALWAYS AS ('TXN-' || seq) VIRTUAL,
  order_id TEXT REFERENCES orders(id),
  customer_id TEXT REFERENCES customers(id),
  kind TEXT NOT NULL CHECK (kind IN ('payment','partial_payment','final_payment','refund','adjustment')),
  direction INTEGER NOT NULL CHECK (direction IN (1, -1)),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  status TEXT NOT NULL CHECK (status IN ('completed','pending','voided')),
  payment_method_id INTEGER REFERENCES payment_methods(id),
  reference TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,
  void_reason TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((kind = 'adjustment') = (order_id IS NULL)),
  CHECK (kind = 'adjustment' OR direction = CASE kind WHEN 'refund' THEN -1 ELSE 1 END)
);
CREATE INDEX idx_txn_order ON transactions(order_id);
CREATE INDEX idx_txn_customer ON transactions(customer_id);
CREATE INDEX idx_txn_occurred ON transactions(occurred_at);

CREATE TABLE expenses (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  expense_no TEXT GENERATED ALWAYS AS ('EXP-' || seq) VIRTUAL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category_id INTEGER NOT NULL REFERENCES expense_categories(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  occurred_at TEXT NOT NULL,
  payment_method_id INTEGER REFERENCES payment_methods(id),
  vendor TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX idx_expenses_occurred ON expenses(occurred_at);
CREATE INDEX idx_expenses_category ON expenses(category_id);

-- A receipt is a numbered document that always points at exactly one real record.
CREATE TABLE receipts (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  receipt_no TEXT GENERATED ALWAYS AS ('RCP-' || seq) VIRTUAL,
  kind TEXT NOT NULL CHECK (kind IN ('order','payment','refund','expense')),
  order_id TEXT UNIQUE REFERENCES orders(id),
  transaction_id TEXT UNIQUE REFERENCES transactions(id),
  expense_id TEXT UNIQUE REFERENCES expenses(id),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  CHECK ((order_id IS NOT NULL) + (transaction_id IS NOT NULL) + (expense_id IS NOT NULL) = 1)
);

CREATE TABLE file_attachments (
  id TEXT PRIMARY KEY,
  r2_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('payment_proof','receipt','invoice','other')),
  order_id TEXT REFERENCES orders(id),
  transaction_id TEXT REFERENCES transactions(id),
  expense_id TEXT REFERENCES expenses(id),
  is_demo INTEGER NOT NULL DEFAULT 0,
  uploaded_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((order_id IS NOT NULL) + (transaction_id IS NOT NULL) + (expense_id IS NOT NULL) = 1)
);
CREATE INDEX idx_files_order ON file_attachments(order_id);
CREATE INDEX idx_files_txn ON file_attachments(transaction_id);
CREATE INDEX idx_files_expense ON file_attachments(expense_id);

CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  event TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  order_id TEXT,
  ref TEXT NOT NULL DEFAULT '',
  party TEXT NOT NULL DEFAULT '',
  amount_minor INTEGER,
  user_name TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}',
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_audit_at ON audit_logs(at);
CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_order ON audit_logs(order_id);

-- The one definition of revenue, used by every total and chart:
-- money actually received minus money refunded, for orders that are past "pending" and not cancelled,
-- plus manual adjustments.
CREATE VIEW revenue_events AS
SELECT t.id, t.occurred_at, t.kind, t.order_id, t.amount_minor * t.direction AS signed_minor
FROM transactions t LEFT JOIN orders o ON o.id = t.order_id
WHERE t.status = 'completed'
  AND (t.order_id IS NULL OR o.status IN ('processing','completed','refunded'));

INSERT INTO settings (id, business_name, receipt_footer, updated_at)
VALUES (1, 'Fiza,s Dashboard', 'Thank you for your order!', '2026-01-01T00:00:00.000Z');

INSERT INTO payment_methods (name) VALUES ('Cash'), ('Bank transfer'), ('JazzCash'), ('Easypaisa'), ('Card'), ('Cheque');

INSERT INTO expense_categories (name) VALUES ('Inventory'), ('Supplies'), ('Shipping'), ('Packaging'), ('Marketing'),
  ('Advertising'), ('Rent'), ('Utilities'), ('Salaries'), ('Transportation'), ('Software'), ('Miscellaneous');
