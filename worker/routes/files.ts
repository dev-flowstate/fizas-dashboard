import { Hono } from "hono";
import type { Attachment, FileCategory } from "../../shared/types";
import { audit, now } from "../db";
import type { App } from "../env";
import { fail } from "../http";

const MAX_BYTES = 10 * 1024 * 1024;
const CATEGORIES: FileCategory[] = ["payment_proof", "receipt", "invoice", "other"];
const PARENTS = {
  order: { table: "orders", column: "order_id", party: "customer_name", order: "id" },
  transaction: { table: "transactions", column: "transaction_id", party: "''", order: "order_id" },
  expense: { table: "expenses", column: "expense_id", party: "COALESCE(NULLIF(vendor, ''), name)", order: "NULL" },
} as const;

/** The type is read from the file's own first bytes. The name and type sent by the browser are not trusted. */
export function sniff(b: Uint8Array): string | null {
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  const ascii = (at: number, s: string) => [...s].every((ch, i) => b[at + i] === ch.charCodeAt(0));
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  if (ascii(0, "%PDF-")) return "application/pdf";
  return null;
}

export const files = new Hono<App>()
  .post("/", async (c) => {
    const bucket = c.env.FILES;
    if (!bucket) fail(503, "File storage isn't switched on yet. Enable R2 in Cloudflare to upload files.");
    if (Number(c.req.header("content-length") ?? 0) > MAX_BYTES + 10_000) fail(413, "Files can be up to 10 MB.");
    const form = await c.req.formData().catch(() => fail(400, "The upload was not readable."));
    const file = form.get("file") as unknown;
    const parentType = String(form.get("parentType")) as keyof typeof PARENTS;
    const parentId = String(form.get("parentId"));
    const category = String(form.get("category")) as FileCategory;
    if (!(file instanceof File) || !file.size) fail(400, "Choose a file to upload.");
    if (file.size > MAX_BYTES) fail(413, "Files can be up to 10 MB.");
    if (!Object.hasOwn(PARENTS, parentType) || !CATEGORIES.includes(category)) fail(400, "The upload was missing its record.");

    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = sniff(bytes);
    if (!mime) fail(415, "Upload a PNG, JPG, WebP or PDF file.");

    const db = c.env.DB;
    const p = PARENTS[parentType];
    const parent = await db.prepare(`SELECT id, ${p.party} AS party, ${p.order} AS order_id FROM ${p.table} WHERE id = ?`).bind(parentId).first<{ party: string; order_id: string | null }>();
    if (!parent) fail(404, "The record for this file doesn't exist.");

    const id = crypto.randomUUID();
    const key = `${parentType}/${parentId}/${id}`;
    const name = file.name.replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(-120) || "file";
    await bucket.put(key, bytes, { httpMetadata: { contentType: mime } });
    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO file_attachments (id, r2_key, file_name, mime_type, size_bytes, category, ${p.column}, is_demo, uploaded_by, created_at)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, id, is_demo, ?7, ?8 FROM ${p.table} WHERE id = ?9`,
          )
          .bind(id, key, name, mime, file.size, category, c.var.user.id, now(), parentId),
        audit(db, c.var.user, "file_uploaded", parentType, parentId, { orderId: parent.order_id, party: parent.party, details: { file: name } }),
      ]);
    } catch (error) {
      await bucket.delete(key);
      throw error;
    }
    return c.json({ id }, 201);
  })

  // Files are only ever streamed through here, behind the login. The bucket has no public URL.
  .get("/:id", async (c) => {
    const row = await c.env.DB.prepare("SELECT r2_key, file_name, mime_type FROM file_attachments WHERE id = ? AND deleted_at IS NULL").bind(c.req.param("id")).first<Attachment & { r2_key: string }>();
    const object = row && (await c.env.FILES?.get(row.r2_key));
    if (!object) fail(404, "That file doesn't exist.");
    return new Response(object.body, {
      headers: {
        "Content-Type": row.mime_type,
        "Content-Length": String(object.size),
        "Content-Disposition": `${c.req.query("download") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(row.file_name)}`,
        "Cache-Control": "private, no-store",
        "X-Frame-Options": "SAMEORIGIN",
      },
    });
  })

  // The object stays in R2: evidence is hidden from view, not destroyed.
  .delete("/:id", async (c) => {
    const db = c.env.DB;
    const f = await db
      .prepare("SELECT f.*, COALESCE(f.order_id, t.order_id) AS parent_order FROM file_attachments f LEFT JOIN transactions t ON t.id = f.transaction_id WHERE f.id = ? AND f.deleted_at IS NULL")
      .bind(c.req.param("id"))
      .first<Attachment & { parent_order: string | null }>();
    if (!f) fail(404, "That file doesn't exist.");
    const type = f.order_id ? "order" : f.transaction_id ? "transaction" : "expense";
    await db.batch([
      db.prepare("UPDATE file_attachments SET deleted_at = ? WHERE id = ?").bind(now(), f.id),
      audit(db, c.var.user, "file_removed", type, f.order_id ?? f.transaction_id ?? f.expense_id, { orderId: f.parent_order, details: { file: f.file_name } }),
    ]);
    return c.json({ ok: true });
  });
