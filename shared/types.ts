import type { Bucket } from "./time";

export const ORDER_STATUSES = ["pending", "processing", "completed", "cancelled", "refunded"] as const;
export const PAYMENT_STATUSES = ["unpaid", "partial", "paid", "refunded"] as const;
export const TXN_KINDS = ["payment", "partial_payment", "final_payment", "refund", "adjustment"] as const;
export const RECEIPT_KINDS = ["order", "payment", "refund", "expense"] as const;
export const AUDIT_EVENTS = [
  "order_created", "order_edited", "order_status_changed", "order_completed", "order_cancelled", "order_deleted",
  "payment_received", "partial_payment_received", "payment_pending", "payment_confirmed", "transaction_voided",
  "refund_issued", "adjustment_recorded", "expense_recorded", "expense_edited", "expense_deleted",
  "file_uploaded", "file_removed", "receipt_generated", "customer_edited", "settings_changed",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type TxnKind = (typeof TXN_KINDS)[number];
export type TxnStatus = "completed" | "pending" | "voided";
export type ReceiptKind = (typeof RECEIPT_KINDS)[number];
export type AuditEvent = (typeof AUDIT_EVENTS)[number];
export type FileCategory = "payment_proof" | "receipt" | "invoice" | "other";

export type User = { id: string; name: string; email: string };
export type Settings = {
  business_name: string; business_phone: string; business_email: string; business_address: string;
  receipt_footer: string; currency: string; timezone: string;
};
export type Option = { id: number; name: string; is_active: number };
export type Session = { user: User | null; needsSetup: boolean };
export type Bootstrap = {
  settings: Settings; methods: Option[]; categories: Option[]; storageEnabled: boolean; hasDemo: boolean; isEmpty: boolean;
};

export type Page<T> = { rows: T[]; total: number; page: number; pageSize: number };

export type OrderItem = { name: string; description: string; quantity: number; unit_price_minor: number; line_total_minor: number };
export type OrderRow = {
  id: string; order_no: string; customer_id: string; customer_name: string; items_summary: string; item_count: number;
  order_date: string; status: OrderStatus; payment_status: PaymentStatus;
  total_minor: number; received_minor: number; refunded_minor: number; balance_minor: number; is_demo: number;
};
export type Order = Omit<OrderRow, "items_summary" | "item_count"> & {
  customer_phone: string; customer_email: string; customer_address: string; notes: string;
  subtotal_minor: number; discount_minor: number; charges_minor: number;
  created_at: string; updated_at: string; completed_at: string | null;
};
export type Txn = {
  id: string; txn_no: string; order_id: string | null; order_no: string | null; customer_id: string | null; customer_name: string | null;
  kind: TxnKind; direction: 1 | -1; amount_minor: number; status: TxnStatus; method: string | null; reference: string; notes: string;
  occurred_at: string; created_at: string; void_reason: string; is_demo: number; receipt_id: string | null; file_count: number;
};
export type Expense = {
  id: string; expense_no: string; name: string; description: string; category_id: number; category: string; amount_minor: number;
  occurred_at: string; payment_method_id: number | null; method: string | null; vendor: string; reference: string; notes: string;
  created_at: string; updated_at: string; deleted_at: string | null; is_demo: number; receipt_id: string | null; file_count: number;
};
export type Attachment = {
  id: string; file_name: string; mime_type: string; size_bytes: number; category: FileCategory; created_at: string;
  order_id: string | null; transaction_id: string | null; expense_id: string | null; txn_no: string | null;
};
export type AuditRow = {
  id: number; at: string; event: AuditEvent; entity_type: "order" | "transaction" | "expense" | "customer" | "receipt" | "settings";
  entity_id: string | null; order_id: string | null; ref: string; party: string; amount_minor: number | null; user_name: string; details: string; is_demo: number;
};
export type Customer = {
  id: string; name: string; phone: string; email: string; address: string; created_at: string; is_demo: number;
  order_count: number; spent_minor: number; outstanding_minor: number; first_order: string | null; last_order: string | null;
};
export type ReceiptRow = {
  id: string; receipt_no: string; kind: ReceiptKind; created_at: string; subject_no: string; party: string; amount_minor: number; voided: number; is_demo: number;
};

/** Everything needed to draw, print or export a receipt. */
export type ReceiptDoc = {
  receipt: { id: string; receipt_no: string; kind: ReceiptKind; created_at: string };
  order: Order | null;
  items: OrderItem[];
  transaction: Txn | null;
  /** Payments on the order before this transaction, and what was still owed after it. */
  paidBefore: number;
  balanceAfter: number;
  expense: Expense | null;
  payments: Txn[];
};

export type OrderDetail = { order: Order; items: OrderItem[]; transactions: Txn[]; files: Attachment[]; history: AuditRow[]; receipt_id: string };
export type TxnDetail = { transaction: Txn; siblings: Txn[]; files: Attachment[]; history: AuditRow[]; order_receipt_id: string | null; order: Order | null };
export type ExpenseDetail = { expense: Expense; files: Attachment[]; history: AuditRow[] };
export type CustomerDetail = { customer: Customer; orders: OrderRow[]; transactions: Txn[]; receipts: ReceiptRow[] };

export type Totals = {
  revenue: number; received: number; refunds: number; adjustments: number; expenses: number; profit: number;
  orders: number; aov: number; byStatus: Record<OrderStatus, number>;
};
export type SeriesPoint = { key: string; revenue: number; expenses: number; profit: number };
export type Analytics = {
  from: string; to: string; bucket: Bucket;
  totals: Totals; previous: Totals | null;
  series: SeriesPoint[];
  categories: { name: string; amount: number; count: number }[];
  topExpenses: { id: string; name: string; vendor: string; category: string; amount_minor: number; occurred_at: string }[];
  topItems: { name: string; quantity: number; orders: number; amount: number }[];
  /** Position right now, regardless of the date range. */
  now: { outstanding: number; deposits: number; heldOnCancelled: number; pendingPayments: number; pendingOrders: number };
};
