import { Hono } from "hono";
import type { z } from "zod";
import { orderTotals } from "../../shared/money";
import { orderCreateSchema, orderUpdateSchema, paymentSchema, refundSchema, statusSchema } from "../../shared/schemas";
import { ORDER_STATUSES, PAYMENT_STATUSES, type Attachment, type AuditRow, type Order, type OrderDetail, type OrderItem, type OrderRow, type Txn } from "../../shared/types";
import { audit, dayRange, FILE_SELECT, issueReceipt, now, ORDER_SELECT, TXN_FROM, TXN_SELECT } from "../db";
import type { App } from "../env";
import { body, fail, paged, Where } from "../http";
import { recordPayment, recordRefund } from "../services/payments";

type OrderInput = z.output<typeof orderUpdateSchema>;

export async function getOrder(db: D1Database, id: string): Promise<Order> {
  const order = await db.prepare("SELECT * FROM orders WHERE id = ? AND deleted_at IS NULL").bind(id).first<Order>();
  return order ?? fail(404, "That order doesn't exist, or it was deleted.");
}

export const itemsOf = (db: D1Database, orderId: string) =>
  db.prepare("SELECT name, description, quantity, unit_price_minor, line_total_minor FROM order_items WHERE order_id = ? ORDER BY position").bind(orderId);

function totalsOf(input: OrderInput) {
  const totals = orderTotals(input.items, input.discount, input.charges);
  if (!Number.isSafeInteger(totals.subtotal) || totals.subtotal > 1e13) fail(400, "That order total is too large.");
  if (totals.total < 0) fail(400, "The discount is larger than the order total.");
  return totals;
}

const insertItems = (db: D1Database, orderId: string, items: OrderInput["items"]) =>
  db
    .prepare(
      `INSERT INTO order_items (order_id, position, name, description, quantity, unit_price_minor)
       SELECT ?1, key, value ->> 'name', value ->> 'description', value ->> 'quantity', value ->> 'unitPrice' FROM json_each(?2)`,
    )
    .bind(orderId, JSON.stringify(items));

/** Finds the customer this order belongs to, or prepares a new one. Same name with a different phone is a different person. */
async function resolveCustomer(db: D1Database, input: OrderInput["customer"]): Promise<{ id: string; statement: D1PreparedStatement }> {
  const existing = input.id
    ? await db.prepare("SELECT id FROM customers WHERE id = ?").bind(input.id).first<{ id: string }>()
    : await db
        .prepare(
          `SELECT id FROM customers WHERE name = ?1 COLLATE NOCASE AND (phone = ?2 OR phone = '' OR ?2 = '') AND (email = ?3 COLLATE NOCASE OR email = '' OR ?3 = '')
           ORDER BY (phone = ?2 AND ?2 <> '') DESC, created_at LIMIT 1`,
        )
        .bind(input.name, input.phone, input.email)
        .first<{ id: string }>();
  if (existing) {
    // Newer contact details win, blanks never erase what is already known.
    return {
      id: existing.id,
      statement: db
        .prepare(
          `UPDATE customers SET name = ?2, phone = COALESCE(NULLIF(?3, ''), phone), email = COALESCE(NULLIF(?4, ''), email),
           address = COALESCE(NULLIF(?5, ''), address), updated_at = ?6 WHERE id = ?1`,
        )
        .bind(existing.id, input.name, input.phone, input.email, input.address, now()),
    };
  }
  const id = crypto.randomUUID();
  return {
    id,
    statement: db
      .prepare("INSERT INTO customers (id, name, phone, email, address, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)")
      .bind(id, input.name, input.phone, input.email, input.address, now()),
  };
}

const SORTS: Record<string, string> = { newest: "o.order_date DESC, o.seq DESC", oldest: "o.order_date, o.seq", highest: "o.total_minor DESC, o.seq DESC" };

