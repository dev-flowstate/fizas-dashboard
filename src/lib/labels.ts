import type { AuditEvent, OrderStatus, PaymentStatus, ReceiptKind, Txn, TxnKind, TxnStatus } from "../../shared/types";

export type Tone = "good" | "warn" | "bad" | "blue" | "neutral";

export const ORDER_STATUS: Record<OrderStatus, [label: string, tone: Tone]> = {
  pending: ["Pending", "warn"], processing: ["Processing", "blue"], completed: ["Completed", "good"], cancelled: ["Cancelled", "bad"], refunded: ["Refunded", "neutral"],
};
export const PAYMENT_STATUS: Record<PaymentStatus, [string, Tone]> = {
  unpaid: ["Unpaid", "bad"], partial: ["Partially paid", "warn"], paid: ["Paid", "good"], refunded: ["Refunded", "neutral"],
};
export const TXN_STATUS: Record<TxnStatus, [string, Tone]> = { completed: ["Received", "good"], pending: ["Pending", "warn"], voided: ["Voided", "neutral"] };
export const TXN_KIND: Record<TxnKind, string> = {
  payment: "Customer payment", partial_payment: "Partial payment", final_payment: "Final payment", refund: "Refund", adjustment: "Manual adjustment",
};
export const RECEIPT_KIND: Record<ReceiptKind, string> = { order: "Order receipt", payment: "Payment receipt", refund: "Refund receipt", expense: "Expense receipt" };

export const txnStatus = (t: Pick<Txn, "status" | "direction">): [string, Tone] => (t.status === "completed" && t.direction === -1 ? ["Paid out", "neutral"] : TXN_STATUS[t.status]);

export const EVENT: Record<AuditEvent, string> = {
  order_created: "Order created", order_edited: "Order edited", order_status_changed: "Order status changed", order_completed: "Order completed",
  order_cancelled: "Order cancelled", order_deleted: "Order deleted", payment_received: "Payment received", partial_payment_received: "Partial payment received",
  payment_pending: "Pending payment recorded", payment_confirmed: "Payment confirmed", transaction_voided: "Transaction voided", refund_issued: "Refund issued",
  adjustment_recorded: "Adjustment recorded", expense_recorded: "Expense recorded", expense_edited: "Expense edited", expense_deleted: "Expense deleted",
  file_uploaded: "File uploaded", file_removed: "File removed", receipt_generated: "Receipt generated", customer_edited: "Customer edited", settings_changed: "Settings changed",
};
