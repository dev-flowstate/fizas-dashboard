import type { OrderStatus, User } from "../../shared/types";
import type { Env } from "../env";
import { fail } from "../http";

// Sample data. Every row is flagged is_demo = 1, and it can only be loaded into an empty dashboard.

const PEOPLE = [
  ["Ayesha Malik", "0301 5550142", "ayesha.malik@example.com", "House 14, Street 7, DHA Phase 5, Lahore"],
  ["Bilal Ahmed", "0333 5550178", "", "Flat 3B, Clifton Block 2, Karachi"],
  ["Hira Siddiqui", "0321 5550119", "hira.s@example.com", "12 Bahria Town, Rawalpindi"],
  ["Usman Tariq", "0345 5550163", "usman.tariq@example.com", ""],
  ["Mahnoor Sheikh", "0312 5550187", "", "Gulberg III, Lahore"],
  ["Zainab Raza", "0300 5550125", "zainab.raza@example.com", "F-10 Markaz, Islamabad"],
];

const ITEMS: Record<string, [string, number]> = {
  hamper: ["Celebration gift hamper", 650000], candle: ["Scented soy candle", 145000], frame: ["Hand-lettered frame", 380000],
  box: ["Chocolate gift box", 220000], card: ["Custom greeting card", 45000], bouquet: ["Dried flower bouquet", 290000], wrap: ["Gift wrapping service", 30000],
};

type Pay = { ago: number; amount: number; method: number; refund?: true; pending?: true; proof?: true };
type Sample = { person: number; ago: number; status: OrderStatus; items: [string, number][]; discount?: number; charges?: number; pays: Pay[] };

const ORDERS: Sample[] = [
  { person: 0, ago: 172, status: "completed", items: [["hamper", 2], ["card", 2]], charges: 25000, pays: [{ ago: 172, amount: 700000, method: 2 }, { ago: 168, amount: 715000, method: 2 }] },
  { person: 1, ago: 150, status: "completed", items: [["frame", 1], ["wrap", 1]], pays: [{ ago: 150, amount: 410000, method: 1 }] },
  { person: 2, ago: 131, status: "completed", items: [["candle", 6]], discount: 70000, charges: 25000, pays: [{ ago: 131, amount: 825000, method: 3 }] },
  { person: 3, ago: 104, status: "cancelled", items: [["bouquet", 2]], pays: [] },
  { person: 4, ago: 96, status: "completed", items: [["hamper", 3], ["box", 3]], discount: 110000, charges: 40000, pays: [{ ago: 96, amount: 1000000, method: 2 }, { ago: 90, amount: 1540000, method: 2 }] },
  { person: 0, ago: 71, status: "refunded", items: [["frame", 2]], pays: [{ ago: 71, amount: 760000, method: 2 }, { ago: 64, amount: 760000, method: 2, refund: true }] },
  { person: 5, ago: 58, status: "completed", items: [["box", 8], ["card", 8]], charges: 60000, pays: [{ ago: 58, amount: 2180000, method: 2 }] },
  { person: 1, ago: 37, status: "completed", items: [["hamper", 4]], discount: 200000, pays: [{ ago: 37, amount: 1200000, method: 4 }, { ago: 31, amount: 1200000, method: 1 }] },
  { person: 2, ago: 24, status: "completed", items: [["bouquet", 5], ["wrap", 5]], charges: 35000, pays: [{ ago: 24, amount: 1635000, method: 2 }] },
  { person: 5, ago: 16, status: "completed", items: [["candle", 10], ["box", 4]], discount: 130000, pays: [{ ago: 16, amount: 2200000, method: 5 }] },
  { person: 4, ago: 9, status: "processing", items: [["hamper", 5], ["card", 5]], charges: 50000, pays: [{ ago: 9, amount: 1500000, method: 2, proof: true }, { ago: 3, amount: 1000000, method: 3 }] },
  { person: 3, ago: 6, status: "processing", items: [["frame", 2], ["candle", 2]], pays: [{ ago: 5, amount: 500000, method: 1 }] },
  { person: 0, ago: 3, status: "pending", items: [["box", 3]], charges: 25000, pays: [{ ago: 2, amount: 200000, method: 4 }] },
  { person: 2, ago: 2, status: "cancelled", items: [["card", 10]], pays: [] },
  { person: 1, ago: 1, status: "pending", items: [["hamper", 1], ["wrap", 1]], pays: [{ ago: 1, amount: 680000, method: 6, pending: true }] },
  { person: 5, ago: 0, status: "pending", items: [["bouquet", 1]], pays: [] },
];

