import { Hono } from "hono";
import { addDays, bucketStart, daysBetween, localDay, localToUtc, nextBucket, type Bucket } from "../../shared/time";
import { AUDIT_EVENTS, ORDER_STATUSES, type Analytics, type AuditRow, type Expense, type OrderStatus, type SeriesPoint, type Totals, type Txn } from "../../shared/types";
import { dayRange, EXPENSE_FROM, EXPENSE_SELECT, getSettings, isDay, TXN_FROM, TXN_SELECT } from "../db";
import type { App } from "../env";
import { fail, paged, Where } from "../http";

type Range = { from: string; to: string };

function totalsStatements(db: D1Database, r: Range): D1PreparedStatement[] {
  return [
    db.prepare(
      `SELECT COALESCE(SUM(signed_minor), 0) AS revenue,
         COALESCE(SUM(CASE WHEN kind = 'refund' THEN 0 WHEN kind = 'adjustment' THEN 0 ELSE signed_minor END), 0) AS received,
         COALESCE(-SUM(CASE WHEN kind = 'refund' THEN signed_minor END), 0) AS refunds,
         COALESCE(SUM(CASE WHEN kind = 'adjustment' THEN signed_minor END), 0) AS adjustments
       FROM revenue_events WHERE occurred_at >= ? AND occurred_at < ?`,
    ).bind(r.from, r.to),
    db.prepare("SELECT COALESCE(SUM(amount_minor), 0) AS expenses FROM expenses WHERE deleted_at IS NULL AND occurred_at >= ? AND occurred_at < ?").bind(r.from, r.to),
    db.prepare("SELECT status, COUNT(*) AS n, SUM(total_minor) AS total FROM orders WHERE deleted_at IS NULL AND order_date >= ? AND order_date < ? GROUP BY status").bind(r.from, r.to),
  ];
}

function readTotals([money, spent, statuses]: D1Result[]): Totals {
  const m = money.results[0] as Pick<Totals, "revenue" | "received" | "refunds" | "adjustments">;
  const { expenses } = spent.results[0] as { expenses: number };
  const byStatus = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
  let orders = 0, valued = 0, value = 0;
  for (const row of statuses.results as { status: OrderStatus; n: number; total: number }[]) {
    byStatus[row.status] = row.n;
    orders += row.n;
    if (row.status !== "cancelled" && row.status !== "refunded") { valued += row.n; value += row.total; }
  }
  return { ...m, expenses, profit: m.revenue - expenses, orders, aov: valued ? Math.round(value / valued) : 0, byStatus };
}