export const orders = new Hono<App>()
  .get("/", async (c) => {
    const q = c.req.query();
    const { fromUtc, toUtc } = await dayRange(c.env.DB, q.from, q.to);
    const where = new Where()
      .add("o.deleted_at IS NULL")
      .search(q.q, ["o.customer_name", "o.order_no", "o.customer_phone"])
      .oneOf("o.status", q.status, ORDER_STATUSES)
      .oneOf("o.payment_status", q.payment, PAYMENT_STATUSES)
      .between("o.order_date", fromUtc, toUtc);
    if (q.owing === "1") where.add("o.balance_minor > 0");
    return c.json(await paged<OrderRow>(c, c.env.DB, ORDER_SELECT, "FROM orders o", where, SORTS[q.sort ?? ""] ?? SORTS.newest));
  })

  .post("/", async (c) => {
    const input = await body(c, orderCreateSchema);
    const { db, user } = { db: c.env.DB, user: c.var.user };
    const { subtotal, total } = totalsOf(input);
    if (input.payment && input.status === "cancelled") fail(400, "A cancelled order can't take a payment.");
    if (input.payment && input.payment.amount > total) fail(400, "The amount paid is more than the order total.");
    const customer = await resolveCustomer(db, input.customer);
    const at = now();
    const about = { orderId: input.id, party: input.customer.name, amount: total };
    await db.batch([
      customer.statement,
      db
        .prepare(
          `INSERT INTO orders (id, seq, customer_id, customer_name, customer_phone, customer_email, customer_address, order_date, status, notes,
             subtotal_minor, discount_minor, charges_minor, created_by, created_at, updated_at, completed_at)
           VALUES (?1, (SELECT COALESCE(MAX(seq), 1000) + 1 FROM orders), ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14, ?15)`,
        )
        .bind(input.id, customer.id, input.customer.name, input.customer.phone, input.customer.email, input.customer.address, input.orderDate, input.status, input.notes,
          subtotal, input.discount, input.charges, user.id, at, input.status === "completed" ? at : null),
      insertItems(db, input.id, input.items),
      audit(db, user, "order_created", "order", input.id, { ...about, details: { status: input.status } }),
      ...issueReceipt(db, user, "order", input.id, about),
      ...(input.payment ? recordPayment(db, user, { id: input.id, customer_name: input.customer.name, balance: total, received: 0 }, input.payment) : []),
    ]);
    return c.json({ id: input.id }, 201);
  })

  .get("/:id", async (c) => {
    const db = c.env.DB;
    const id = c.req.param("id");
    const order = await getOrder(db, id);
    const [items, txns, attached, history, receipt] = await db.batch([
      itemsOf(db, id),
      db.prepare(`${TXN_SELECT} ${TXN_FROM} WHERE t.order_id = ? ORDER BY t.occurred_at, t.seq`).bind(id),
      db.prepare(`${FILE_SELECT} WHERE (f.order_id = ?1 OR t.order_id = ?1) AND f.deleted_at IS NULL ORDER BY f.created_at`).bind(id),
      db.prepare("SELECT * FROM audit_logs WHERE order_id = ? ORDER BY id DESC").bind(id),
      db.prepare("SELECT id FROM receipts WHERE order_id = ?").bind(id),
    ]);
    return c.json<OrderDetail>({
      order, items: items.results as OrderItem[], transactions: txns.results as Txn[], files: attached.results as Attachment[],
      history: history.results as AuditRow[], receipt_id: (receipt.results[0] as { id: string }).id,
    });
  })

  .put("/:id", async (c) => {
    const input = await body(c, orderUpdateSchema);
    const { db, user } = { db: c.env.DB, user: c.var.user };
    const before = await getOrder(db, c.req.param("id"));
    if (before.status === "cancelled" || before.status === "refunded") fail(409, `A ${before.status} order can't be edited.`);
    const { subtotal, total } = totalsOf(input);
    const oldItems = (await itemsOf(db, before.id).all<OrderItem>()).results;
    const customer = await resolveCustomer(db, input.customer);
    const lines = (items: { name: string; quantity: number; price: number }[]) => items.map((i) => `${i.quantity} × ${i.name} @ ${i.price / 100}`).join("; ");
    const snapshot = {
      before: { customer: before.customer_name, phone: before.customer_phone, email: before.customer_email, address: before.customer_address, order_date: before.order_date, notes: before.notes,
        items: lines(oldItems.map((i) => ({ ...i, price: i.unit_price_minor }))), discount_minor: before.discount_minor, charges_minor: before.charges_minor, total_minor: before.total_minor },
      after: { customer: input.customer.name, phone: input.customer.phone, email: input.customer.email, address: input.customer.address, order_date: input.orderDate, notes: input.notes,
        items: lines(input.items.map((i) => ({ ...i, price: i.unitPrice }))), discount_minor: input.discount, charges_minor: input.charges, total_minor: total },
    };
    await db.batch([
      customer.statement,
      db
        .prepare(
          `UPDATE orders SET customer_id = ?2, customer_name = ?3, customer_phone = ?4, customer_email = ?5, customer_address = ?6, order_date = ?7, notes = ?8,
           subtotal_minor = ?9, discount_minor = ?10, charges_minor = ?11, updated_at = ?12 WHERE id = ?1`,
        )
        .bind(before.id, customer.id, input.customer.name, input.customer.phone, input.customer.email, input.customer.address, input.orderDate, input.notes, subtotal, input.discount, input.charges, now()),
      db.prepare("UPDATE transactions SET customer_id = ? WHERE order_id = ?").bind(customer.id, before.id),
      db.prepare("DELETE FROM order_items WHERE order_id = ?").bind(before.id),
      insertItems(db, before.id, input.items),
      audit(db, user, "order_edited", "order", before.id, { orderId: before.id, party: input.customer.name, amount: total, details: snapshot }),
    ]);
    return c.json({ id: before.id });
  })

  .patch("/:id/status", async (c) => {
    const { status } = await body(c, statusSchema);
    const db = c.env.DB;
    const order = await getOrder(db, c.req.param("id"));
    if (order.status === status) return c.json({ id: order.id });
    if (order.status === "refunded") fail(409, "This order was fully refunded, so its status can't change.");
    const event = status === "completed" ? "order_completed" : status === "cancelled" ? "order_cancelled" : "order_status_changed";
    await db.batch([
      db.prepare("UPDATE orders SET status = ?2, completed_at = CASE WHEN ?2 = 'completed' THEN ?3 ELSE NULL END, updated_at = ?3 WHERE id = ?1").bind(order.id, status, now()),
      audit(db, c.var.user, event, "order", order.id, { orderId: order.id, party: order.customer_name, amount: order.total_minor, details: { before: { status: order.status }, after: { status } } }),
    ]);
    return c.json({ id: order.id });
  })

  .delete("/:id", async (c) => {
    const db = c.env.DB;
    const order = await getOrder(db, c.req.param("id"));
    // The check is part of the update, so a payment arriving at the same moment can't be orphaned.
    const done = await db
      .prepare("UPDATE orders SET deleted_at = ?2, updated_at = ?2 WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM transactions WHERE order_id = ?1 AND status <> 'voided')")
      .bind(order.id, now())
      .run();
    if (!done.meta.changes) fail(409, "This order has payments recorded, so it can't be deleted. Cancel it, refund it, or void the payments first.");
    await audit(db, c.var.user, "order_deleted", "order", order.id, { orderId: order.id, party: order.customer_name, amount: order.total_minor }).run();
    return c.json({ ok: true });
  })

  .post("/:id/payments", async (c) => {
    const input = await body(c, paymentSchema);
    const order = await getOrder(c.env.DB, c.req.param("id"));
    if (order.status === "cancelled" || order.status === "refunded") fail(409, `A ${order.status} order can't take a payment.`);
    if (input.amount > order.balance_minor) fail(409, "That is more than the order still owes.");
    await c.env.DB.batch(recordPayment(c.env.DB, c.var.user, { id: order.id, customer_name: order.customer_name, balance: order.balance_minor, received: order.received_minor }, input));
    return c.json({ id: input.id }, 201);
  })

  .post("/:id/refunds", async (c) => {
    const input = await body(c, refundSchema);
    const order = await getOrder(c.env.DB, c.req.param("id"));
    if (input.amount > order.received_minor - order.refunded_minor) fail(409, "Refunds can't be larger than the money received on this order.");
    await c.env.DB.batch(recordRefund(c.env.DB, c.var.user, { id: order.id, customer_name: order.customer_name, balance: order.balance_minor, received: order.received_minor }, input));
    return c.json({ id: input.id }, 201);
  });
