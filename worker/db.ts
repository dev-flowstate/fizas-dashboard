import { addDays, localToUtc } from "../shared/time";
import type { AuditEvent, Settings, User } from "../shared/types";

export const now = () => new Date().toISOString();

export async function getSettings(db: D1Database): Promise<Settings> {
  const row = await db
    .prepare("SELECT business_name, business_phone, business_email, business_address, receipt_footer, currency, timezone FROM settings WHERE id = 1")
    .first<Settings>();
  return row!;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (v: string | undefined): v is string => !!v && DAY.test(v) && !Number.isNaN(Date.parse(v));

/** Local days (inclusive) -> UTC instants [from, to). */
export async function dayRange(db: D1Database, from: string | undefined, to: string | undefined) {
  if (!isDay(from) && !isDay(to)) return { fromUtc: null, toUtc: null };
  const { timezone } = await getSettings(db);
  return {
    fromUtc: isDay(from) ? localToUtc(from, timezone) : null,
    toUtc: isDay(to) ? localToUtc(addDays(to, 1), timezone) : null,
  };
}

type Entity = "order" | "transaction" | "expense" | "customer" | "receipt" | "settings";
const REF: Record<Entity, { ref: string; table: string } | null> = {
  order: { ref: "order_no", table: "orders" },
  transaction: { ref: "txn_no", table: "transactions" },
  expense: { ref: "expense_no", table: "expenses" },
  receipt: { ref: "receipt_no", table: "receipts" },
  customer: { ref: "''", table: "customers" },
  settings: null,
};

/** An audit entry, to be placed in the same batch as the change it describes. */
export function audit(
  db: D1Database, user: User, event: AuditEvent, entity: Entity, entityId: string | null,
  extra: { orderId?: string | null; party?: string; amount?: number | null; details?: unknown } = {},
): D1PreparedStatement {
  const target = REF[entity];
  const ref = target ? `COALESCE((SELECT ${target.ref} FROM ${target.table} WHERE id = ?2), '')` : "''";
  const demo = target ? `COALESCE((SELECT is_demo FROM ${target.table} WHERE id = ?2), 0)` : "0";
  return db
    .prepare(
      `INSERT INTO audit_logs (at, event, entity_type, entity_id, order_id, party, amount_minor, user_name, details, ref, is_demo)
       VALUES (?1, ?3, ?4, ?2, ?5, ?6, ?7, ?8, ?9, ${ref}, ${demo})`,
    )
    .bind(now(), entityId, event, entity, extra.orderId ?? null, extra.party ?? "", extra.amount ?? null, user.name, JSON.stringify(extra.details ?? {}));
}

/** A numbered receipt plus its audit entry. Demo status follows the record it belongs to. */
export function issueReceipt(
  db: D1Database, user: User, kind: "order" | "payment" | "refund" | "expense", subjectId: string,
  extra: { orderId?: string | null; party: string; amount: number },
): D1PreparedStatement[] {
  const [column, table] = kind === "order" ? ["order_id", "orders"] : kind === "expense" ? ["expense_id", "expenses"] : ["transaction_id", "transactions"];
  const id = crypto.randomUUID();
  return [
    db
      .prepare(
        `INSERT INTO receipts (id, seq, kind, ${column}, is_demo, created_at)
         SELECT ?1, (SELECT COALESCE(MAX(seq), 1000) + 1 FROM receipts), ?2, id, is_demo, ?3 FROM ${table} WHERE id = ?4`,
      )
      .bind(id, kind, now(), subjectId),
    audit(db, user, "receipt_generated", "receipt", id, extra),
  ];
}

export const TXN_SELECT = `SELECT t.id, t.txn_no, t.order_id, o.order_no, t.customer_id, COALESCE(o.customer_name, c.name) AS customer_name,
  t.kind, t.direction, t.amount_minor, t.status, m.name AS method, t.reference, t.notes, t.occurred_at, t.created_at, t.void_reason, t.is_demo,
  r.id AS receipt_id,
  (SELECT COUNT(*) FROM file_attachments f WHERE f.transaction_id = t.id AND f.deleted_at IS NULL) AS file_count`;
export const TXN_FROM = `FROM transactions t LEFT JOIN orders o ON o.id = t.order_id LEFT JOIN customers c ON c.id = t.customer_id
  LEFT JOIN payment_methods m ON m.id = t.payment_method_id LEFT JOIN receipts r ON r.transaction_id = t.id`;

export const ORDER_SELECT = `SELECT o.id, o.order_no, o.customer_id, o.customer_name, o.order_date, o.status, o.payment_status, o.total_minor,
  o.received_minor, o.refunded_minor, o.balance_minor, o.is_demo,
  (SELECT group_concat(name, ', ') FROM (SELECT name FROM order_items WHERE order_id = o.id ORDER BY position LIMIT 3)) AS items_summary,
  (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) AS item_count`;

export const EXPENSE_SELECT = `SELECT e.id, e.expense_no, e.name, e.description, e.category_id, k.name AS category, e.amount_minor, e.occurred_at,
  e.payment_method_id, m.name AS method, e.vendor, e.reference, e.notes, e.created_at, e.updated_at, e.deleted_at, e.is_demo, r.id AS receipt_id,
  (SELECT COUNT(*) FROM file_attachments f WHERE f.expense_id = e.id AND f.deleted_at IS NULL) AS file_count`;
export const EXPENSE_FROM = `FROM expenses e JOIN expense_categories k ON k.id = e.category_id LEFT JOIN payment_methods m ON m.id = e.payment_method_id
  LEFT JOIN receipts r ON r.expense_id = e.id`;

export const FILE_SELECT = `SELECT f.id, f.file_name, f.mime_type, f.size_bytes, f.category, f.created_at, f.order_id, f.transaction_id, f.expense_id, t.txn_no
  FROM file_attachments f LEFT JOIN transactions t ON t.id = f.transaction_id`;

export const RECEIPT_SELECT = `SELECT r.id, r.receipt_no, r.kind, r.created_at, r.is_demo,
  COALESCE(o.order_no, t.txn_no, e.expense_no) AS subject_no,
  COALESCE(o.customer_name, tor.customer_name, c.name, NULLIF(e.vendor, ''), e.name, '') AS party,
  COALESCE(o.total_minor, t.amount_minor, e.amount_minor) AS amount_minor,
  (COALESCE(t.status = 'voided', 0) OR o.deleted_at IS NOT NULL OR e.deleted_at IS NOT NULL) AS voided`;
export const RECEIPT_FROM = `FROM receipts r LEFT JOIN orders o ON o.id = r.order_id LEFT JOIN transactions t ON t.id = r.transaction_id
  LEFT JOIN orders tor ON tor.id = t.order_id LEFT JOIN customers c ON c.id = t.customer_id LEFT JOIN expenses e ON e.id = r.expense_id`;