export const analytics = new Hono<App>()
  .get("/analytics", async (c) => {
    const db = c.env.DB;
    const { timezone: tz } = await getSettings(db);
    const q = c.req.query();
    let from: string = q.from ?? "", to: string = q.to ?? "";
    const all = from === "all";
    if (all) {
      const first = await db
        .prepare("SELECT MIN(d) AS d FROM (SELECT MIN(occurred_at) AS d FROM transactions UNION ALL SELECT MIN(occurred_at) FROM expenses WHERE deleted_at IS NULL UNION ALL SELECT MIN(order_date) FROM orders WHERE deleted_at IS NULL)")
        .first<{ d: string | null }>();
      from = first?.d ? localDay(first.d, tz) : to;
      if (from > to) from = to;
    }
    if (!isDay(from) || !isDay(to) || from > to) fail(400, "Choose a valid date range.");
    const days = daysBetween(from, to) + 1;
    const bucket: Bucket = (["day", "week", "month", "year"] as const).find((b) => b === q.bucket) ?? (days <= 31 ? "day" : days <= 120 ? "week" : days <= 1100 ? "month" : "year");
    if (days / { day: 1, week: 7, month: 28, year: 365 }[bucket] > 1000) fail(400, "That range is too long to show by " + bucket + ".");

    const range = { from: localToUtc(from, tz), to: localToUtc(addDays(to, 1), tz) };
    const before = { from: localToUtc(addDays(from, -days), tz), to: range.from };
    const results = await db.batch([
      ...totalsStatements(db, range),
      ...totalsStatements(db, before),
      db.prepare("SELECT occurred_at, signed_minor AS amount FROM revenue_events WHERE occurred_at >= ? AND occurred_at < ?").bind(range.from, range.to),
      db.prepare("SELECT occurred_at, amount_minor AS amount FROM expenses WHERE deleted_at IS NULL AND occurred_at >= ? AND occurred_at < ?").bind(range.from, range.to),
      db.prepare(`SELECT k.name, SUM(e.amount_minor) AS amount, COUNT(*) AS count FROM expenses e JOIN expense_categories k ON k.id = e.category_id
                  WHERE e.deleted_at IS NULL AND e.occurred_at >= ? AND e.occurred_at < ? GROUP BY k.id ORDER BY amount DESC`).bind(range.from, range.to),
      db.prepare(`SELECT e.id, e.name, e.vendor, k.name AS category, e.amount_minor, e.occurred_at FROM expenses e JOIN expense_categories k ON k.id = e.category_id
                  WHERE e.deleted_at IS NULL AND e.occurred_at >= ? AND e.occurred_at < ? ORDER BY e.amount_minor DESC LIMIT 5`).bind(range.from, range.to),
      db.prepare(`SELECT MIN(i.name) AS name, SUM(i.quantity) AS quantity, COUNT(DISTINCT i.order_id) AS orders, SUM(i.line_total_minor) AS amount
                  FROM order_items i JOIN orders o ON o.id = i.order_id
                  WHERE o.deleted_at IS NULL AND o.status NOT IN ('cancelled','refunded') AND o.order_date >= ? AND o.order_date < ?
                  GROUP BY lower(i.name) ORDER BY orders DESC, quantity DESC LIMIT 6`).bind(range.from, range.to),
      db.prepare(`SELECT COALESCE(SUM(balance_minor), 0) AS outstanding,
                    COALESCE(SUM(CASE WHEN status = 'pending' THEN received_minor - refunded_minor END), 0) AS deposits,
                    COALESCE(SUM(CASE WHEN status = 'cancelled' THEN received_minor - refunded_minor END), 0) AS heldOnCancelled,
                    COALESCE(SUM(status = 'pending'), 0) AS pendingOrders,
                    (SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE status = 'pending') AS pendingPayments
                  FROM orders WHERE deleted_at IS NULL`),
    ]);

    const points = new Map<string, SeriesPoint>();
    for (let key = bucketStart(from, bucket); key <= to; key = nextBucket(key, bucket)) points.set(key, { key, revenue: 0, expenses: 0, profit: 0 });
    const spread = (rows: unknown[], field: "revenue" | "expenses", sign: 1 | -1) => {
      for (const row of rows as { occurred_at: string; amount: number }[]) {
        const point = points.get(bucketStart(localDay(row.occurred_at, tz), bucket))!;
        point[field] += row.amount;
        point.profit += sign * row.amount;
      }
    };
    spread(results[6].results, "revenue", 1);
    spread(results[7].results, "expenses", -1);

    return c.json<Analytics>({
      from, to, bucket,
      totals: readTotals(results.slice(0, 3)),
      previous: all ? null : readTotals(results.slice(3, 6)),
      series: [...points.values()],
      categories: results[8].results as Analytics["categories"],
      topExpenses: results[9].results as Analytics["topExpenses"],
      topItems: results[10].results as Analytics["topItems"],
      now: results[11].results[0] as Analytics["now"],
    });
  })

  /** Every transaction and expense in a period, for the CSV export. */
  .get("/ledger", async (c) => {
    const { fromUtc, toUtc } = await dayRange(c.env.DB, c.req.query("from"), c.req.query("to"));
    const t = new Where().between("t.occurred_at", fromUtc, toUtc);
    const e = new Where().add("e.deleted_at IS NULL").between("e.occurred_at", fromUtc, toUtc);
    const [txns, spent] = await c.env.DB.batch([
      c.env.DB.prepare(`${TXN_SELECT} ${TXN_FROM} ${t.sql} ORDER BY t.occurred_at, t.seq`).bind(...t.values),
      c.env.DB.prepare(`${EXPENSE_SELECT} ${EXPENSE_FROM} ${e.sql} ORDER BY e.occurred_at, e.seq`).bind(...e.values),
    ]);
    return c.json({ transactions: txns.results as Txn[], expenses: spent.results as Expense[] });
  })

  .get("/history", async (c) => {
    const q = c.req.query();
    const { fromUtc, toUtc } = await dayRange(c.env.DB, q.from, q.to);
    const where = new Where().search(q.q, ["ref", "party", "user_name"]).oneOf("event", q.event, AUDIT_EVENTS).between("at", fromUtc, toUtc);
    return c.json(await paged<AuditRow>(c, c.env.DB, "SELECT *", "FROM audit_logs", where, "id DESC"));
  });