const EXPENSES: [name: string, category: number, amount: number, ago: number, vendor: string, method: number][] = [
  ["Hamper baskets, 20 pieces", 1, 480000, 165, "Shah Alam Market", 1],
  ["Ribbon and tissue paper", 4, 96000, 140, "Paper Lane", 1],
  ["Instagram promotion", 6, 150000, 118, "Meta", 5],
  ["Soy wax and fragrance", 1, 385000, 99, "Craft Supply Co.", 2],
  ["Courier charges", 3, 124000, 88, "TCS", 1],
  ["Workshop electricity", 8, 178000, 62, "LESCO", 2],
  ["Chocolate stock", 1, 720000, 55, "Sweet Source", 2],
  ["Part-time helper", 9, 600000, 33, "Sana", 1],
  ["Printed gift boxes", 4, 265000, 22, "BoxWorks", 2],
  ["Frames and glass", 2, 310000, 12, "Frame House", 3],
  ["Courier charges", 3, 88000, 7, "Leopards", 1],
  ["Design software", 11, 42000, 2, "Canva", 5],
];

// A one-page PDF that says what it is, used as the sample payment proof.
const SAMPLE_PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 360 240]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>endobj
4 0 obj<</Length 128>>stream
BT /F 18 Tf 32 180 Td (SAMPLE - not a real payment) Tj 0 -32 Td /F 12 Tf (Bank transfer proof for the sample data set) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;

const isEmpty = (db: D1Database) =>
  db.prepare("SELECT 1 FROM orders UNION ALL SELECT 1 FROM transactions UNION ALL SELECT 1 FROM expenses LIMIT 1").first();

