import { Hono } from "hono";
import { customerSchema } from "../../shared/schemas";
import type { Customer, CustomerDetail, OrderRow, ReceiptRow, Txn } from "../../shared/types";
import { audit, now, ORDER_SELECT, RECEIPT_FROM, RECEIPT_SELECT, TXN_FROM, TXN_SELECT } from "../db";
import type { App } from "../env";
import { body, fail, paged, Where } from "../http";

// "Spent" is money kept: received minus refunded, leaving out cancelled orders.
const SELECT = `SELECT c.id, c.name, c.phone, c.email, c.address, c.created_at, c.is_demo,
  COALESCE(s.order_count, 0) AS order_count, COALESCE(s.spent, 0) AS spent_minor, COALESCE(s.owing, 0) AS outstanding_minor, s.first_order, s.last_order`;
const FROM = `FROM customers c LEFT JOIN (
    SELECT customer_id, COUNT(*) AS order_count, SUM(CASE WHEN status <> 'cancelled' THEN received_minor - refunded_minor ELSE 0 END) AS spent,
      SUM(balance_minor) AS owing, MIN(order_date) AS first_order, MAX(order_date) AS last_order
    FROM orders WHERE deleted_at IS NULL GROUP BY customer_id
  ) s ON s.customer_id = c.id`;
const SORTS: Record<string, string> = { recent: "s.last_order DESC, c.name", name: "c.name COLLATE NOCASE", spent: "spent_minor DESC, c.name", owing: "outstanding_minor DESC, c.name" };

async function getCustomer(db: D1Database, id: string): Promise<Customer> {
  return (await db.prepare(`${SELECT} ${FROM} WHERE c.id = ?`).bind(id).first<Customer>()) ?? fail(404, "That customer doesn't exist.");
}

export const customers = new Hono<App>()
  .get("/", async (c) => {
    const q = c.req.query();
    const where = new Where().search(q.q, ["c.name", "c.phone", "c.email"]);
    return c.json(await paged<Customer>(c, c.env.DB, SELECT, FROM, where, SORTS[q.sort ?? ""] ?? SORTS.recent));
  })
  .get("/:id", async (c) => {
    const db = c.env.DB;
    const customer = await getCustomer(db, c.req.param("id"));
    const [orders, txns, receipts] = await db.batch([
      db.prepare(`${ORDER_SELECT} FROM orders o WHERE o.customer_id = ? AND o.deleted_at IS NULL ORDER BY o.order_date DESC, o.seq DESC`).bind(customer.id),
      db.prepare(`${TXN_SELECT} ${TXN_FROM} WHERE t.customer_id = ? ORDER BY t.occurred_at DESC, t.seq DESC`).bind(customer.id),
      db.prepare(`${RECEIPT_SELECT} ${RECEIPT_FROM} WHERE o.customer_id = ?1 OR t.customer_id = ?1 ORDER BY r.created_at DESC, r.seq DESC`).bind(customer.id),
    ]);
    return c.json<CustomerDetail>({ customer, orders: orders.results as OrderRow[], transactions: txns.results as Txn[], receipts: receipts.results as ReceiptRow[] });
  })
  .put("/:id", async (c) => {
    const input = await body(c, customerSchema);
    const db = c.env.DB;
    const { name, phone, email, address, id } = await getCustomer(db, c.req.param("id"));
    await db.batch([
      db.prepare("UPDATE customers SET name = ?, phone = ?, email = ?, address = ?, updated_at = ? WHERE id = ?").bind(input.name, input.phone, input.email, input.address, now(), id),
      audit(db, c.var.user, "customer_edited", "customer", id, { party: input.name, details: { before: { name, phone, email, address }, after: input } }),
    ]);
    return c.json({ id });
  });
