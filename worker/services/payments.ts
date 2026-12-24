import type { z } from "zod";
import type { adjustmentSchema, paymentSchema, refundSchema } from "../../shared/schemas";
import type { AuditEvent, TxnKind, User } from "../../shared/types";
import { audit, issueReceipt, now } from "../db";

type Payment = z.output<typeof paymentSchema>;
type Refund = z.output<typeof refundSchema>;
type Adjustment = z.output<typeof adjustmentSchema>;
type OrderRef = { id: string; customer_name: string; balance: number; received: number };

function insertTxn(db: D1Database, user: User, input: Refund, t: { kind: TxnKind; direction: 1 | -1; status: "completed" | "pending"; orderId: string | null; customerId: string | null }) {
  const at = now();
  return db
    .prepare(
      `INSERT INTO transactions (id, seq, order_id, customer_id, kind, direction, amount_minor, status, payment_method_id, reference, notes, occurred_at, is_demo, created_by, created_at, updated_at)
       VALUES (?1, (SELECT COALESCE(MAX(seq), 1000) + 1 FROM transactions), ?2, COALESCE((SELECT customer_id FROM orders WHERE id = ?2), ?3), ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11,
               COALESCE((SELECT is_demo FROM orders WHERE id = ?2), 0), ?12, ?13, ?13)`,
    )
    .bind(input.id, t.orderId, t.customerId, t.kind, t.direction, input.amount, t.status, input.methodId, input.reference, input.notes, input.occurredAt, user.id, at);
}

export function paymentKind(amount: number, order: { balance: number; received: number }): TxnKind {
  if (amount < order.balance) return "partial_payment";
  return order.received > 0 ? "final_payment" : "payment";
}

/** Statements that record a payment. Triggers update the order balance and reject anything above it, in the same batch. */
export function recordPayment(db: D1Database, user: User, order: OrderRef, input: Payment): D1PreparedStatement[] {
  const kind = paymentKind(input.amount, order);
  const about = { orderId: order.id, party: order.customer_name, amount: input.amount };
  const event: AuditEvent = input.status === "pending" ? "payment_pending" : kind === "partial_payment" ? "partial_payment_received" : "payment_received";
  return [
    insertTxn(db, user, input, { kind, direction: 1, status: input.status, orderId: order.id, customerId: null }),
    audit(db, user, event, "transaction", input.id, about),
    ...(input.status === "completed" ? issueReceipt(db, user, "payment", input.id, about) : []),
  ];
}

export function recordRefund(db: D1Database, user: User, order: OrderRef, input: Refund): D1PreparedStatement[] {
  const about = { orderId: order.id, party: order.customer_name, amount: input.amount };
  return [
    insertTxn(db, user, input, { kind: "refund", direction: -1, status: "completed", orderId: order.id, customerId: null }),
    // Once everything has been given back the order itself becomes "refunded".
    db.prepare("UPDATE orders SET status_before_refund = status, status = 'refunded', updated_at = ? WHERE id = ? AND refunded_minor >= received_minor AND status NOT IN ('cancelled','refunded')").bind(now(), order.id),
    audit(db, user, "refund_issued", "transaction", input.id, about),
    ...issueReceipt(db, user, "refund", input.id, about),
  ];
}

export function recordAdjustment(db: D1Database, user: User, input: Adjustment, party: string): D1PreparedStatement[] {
  const about = { party, amount: input.amount, details: { direction: input.direction === 1 ? "Money in" : "Money out" } };
  return [
    insertTxn(db, user, input, { kind: "adjustment", direction: input.direction, status: "completed", orderId: null, customerId: input.customerId }),
    audit(db, user, "adjustment_recorded", "transaction", input.id, about),
    ...issueReceipt(db, user, input.direction === 1 ? "payment" : "refund", input.id, about),
  ];
}
