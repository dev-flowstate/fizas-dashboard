import { Hono } from "hono";
import { expenseSchema } from "../../shared/schemas";
import type { Attachment, AuditRow, Expense, ExpenseDetail } from "../../shared/types";
import { audit, dayRange, EXPENSE_FROM, EXPENSE_SELECT, FILE_SELECT, issueReceipt, now } from "../db";
import type { App } from "../env";
import { body, fail, paged, Where } from "../http";

async function getExpense(db: D1Database, id: string): Promise<Expense> {
  const row = await db.prepare(`${EXPENSE_SELECT} ${EXPENSE_FROM} WHERE e.id = ? AND e.deleted_at IS NULL`).bind(id).first<Expense>();
  return row ?? fail(404, "That expense doesn't exist, or it was deleted.");
}

const SORTS: Record<string, string> = { newest: "e.occurred_at DESC, e.seq DESC", oldest: "e.occurred_at, e.seq", highest: "e.amount_minor DESC, e.seq DESC" };

export const expenses = new Hono<App>()
  .get("/", async (c) => {
    const q = c.req.query();
    const { fromUtc, toUtc } = await dayRange(c.env.DB, q.from, q.to);
    const where = new Where()
      .add("e.deleted_at IS NULL")
      .search(q.q, ["e.name", "e.expense_no", "e.vendor", "e.reference"])
      .between("e.occurred_at", fromUtc, toUtc);
    if (q.category) where.add("e.category_id = ?", Number(q.category));
    const [list, sum] = await Promise.all([
      paged<Expense>(c, c.env.DB, EXPENSE_SELECT, EXPENSE_FROM, where, SORTS[q.sort ?? ""] ?? SORTS.newest),
      c.env.DB.prepare(`SELECT COALESCE(SUM(e.amount_minor), 0) AS n ${EXPENSE_FROM} ${where.sql}`).bind(...where.values).first<{ n: number }>(),
    ]);
    return c.json({ ...list, sum_minor: sum!.n });
  })

  .post("/", async (c) => {
    const e = await body(c, expenseSchema);
    const { db, user } = { db: c.env.DB, user: c.var.user };
    const about = { party: e.vendor || e.name, amount: e.amount };
    await db.batch([
      db
        .prepare(
          `INSERT INTO expenses (id, seq, name, description, category_id, amount_minor, occurred_at, payment_method_id, vendor, reference, notes, created_by, created_at, updated_at)
           VALUES (?1, (SELECT COALESCE(MAX(seq), 1000) + 1 FROM expenses), ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)`,
        )
        .bind(e.id, e.name, e.description, e.categoryId, e.amount, e.occurredAt, e.methodId, e.vendor, e.reference, e.notes, user.id, now()),
      audit(db, user, "expense_recorded", "expense", e.id, { ...about, details: { name: e.name } }),
      ...issueReceipt(db, user, "expense", e.id, about),
    ]);
    return c.json({ id: e.id }, 201);
  })

  .get("/:id", async (c) => {
    const db = c.env.DB;
    const expense = await getExpense(db, c.req.param("id"));
    const [attached, history] = await db.batch([
      db.prepare(`${FILE_SELECT} WHERE f.expense_id = ? AND f.deleted_at IS NULL ORDER BY f.created_at`).bind(expense.id),
      db.prepare("SELECT * FROM audit_logs WHERE entity_type = 'expense' AND entity_id = ? ORDER BY id DESC").bind(expense.id),
    ]);
    return c.json<ExpenseDetail>({ expense, files: attached.results as Attachment[], history: history.results as AuditRow[] });
  })

  .put("/:id", async (c) => {
    const e = await body(c, expenseSchema);
    const db = c.env.DB;
    const before = await getExpense(db, c.req.param("id"));
    const [cat, method] = await Promise.all([
      db.prepare("SELECT name FROM expense_categories WHERE id = ?").bind(e.categoryId).first<{ name: string }>(),
      db.prepare("SELECT name FROM payment_methods WHERE id = ?").bind(e.methodId).first<{ name: string }>(),
    ]);
    if (!cat) fail(400, "Choose a category.");
    const details = {
      before: { name: before.name, description: before.description, category: before.category, amount_minor: before.amount_minor, occurred_at: before.occurred_at, method: before.method ?? "", vendor: before.vendor, reference: before.reference, notes: before.notes },
      after: { name: e.name, description: e.description, category: cat.name, amount_minor: e.amount, occurred_at: e.occurredAt, method: method?.name ?? "", vendor: e.vendor, reference: e.reference, notes: e.notes },
    };
    await db.batch([
      db
        .prepare(
          `UPDATE expenses SET name = ?2, description = ?3, category_id = ?4, amount_minor = ?5, occurred_at = ?6, payment_method_id = ?7, vendor = ?8, reference = ?9, notes = ?10, updated_at = ?11 WHERE id = ?1`,
        )
        .bind(before.id, e.name, e.description, e.categoryId, e.amount, e.occurredAt, e.methodId, e.vendor, e.reference, e.notes, now()),
      audit(db, c.var.user, "expense_edited", "expense", before.id, { party: e.vendor || e.name, amount: e.amount, details }),
    ]);
    return c.json({ id: before.id });
  })

  .delete("/:id", async (c) => {
    const db = c.env.DB;
    const e = await getExpense(db, c.req.param("id"));
    await db.batch([
      db.prepare("UPDATE expenses SET deleted_at = ?2, updated_at = ?2 WHERE id = ?1").bind(e.id, now()),
      audit(db, c.var.user, "expense_deleted", "expense", e.id, { party: e.vendor || e.name, amount: e.amount_minor, details: { name: e.name, category: e.category } }),
    ]);
    return c.json({ ok: true });
  });
