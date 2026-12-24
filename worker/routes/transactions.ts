import { Hono } from "hono";
import { adjustmentSchema, voidSchema } from "../../shared/schemas";
import { TXN_KINDS, type Attachment, type AuditRow, type Order, type Txn, type TxnDetail } from "../../shared/types";
import { audit, dayRange, FILE_SELECT, issueReceipt, now, TXN_FROM, TXN_SELECT } from "../db";
import type { App } from "../env";
import { body, fail, paged, Where } from "../http";
import { recordAdjustment } from "../services/payments";

async function getTxn(db: D1Database, id: string): Promise<Txn> {
  const txn = await db.prepare(`${TXN_SELECT} ${TXN_FROM} WHERE t.id = ?`).bind(id).first<Txn>();
  return txn ?? fail(404, "That transaction doesn't exist.");
}

export const transactions = new Hono<App>()
  .get("/", async (c) => {
    const q = c.req.query();
    const { fromUtc, toUtc } = await dayRange(c.env.DB, q.from, q.to);
    const where = new Where()
      .search(q.q, ["t.txn_no", "o.order_no", "o.customer_name", "c.name", "t.reference"])
      .oneOf("t.kind", q.kind, TXN_KINDS)
      .oneOf("t.status", q.status, ["completed", "pending", "voided"])
      .between("t.occurred_at", fromUtc, toUtc);
    if (q.method) where.add("t.payment_method_id = ?", Number(q.method));
    return c.json(await paged<Txn>(c, c.env.DB, TXN_SELECT, TXN_FROM, where, q.sort === "oldest" ? "t.occurred_at, t.seq" : "t.occurred_at DESC, t.seq DESC"));
  })

  // Payments and refunds are recorded on their order (see orders.ts). This is for money that belongs to no order.
  .post("/", async (c) => {
    const input = await body(c, adjustmentSchema);
    const customer = input.customerId ? await c.env.DB.prepare("SELECT name FROM customers WHERE id = ?").bind(input.customerId).first<{ name: string }>() : null;
    await c.env.DB.batch(recordAdjustment(c.env.DB, c.var.user, input, customer?.name ?? ""));
    return c.json({ id: input.id }, 201);
  })

  .get("/:id", async (c) => {
    const db = c.env.DB;
    const txn = await getTxn(db, c.req.param("id"));
    const [siblings, attached, history, order, receipt] = await db.batch([
      db.prepare(`${TXN_SELECT} ${TXN_FROM} WHERE t.order_id = ? ORDER BY t.occurred_at, t.seq`).bind(txn.order_id),
      db.prepare(`${FILE_SELECT} WHERE f.transaction_id = ? AND f.deleted_at IS NULL ORDER BY f.created_at`).bind(txn.id),
      db.prepare("SELECT * FROM audit_logs WHERE entity_type = 'transaction' AND entity_id = ? ORDER BY id DESC").bind(txn.id),
      db.prepare("SELECT * FROM orders WHERE id = ?").bind(txn.order_id),
      db.prepare("SELECT id FROM receipts WHERE order_id = ?").bind(txn.order_id),
    ]);
    return c.json<TxnDetail>({
      transaction: txn, siblings: txn.order_id ? (siblings.results as Txn[]) : [txn], files: attached.results as Attachment[], history: history.results as AuditRow[],
      order: (order.results[0] as Order) ?? null, order_receipt_id: (receipt.results[0] as { id: string } | undefined)?.id ?? null,
    });
  })

  /** A pending payment has arrived: only now does it count as received. */
  .post("/:id/confirm", async (c) => {
    const db = c.env.DB;
    const txn = await getTxn(db, c.req.param("id"));
    if (txn.status !== "pending") fail(409, "Only a pending payment can be confirmed.");
    const about = { orderId: txn.order_id, party: txn.customer_name ?? "", amount: txn.amount_minor };
    await db.batch([
      db.prepare("UPDATE transactions SET status = 'completed', updated_at = ? WHERE id = ?").bind(now(), txn.id),
      audit(db, c.var.user, "payment_confirmed", "transaction", txn.id, about),
      ...issueReceipt(db, c.var.user, "payment", txn.id, about),
    ]);
    return c.json({ id: txn.id });
  })

  .post("/:id/void", async (c) => {
    const { reason } = await body(c, voidSchema);
    const db = c.env.DB;
    const txn = await getTxn(db, c.req.param("id"));
    await db.batch([
      db.prepare("UPDATE transactions SET status = 'voided', void_reason = ?, updated_at = ? WHERE id = ?").bind(reason, now(), txn.id),
      // Undoing the refund that closed an order opens it again.
      db.prepare("UPDATE orders SET status = COALESCE(status_before_refund, 'completed'), updated_at = ? WHERE id = ? AND status = 'refunded' AND refunded_minor < received_minor").bind(now(), txn.order_id),
      audit(db, c.var.user, "transaction_voided", "transaction", txn.id, { orderId: txn.order_id, party: txn.customer_name ?? "", amount: txn.amount_minor, details: { reason } }),
    ]);
    return c.json({ id: txn.id });
  });