export async function loadDemo(env: Env, user: User) {
  const db = env.DB;
  if (await isEmpty(db)) fail(409, "Sample data can only be loaded into an empty dashboard.");
  // Times are spread through the business day but never in the future.
  const at = (ago: number, minutes = 0) => new Date(Date.now() - ago * 86_400_000 - 3_600_000 + minutes * 60_000).toISOString();
  const uid = () => crypto.randomUUID();

  const customers = PEOPLE.map(([name, phone, email, address]) => ({ id: uid(), name, phone, email, address, at: at(172) }));
  const orders: Record<string, unknown>[] = [], items: Record<string, unknown>[] = [], receipts: Record<string, unknown>[] = [], logs: Record<string, unknown>[] = [];
  const txns: { id: string; at: string; [k: string]: unknown }[] = [];
  let proofTxn = "";

  ORDERS.forEach((o, index) => {
    const id = uid(), person = customers[o.person], when = at(o.ago), ref = `ORD-${1001 + index}`;
    const lines = o.items.map(([key, quantity], position) => ({ order: id, position, name: ITEMS[key][0], quantity, price: ITEMS[key][1] }));
    const subtotal = lines.reduce((sum, l) => sum + l.quantity * l.price, 0);
    const total = subtotal - (o.discount ?? 0) + (o.charges ?? 0);
    items.push(...lines);
    orders.push({ id, seq: 1001 + index, customer: person.id, name: person.name, phone: person.phone, email: person.email, address: person.address, at: when, status: o.status, subtotal, discount: o.discount ?? 0, charges: o.charges ?? 0 });
    receipts.push({ id: uid(), kind: "order", order: id, at: when });
    logs.push({ at: when, event: "order_created", type: "order", entity: id, order: id, ref, party: person.name, amount: total });
    if (o.status === "cancelled") logs.push({ at: at(o.ago, 30), event: "order_cancelled", type: "order", entity: id, order: id, ref, party: person.name, amount: total });
    let received = 0;
    for (const p of o.pays) {
      const txn = uid(), paidAt = at(p.ago, 10);
      const kind = p.refund ? "refund" : received + p.amount < total ? "partial_payment" : received ? "final_payment" : "payment";
      if (!p.refund && !p.pending) received += p.amount;
      txns.push({ id: txn, at: paidAt, order: id, customer: person.id, party: person.name, kind, direction: p.refund ? -1 : 1, amount: p.amount, status: p.pending ? "pending" : "completed", method: p.method, reference: p.method === 1 ? "" : `SAMPLE-${4100 + txns.length}` });
      if (!p.pending) receipts.push({ id: uid(), kind: p.refund ? "refund" : "payment", txn, at: paidAt });
      if (p.proof) proofTxn = txn;
    }
    if (o.status === "completed") logs.push({ at: at(o.ago - 0.5), event: "order_completed", type: "order", entity: id, order: id, ref, party: person.name, amount: total });
  });
  txns.sort((a, b) => a.at.localeCompare(b.at));
  txns.forEach((t, i) => {
    const event = t.kind === "refund" ? "refund_issued" : t.status === "pending" ? "payment_pending" : t.kind === "partial_payment" ? "partial_payment_received" : "payment_received";
    logs.push({ at: t.at, event, type: "transaction", entity: t.id, order: t.order, ref: `TXN-${1001 + i}`, party: t.party, amount: t.amount });
  });
  const expenses = [...EXPENSES].map(([name, category, amount, ago, vendor, method], i) => ({ id: uid(), seq: 1001 + i, name, category, amount, at: at(ago, 5), vendor, method }));
  for (const e of expenses) {
    receipts.push({ id: uid(), kind: "expense", expense: e.id, at: e.at });
    logs.push({ at: e.at, event: "expense_recorded", type: "expense", entity: e.id, ref: `EXP-${e.seq}`, party: e.vendor, amount: e.amount });
  }
  const byTime = (a: Record<string, unknown>, b: Record<string, unknown>) => String(a.at).localeCompare(String(b.at));
  receipts.sort(byTime);
  logs.sort(byTime);

  const v = (k: string) => `value ->> '${k}'`;
  await db.batch([
    db.prepare(`INSERT INTO customers (id, name, phone, email, address, is_demo, created_at, updated_at) SELECT ${v("id")}, ${v("name")}, ${v("phone")}, ${v("email")}, ${v("address")}, 1, ${v("at")}, ${v("at")} FROM json_each(?)`).bind(JSON.stringify(customers)),
    // Payments are inserted while the orders are still open, then the final statuses are applied, exactly as it happens in real use.
    db.prepare(`INSERT INTO orders (id, seq, customer_id, customer_name, customer_phone, customer_email, customer_address, order_date, status, subtotal_minor, discount_minor, charges_minor, is_demo, created_by, created_at, updated_at)
      SELECT ${v("id")}, ${v("seq")}, ${v("customer")}, ${v("name")}, ${v("phone")}, ${v("email")}, ${v("address")}, ${v("at")}, 'pending', ${v("subtotal")}, ${v("discount")}, ${v("charges")}, 1, ?2, ${v("at")}, ${v("at")} FROM json_each(?1)`).bind(JSON.stringify(orders), user.id),
    db.prepare(`INSERT INTO order_items (order_id, position, name, quantity, unit_price_minor) SELECT ${v("order")}, ${v("position")}, ${v("name")}, ${v("quantity")}, ${v("price")} FROM json_each(?)`).bind(JSON.stringify(items)),
    db.prepare(`INSERT INTO transactions (id, seq, order_id, customer_id, kind, direction, amount_minor, status, payment_method_id, reference, occurred_at, is_demo, created_by, created_at, updated_at)
      SELECT ${v("id")}, 1001 + key, ${v("order")}, ${v("customer")}, ${v("kind")}, ${v("direction")}, ${v("amount")}, ${v("status")}, ${v("method")}, ${v("reference")}, ${v("at")}, 1, ?2, ${v("at")}, ${v("at")} FROM json_each(?1)`).bind(JSON.stringify(txns), user.id),
    db.prepare(`UPDATE orders SET status = (SELECT ${v("status")} FROM json_each(?1) WHERE ${v("id")} = orders.id),
      status_before_refund = 'completed',
      completed_at = (SELECT CASE WHEN ${v("status")} = 'completed' THEN ${v("at")} END FROM json_each(?1) WHERE ${v("id")} = orders.id) WHERE is_demo = 1`).bind(JSON.stringify(orders)),
    db.prepare(`INSERT INTO expenses (id, seq, name, category_id, amount_minor, occurred_at, payment_method_id, vendor, is_demo, created_by, created_at, updated_at)
      SELECT ${v("id")}, ${v("seq")}, ${v("name")}, ${v("category")}, ${v("amount")}, ${v("at")}, ${v("method")}, ${v("vendor")}, 1, ?2, ${v("at")}, ${v("at")} FROM json_each(?1)`).bind(JSON.stringify(expenses), user.id),
    db.prepare(`INSERT INTO receipts (id, seq, kind, order_id, transaction_id, expense_id, is_demo, created_at) SELECT ${v("id")}, 1001 + key, ${v("kind")}, ${v("order")}, ${v("txn")}, ${v("expense")}, 1, ${v("at")} FROM json_each(?)`).bind(JSON.stringify(receipts)),
    db.prepare(`INSERT INTO audit_logs (at, event, entity_type, entity_id, order_id, ref, party, amount_minor, user_name, is_demo)
      SELECT ${v("at")}, ${v("event")}, ${v("type")}, ${v("entity")}, ${v("order")}, ${v("ref")}, ${v("party")}, ${v("amount")}, ?2, 1 FROM json_each(?1)`).bind(JSON.stringify(logs), user.name),
  ]);

  if (env.FILES && proofTxn) {
    const id = uid(), key = `transaction/${proofTxn}/${id}`;
    await env.FILES.put(key, SAMPLE_PDF, { httpMetadata: { contentType: "application/pdf" } });
    await db
      .prepare("INSERT INTO file_attachments (id, r2_key, file_name, mime_type, size_bytes, category, transaction_id, is_demo, uploaded_by, created_at) VALUES (?, ?, 'sample-transfer-proof.pdf', 'application/pdf', ?, 'payment_proof', ?, 1, ?, ?)")
      .bind(id, key, SAMPLE_PDF.length, proofTxn, user.id, at(9, 12))
      .run();
  }
}

export async function removeDemo(env: Env) {
  const db = env.DB;
  const keys = (await db.prepare("SELECT r2_key FROM file_attachments WHERE is_demo = 1").all<{ r2_key: string }>()).results.map((r) => r.r2_key);
  await db.batch([
    ...["file_attachments", "receipts", "transactions", "orders", "expenses", "audit_logs"].map((table) => db.prepare(`DELETE FROM ${table} WHERE is_demo = 1`)),
    // A sample customer who has since placed a real order is kept.
    db.prepare("DELETE FROM customers WHERE is_demo = 1 AND NOT EXISTS (SELECT 1 FROM orders WHERE customer_id = customers.id) AND NOT EXISTS (SELECT 1 FROM transactions WHERE customer_id = customers.id)"),
    db.prepare("UPDATE customers SET is_demo = 0 WHERE is_demo = 1"),
  ]);
  if (keys.length) await env.FILES?.delete(keys);
}
