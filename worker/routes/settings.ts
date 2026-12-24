import { Hono } from "hono";
import { optionPatchSchema, optionSchema, settingsSchema } from "../../shared/schemas";
import type { Bootstrap, Option } from "../../shared/types";
import { audit, getSettings, now } from "../db";
import type { App } from "../env";
import { body, fail } from "../http";
import { loadDemo, removeDemo } from "../services/demo";

const TABLES: Record<string, string> = { methods: "payment_methods", categories: "expense_categories" };

export const settings = new Hono<App>()
  .get("/bootstrap", async (c) => {
    const db = c.env.DB;
    const [current, [methods, categories, flags]] = await Promise.all([
      getSettings(db),
      db.batch([
        db.prepare("SELECT id, name, is_active FROM payment_methods ORDER BY id"),
        db.prepare("SELECT id, name, is_active FROM expense_categories ORDER BY id"),
        db.prepare(`SELECT EXISTS (SELECT 1 FROM orders WHERE is_demo = 1) AS demo,
          NOT EXISTS (SELECT 1 FROM orders) AND NOT EXISTS (SELECT 1 FROM transactions) AND NOT EXISTS (SELECT 1 FROM expenses) AS empty`),
      ]),
    ]);
    const { demo, empty } = flags.results[0] as { demo: number; empty: number };
    return c.json<Bootstrap>({ settings: current, methods: methods.results as Option[], categories: categories.results as Option[], storageEnabled: !!c.env.FILES, hasDemo: !!demo, isEmpty: !!empty });
  })
  .put("/settings", async (c) => {
    const s = await body(c, settingsSchema);
    const db = c.env.DB;
    const before = await getSettings(db);
    await db.batch([
      db
        .prepare("UPDATE settings SET business_name = ?, business_phone = ?, business_email = ?, business_address = ?, receipt_footer = ?, currency = ?, timezone = ?, updated_at = ? WHERE id = 1")
        .bind(s.business_name, s.business_phone, s.business_email, s.business_address, s.receipt_footer, s.currency, s.timezone, now()),
      audit(db, c.var.user, "settings_changed", "settings", null, { details: { before, after: s } }),
    ]);
    return c.json({ ok: true });
  })
  .post("/options/:kind", async (c) => {
    const table = TABLES[c.req.param("kind")] ?? fail(404, "Not found");
    const { name } = await body(c, optionSchema);
    // Adding a name that was switched off earlier simply switches it back on.
    const row = await c.env.DB.prepare(`INSERT INTO ${table} (name) VALUES (?) ON CONFLICT (name) DO UPDATE SET is_active = 1 RETURNING id`).bind(name).first<{ id: number }>();
    return c.json(row, 201);
  })
  .patch("/options/:kind/:id", async (c) => {
    const table = TABLES[c.req.param("kind")] ?? fail(404, "Not found");
    const { isActive } = await body(c, optionPatchSchema);
    await c.env.DB.prepare(`UPDATE ${table} SET is_active = ? WHERE id = ?`).bind(isActive ? 1 : 0, Number(c.req.param("id"))).run();
    return c.json({ ok: true });
  })
  .post("/demo", async (c) => {
    await loadDemo(c.env, c.var.user);
    return c.json({ ok: true }, 201);
  })
  .delete("/demo", async (c) => {
    await removeDemo(c.env);
    return c.json({ ok: true });
  });
