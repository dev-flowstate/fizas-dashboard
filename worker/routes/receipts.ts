import { Hono } from "hono";
import { RECEIPT_KINDS, type Expense, type Order, type OrderItem, type ReceiptDoc, type ReceiptRow, type Txn } from "../../shared/types";
import { dayRange, EXPENSE_FROM, EXPENSE_SELECT, RECEIPT_FROM, RECEIPT_SELECT, TXN_FROM, TXN_SELECT } from "../db";
import type { App } from "../env";
import { fail, paged, Where } from "../http";
import { itemsOf } from "./orders";

type Link = ReceiptDoc["receipt"] & { order_id: string | null; transaction_id: string | null; expense_id: string | null };

export const receipts = new Hono<App>()
  .get("/", async (c) => {
    const q = c.req.query();
    const { fromUtc, toUtc } = await dayRange(c.env.DB, q.from, q.to);
    const where = new Where()
      .search(q.q, ["r.receipt_no", "o.order_no", "t.txn_no", "e.expense_no", "tor.order_no", "o.customer_name", "tor.customer_name", "c.name", "e.vendor", "e.name"])
      .oneOf("r.kind", q.kind, RECEIPT_KINDS)
      .between("r.created_at", fromUtc, toUtc);
    return c.json(await paged<ReceiptRow>(c, c.env.DB, RECEIPT_SELECT, RECEIPT_FROM, where, "r.created_at DESC, r.seq DESC"));
  })

  .get("/:id", async (c) => {
    const db = c.env.DB;
    const link = await db.prepare("SELECT id, receipt_no, kind, created_at, order_id, transaction_id, expense_id FROM receipts WHERE id = ?").bind(c.req.param("id")).first<Link>();
    if (!link) fail(404, "That receipt doesn't exist.");
    const receipt = { id: link.id, receipt_no: link.receipt_no, kind: link.kind, created_at: link.created_at };
    const doc: ReceiptDoc = { receipt, order: null, items: [], transaction: null, paidBefore: 0, balanceAfter: 0, expense: null, payments: [] };

    if (link.expense_id) {
      doc.expense = await db.prepare(`${EXPENSE_SELECT} ${EXPENSE_FROM} WHERE e.id = ?`).bind(link.expense_id).first<Expense>();
      return c.json(doc);
    }
    if (link.transaction_id) doc.transaction = await db.prepare(`${TXN_SELECT} ${TXN_FROM} WHERE t.id = ?`).bind(link.transaction_id).first<Txn>();
    const orderId = link.order_id ?? doc.transaction?.order_id;
    if (orderId) {
      const [order, items, payments] = await db.batch([
        db.prepare("SELECT * FROM orders WHERE id = ?").bind(orderId),
        itemsOf(db, orderId),
        db.prepare(`${TXN_SELECT} ${TXN_FROM} WHERE t.order_id = ? AND t.status = 'completed' ORDER BY t.occurred_at, t.seq`).bind(orderId),
      ]);
      doc.order = order.results[0] as Order;
      doc.items = items.results as OrderItem[];
      doc.payments = payments.results as Txn[];
      if (doc.transaction) {
        const position = doc.payments.findIndex((p) => p.id === doc.transaction!.id);
        const earlier = position < 0 ? [] : doc.payments.slice(0, position);
        const paid = (list: Txn[]) => list.filter((p) => p.direction === 1).reduce((sum, p) => sum + p.amount_minor, 0);
        doc.paidBefore = paid(earlier);
        doc.balanceAfter = Math.max(0, doc.order.total_minor - doc.paidBefore - (doc.transaction.direction === 1 ? doc.transaction.amount_minor : 0));
      }
    }
    return c.json(doc);
  });
