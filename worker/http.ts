import { HTTPException } from "hono/http-exception";
import type { Context } from "hono";
import type { z } from "zod";

export function fail(status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 503, message: string): never {
  throw new HTTPException(status, { message });
}

export async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  const json = await c.req.json().catch(() => fail(400, "The request was not valid JSON"));
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    fail(400, issue.message);
  }
  return parsed.data;
}

/** Turns a broken database rule into a message a person can act on. */
export function databaseMessage(error: unknown): string | null {
  const text = error instanceof Error ? error.message : String(error);
  if (text.includes("OVERPAYMENT")) return "That is more than the order still owes. Reload the order to see its current balance.";
  if (text.includes("refund_within_received")) return "Refunds can't be larger than the money received on this order.";
  if (text.includes("total_not_negative")) return "The discount is larger than the order total.";
  if (text.includes("ALREADY_VOIDED")) return "This transaction has already been voided.";
  if (text.includes("IMMUTABLE_TRANSACTION")) return "Recorded transactions can't be rewritten. Void it and record a new one.";
  if (/UNIQUE constraint failed: \w+\.id\b/.test(text)) return "This was already saved.";
  if (text.includes("UNIQUE constraint failed")) return "That already exists.";
  if (text.includes("FOREIGN KEY")) return "A linked record no longer exists. Reload and try again.";
  return null;
}

export const PAGE_SIZE = 15;

export function pageOf(c: Context) {
  const page = Math.max(1, Math.trunc(Number(c.req.query("page"))) || 1);
  return { page, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
}

/** Collects WHERE conditions with their bound values, so user input never reaches the SQL text. */
export class Where {
  private parts: string[] = [];
  readonly values: unknown[] = [];
  add(sql: string, ...values: unknown[]) {
    this.parts.push(`(${sql})`);
    this.values.push(...values);
    return this;
  }
  search(term: string | undefined, columns: string[]) {
    const q = term?.trim().slice(0, 100);
    if (q) {
      // instr rather than LIKE: D1 rejects LIKE patterns over 50 bytes, and % and _ need no escaping.
      this.add(columns.map((c) => `instr(lower(${c}), lower(?)) > 0`).join(" OR "), ...columns.map(() => q));
    }
    return this;
  }
  oneOf(column: string, value: string | undefined, allowed: readonly string[]) {
    if (value && allowed.includes(value)) this.add(`${column} = ?`, value);
    return this;
  }
  /** Local calendar days, already converted to UTC instants by the caller. */
  between(column: string, fromUtc: string | null, toUtc: string | null) {
    if (fromUtc) this.add(`${column} >= ?`, fromUtc);
    if (toUtc) this.add(`${column} < ?`, toUtc);
    return this;
  }
  get sql() {
    return this.parts.length ? `WHERE ${this.parts.join(" AND ")}` : "";
  }
}

export async function paged<T>(c: Context, db: D1Database, select: string, from: string, where: Where, orderBy: string) {
  const { page, limit, offset } = pageOf(c);
  const [rows, count] = await db.batch([
    db.prepare(`${select} ${from} ${where.sql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`).bind(...where.values, limit, offset),
    db.prepare(`SELECT COUNT(*) AS n ${from} ${where.sql}`).bind(...where.values),
  ]);
  return { rows: rows.results as T[], total: (count.results[0] as { n: number }).n, page, pageSize: limit };
}
