// Integration tests for the Worker API, run against `wrangler dev` with a throwaway local D1 and R2.
// All money is in minor units (paisa). Each scenario uses its own month of 2026 so analytics figures can be worked by hand.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const PORT = 8797;
const BASE = `http://127.0.0.1:${PORT}`;
const KEY = "a".repeat(64);
const EMAIL = "owner@example.com";
const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" };
let dir, server, log = "", cookie = "";

const wrangler = (args) => `npx wrangler ${args} --config tests/wrangler.test.jsonc --persist-to "${dir}"`;
const killTree = (p) => {
  if (!p?.pid || p.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"]);
  else process.kill(-p.pid, "SIGKILL");
};

before(async () => {
  await assert.rejects(fetch(BASE), `port ${PORT} is already in use`);
  dir = mkdtempSync(join(tmpdir(), "fizas-test-"));
  const migrate = spawnSync(wrangler("d1 migrations apply DB --local"), { cwd: root, shell: true, env, encoding: "utf8", timeout: 120_000 });
  assert.equal(migrate.status, 0, migrate.stdout + migrate.stderr);
  server = spawn(wrangler(`dev --port ${PORT} --ip 127.0.0.1`), { cwd: root, shell: true, env, detached: process.platform !== "win32" });
  for (const stream of [server.stdout, server.stderr]) stream.on("data", (d) => (log = (log + d).slice(-20_000)));
  for (let i = 0; i < 240; i++) {
    if (server.exitCode !== null) break;
    try { if ((await fetch(`${BASE}/api/auth/session`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  killTree(server);
  assert.fail("wrangler dev did not start:\n" + log);
}, { timeout: 250_000 });

after(async () => {
  killTree(server);
  await new Promise((r) => setTimeout(r, 1000));
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  rmSync(join(root, "tests", ".wrangler"), { recursive: true, force: true }); // wrangler puts build scratch next to the config
});

async function api(method, path, { body, form, session = cookie, origin = BASE, headers = {} } = {}) {
  const h = { ...headers };
  if (session) h.cookie = session;
  if (method !== "GET" && origin) h.origin = origin;
  if (body !== undefined) h["content-type"] = "application/json";
  const res = await fetch(`${BASE}/api${path}`, { method, headers: h, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
}
async function ok(method, path, options, status) {
  const res = await api(method, path, options);
  assert.equal(res.status, status ?? (method === "POST" && res.status === 201 ? 201 : 200), `${method} ${path} -> ${res.status} ${JSON.stringify(res.data)}`);
  return res.data;
}
const get = (path) => ok("GET", path);
const takeCookie = (res) => res.headers.getSetCookie().find((c) => c.startsWith("__Host-session=")).split(";")[0];

const at = (day, time = "07:00:00") => `${day}T${time}.000Z`; // 12:00 in Karachi by default
const item = (quantity, unitPrice, name = "Widget") => ({ name, quantity, unitPrice });
const payment = (amount, day, extra = {}) => ({ id: randomUUID(), amount, methodId: 1, occurredAt: at(day), ...extra });
const orderBody = (day, items, extra = {}) => ({
  id: randomUUID(), customer: { name: "Test Customer" }, orderDate: at(day), status: "processing", items, ...extra,
});
async function makeOrder(day, items, extra) {
  const body = orderBody(day, items, extra);
  await ok("POST", "/orders", { body }, 201);
  return body.id;
}
const order = (id) => get(`/orders/${id}`);
const pay = (orderId, p) => api("POST", `/orders/${orderId}/payments`, { body: p });
const refund = (orderId, p) => api("POST", `/orders/${orderId}/refunds`, { body: p });
const analytics = (from, to, bucket = "") => get(`/analytics?from=${from}&to=${to}${bucket && `&bucket=${bucket}`}`);
const month = (m) => analytics(`2026-${m}-01`, `2026-${m}-28`);
const figures = (o) => ({ total: o.total_minor, received: o.received_minor, refunded: o.refunded_minor, balance: o.balance_minor, status: o.status, payment: o.payment_status });

function assertSeries(a) {
  for (const field of ["revenue", "expenses", "profit"])
    assert.equal(a.series.reduce((s, p) => s + p[field], 0), a.totals[field], `${a.from}..${a.to} by ${a.bucket}: ${field}`);
  assert.equal(a.totals.profit, a.totals.revenue - a.totals.expenses);
}

// ---------------------------------------------------------------- auth

test("setup needs the right code and works once", async () => {
  assert.deepEqual(await get("/auth/session"), { user: null, needsSetup: true });
  const body = { name: "Fiza", email: EMAIL, key: KEY, code: "wrong" };
  assert.equal((await api("POST", "/auth/setup", { body })).status, 403);
  const good = await api("POST", "/auth/setup", { body: { ...body, code: "test-code" } });
  assert.equal(good.status, 200);
  const set = good.headers.getSetCookie().join();
  for (const flag of [/HttpOnly/i, /Secure/i, /SameSite=Strict/i, /Path=\//i]) assert.match(set, flag);
  cookie = takeCookie(good);
  assert.equal((await api("POST", "/auth/setup", { body: { ...body, email: "two@example.com", code: "test-code" } })).status, 409);
  assert.equal((await get("/auth/session")).user.email, EMAIL);
});

test("login wrong and right", async () => {
  assert.equal((await api("POST", "/auth/login", { session: "", body: { email: EMAIL, key: "b".repeat(64) } })).status, 401);
  const good = await api("POST", "/auth/login", { session: "", body: { email: EMAIL, key: KEY } });
  assert.equal(good.status, 200);
  cookie = takeCookie(good);
  assert.equal((await get("/auth/session")).user.name, "Fiza");
});

const id0 = "00000000-0000-4000-8000-000000000000";
const ROUTES = [
  "PUT /account/profile", "PUT /account/password",
  "GET /orders", "POST /orders", `GET /orders/${id0}`, `PUT /orders/${id0}`, `PATCH /orders/${id0}/status`, `DELETE /orders/${id0}`,
  `POST /orders/${id0}/payments`, `POST /orders/${id0}/refunds`,
  "GET /transactions", "POST /transactions", `GET /transactions/${id0}`, `POST /transactions/${id0}/confirm`, `POST /transactions/${id0}/void`,
  "GET /expenses", "POST /expenses", `GET /expenses/${id0}`, `PUT /expenses/${id0}`, `DELETE /expenses/${id0}`,
  "GET /receipts", `GET /receipts/${id0}`,
  "GET /customers", `GET /customers/${id0}`, `PUT /customers/${id0}`,
  "POST /files", `GET /files/${id0}`, `DELETE /files/${id0}`,
  "GET /analytics", "GET /ledger", "GET /history",
  "GET /bootstrap", "PUT /settings", "POST /options/methods", "PATCH /options/methods/1", "POST /demo", "DELETE /demo",
];
async function assertAll401(session) {
  for (const route of ROUTES) {
    const [method, path] = route.split(" ");
    const res = await api(method, path, { session, body: method === "GET" ? undefined : {} });
    assert.equal(res.status, 401, route);
  }
}

test("every non-auth route is 401 without a session and after logout", async () => {
  await assertAll401("");
  const login = await api("POST", "/auth/login", { session: "", body: { email: EMAIL, key: KEY } });
  const temp = takeCookie(login);
  assert.equal((await api("GET", "/bootstrap", { session: temp })).status, 200);
  assert.equal((await api("POST", "/auth/logout", { session: temp })).status, 200);
  await assertAll401(temp);
});

test("cross-origin and origin-less writes are 403", async () => {
  for (const origin of ["https://evil.example", "http://127.0.0.1:1", ""]) {
    assert.equal((await api("POST", "/expenses", { origin, body: {} })).status, 403, `origin '${origin}'`);
    assert.equal((await api("POST", "/auth/login", { origin, body: { email: EMAIL, key: KEY } })).status, 403);
    assert.equal((await api("DELETE", "/demo", { origin })).status, 403);
  }
});

// ---------------------------------------------------------------- sample data (fresh database)

async function assertEmpty() {
  const boot = await get("/bootstrap");
  assert.equal(boot.isEmpty, true);
  assert.equal(boot.hasDemo, false);
  for (const path of ["/orders", "/transactions", "/expenses", "/receipts", "/customers"]) assert.equal((await get(path)).total, 0, path);
  const a = await analytics("all", "2027-12-31");
  assert.deepEqual([a.totals.revenue, a.totals.expenses, a.totals.orders], [0, 0, 0]);
  assert.deepEqual(a.now, { outstanding: 0, deposits: 0, heldOnCancelled: 0, pendingPayments: 0, pendingOrders: 0 });
}

test("demo: load on fresh database, consistent figures, remove leaves nothing", async () => {
  await assertEmpty();
  await ok("POST", "/demo", {}, 201);
  const boot = await get("/bootstrap");
  assert.deepEqual([boot.hasDemo, boot.isEmpty], [true, false]);
  assert.equal((await api("POST", "/demo")).status, 409);
  // Completed payments on processing/completed/refunded sample orders:
  // 1415000+410000+825000+2540000+2180000+2400000+1635000+2200000+2500000+500000 = 16605000 (the 760000 paid and refunded nets to 0)
  // Expenses: the twelve sample rows add to 3438000.
  for (const bucket of ["day", "week", "month", "year"]) {
    const a = await analytics("all", "2027-12-31", bucket);
    assert.equal(a.totals.revenue, 16605000);
    assert.equal(a.totals.received, 17365000);
    assert.equal(a.totals.refunds, 760000);
    assert.equal(a.totals.expenses, 3438000);
    assert.equal(a.totals.profit, 13167000);
    assert.equal(a.totals.orders, 16);
    assertSeries(a);
  }
  assert.equal((await get("/orders")).total, 16);
  await ok("DELETE", "/demo");
  await assertEmpty();
});

test("demo removal keeps real records", async () => {
  await ok("POST", "/demo", {}, 201);
  const sample = (await get("/customers?q=Ayesha")).rows[0];
  const real = await makeOrder("2019-01-10", [item(1, 5000)], { customer: { id: sample.id, name: sample.name } });
  const p = payment(2000, "2019-01-10");
  assert.equal((await pay(real, p)).status, 201);
  const expense = { id: randomUUID(), name: "Real expense", categoryId: 1, amount: 700, occurredAt: at("2019-01-10") };
  await ok("POST", "/expenses", { body: expense }, 201);
  await ok("DELETE", "/demo");
  assert.equal((await get("/bootstrap")).hasDemo, false);
  const kept = await order(real);
  assert.equal(kept.order.received_minor, 2000);
  assert.equal(kept.transactions.length, 1);
  assert.equal((await get(`/expenses/${expense.id}`)).expense.amount_minor, 700);
  assert.deepEqual((await get("/orders")).rows.map((r) => r.id), [real]);
  assert.equal((await get("/customers")).total, 1);
  assert.equal((await get("/receipts")).total, 3); // order, payment, expense
  // Take these out of every figure used below.
  await ok("POST", `/transactions/${p.id}/void`, { body: { reason: "test cleanup" } });
  await ok("DELETE", `/orders/${real}`);
  await ok("DELETE", `/expenses/${expense.id}`);
});

// ---------------------------------------------------------------- orders and money

test("order totals with several items, discount, charges; full payment; Karachi day boundary", async () => {
  // 2 x 150000 = 300000, 3 x 2500 = 7500 -> subtotal 307500; - 7500 + 20000 = 320000
  const id = await makeOrder("2026-03-02", [item(2, 150000, "Hamper"), item(3, 2500, "Card")], { discount: 7500, charges: 20000, orderDate: "2026-03-01T19:30:00.000Z" });
  let d = await order(id);
  assert.equal(d.order.subtotal_minor, 307500);
  assert.deepEqual(figures(d.order), { total: 320000, received: 0, refunded: 0, balance: 320000, status: "processing", payment: "unpaid" });
  assert.deepEqual(d.items.map((i) => i.line_total_minor), [300000, 7500]);
  assert.equal((await pay(id, { id: randomUUID(), amount: 320000, methodId: 2, occurredAt: "2026-03-01T19:30:00Z" })).status, 201);
  d = await order(id);
  assert.deepEqual(figures(d.order), { total: 320000, received: 320000, refunded: 0, balance: 0, status: "processing", payment: "paid" });
  assert.equal(d.transactions[0].kind, "payment");
  const second = await analytics("2026-03-02", "2026-03-02");
  assert.equal(second.totals.revenue, 320000);
  assert.equal(second.totals.orders, 1);
  const first = await analytics("2026-03-01", "2026-03-01");
  assert.equal(first.totals.revenue, 0);
  assert.equal(first.totals.orders, 0);
});

test("partial then final payment, receipts with correct balanceAfter, resubmits don't duplicate", async () => {
  const body = orderBody("2026-04-05", [item(1, 100000)]);
  await ok("POST", "/orders", { body }, 201);
  assert.equal((await api("POST", "/orders", { body })).status, 409);
  const p1 = payment(40000, "2026-04-05"), p2 = payment(60000, "2026-04-10");
  assert.equal((await pay(body.id, p1)).status, 201);
  assert.equal((await pay(body.id, p1)).status, 409);
  let d = await order(body.id);
  assert.deepEqual(figures(d.order), { total: 100000, received: 40000, refunded: 0, balance: 60000, status: "processing", payment: "partial" });
  assert.equal(d.transactions.length, 1);
  assert.equal((await pay(body.id, p2)).status, 201);
  assert.equal((await pay(body.id, p2)).status, 409);
  d = await order(body.id);
  assert.deepEqual(d.transactions.map((t) => [t.kind, t.amount_minor, t.status]), [["partial_payment", 40000, "completed"], ["final_payment", 60000, "completed"]]);
  assert.equal(d.order.balance_minor, 0);
  assert.equal((await get(`/orders?q=${d.order.order_no}`)).total, 1);
  // after 40000 of 100000: 60000 owed; after the further 60000: 0
  const r1 = await get(`/receipts/${d.transactions[0].receipt_id}`);
  const r2 = await get(`/receipts/${d.transactions[1].receipt_id}`);
  assert.deepEqual([r1.receipt.kind, r1.paidBefore, r1.balanceAfter, r1.transaction.amount_minor], ["payment", 0, 60000, 40000]);
  assert.deepEqual([r2.receipt.kind, r2.paidBefore, r2.balanceAfter], ["payment", 40000, 0]);
  const orderReceipt = await get(`/receipts/${d.receipt_id}`);
  assert.equal(orderReceipt.receipt.kind, "order");
  assert.equal(orderReceipt.order.total_minor, 100000);
  assert.equal(orderReceipt.items.length, 1);
  assert.equal((await month("04")).totals.revenue, 100000);
});

test("overpayment refused, also with two simultaneous payments", async () => {
  const id = await makeOrder("2026-05-02", [item(1, 50000)]);
  assert.equal((await pay(id, payment(50001, "2026-05-02"))).status, 409);
  assert.equal((await api("POST", "/orders", { body: orderBody("2026-05-02", [item(1, 100)], { payment: payment(101, "2026-05-02") }) })).status, 400);
  const ids = [id];
  for (let i = 0; i < 3; i++) ids.push(await makeOrder("2026-05-03", [item(1, 50000)]));
  for (const orderId of ids) {
    const results = await Promise.all([pay(orderId, payment(30000, "2026-05-04")), pay(orderId, payment(30000, "2026-05-04"))]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], JSON.stringify(results.map((r) => r.data)));
    const d = await order(orderId);
    assert.equal(d.order.received_minor, 30000);
    assert.equal(d.order.balance_minor, 20000);
    assert.equal(d.transactions.length, 1);
  }
  assert.equal((await month("05")).totals.revenue, 120000); // 4 x 30000
});

test("pending payment counts only once confirmed", async () => {
  const id = await makeOrder("2026-06-02", [item(1, 70000)]);
  const before = (await month("06")).now;
  const p = payment(70000, "2026-06-02", { status: "pending" });
  assert.equal((await pay(id, p)).status, 201);
  let d = await order(id);
  assert.deepEqual([d.order.received_minor, d.order.balance_minor], [0, 70000]);
  assert.equal(d.transactions[0].receipt_id, null);
  let a = await month("06");
  assert.deepEqual([a.totals.received, a.totals.revenue], [0, 0]);
  assert.equal(a.now.pendingPayments, before.pendingPayments + 70000);
  await ok("POST", `/transactions/${p.id}/confirm`);
  assert.equal((await api("POST", `/transactions/${p.id}/confirm`)).status, 409);
  d = await order(id);
  assert.deepEqual([d.order.received_minor, d.order.balance_minor], [70000, 0]);
  assert.ok(d.transactions[0].receipt_id);
  a = await month("06");
  assert.deepEqual([a.totals.received, a.totals.revenue], [70000, 70000]);
  assert.equal(a.now.pendingPayments, before.pendingPayments);
});

test("pending order money is a deposit until processing; cancelled orders don't count", async () => {
  const before = (await month("07")).now;
  const id = await makeOrder("2026-07-02", [item(1, 80000)], { status: "pending", payment: payment(30000, "2026-07-02") });
  let a = await month("07");
  assert.equal(a.totals.revenue, 0);
  assert.equal(a.totals.received, 0);
  assert.equal(a.now.deposits, before.deposits + 30000);
  assert.equal(a.now.pendingOrders, before.pendingOrders + 1);
  await ok("PATCH", `/orders/${id}/status`, { body: { status: "processing" } });
  a = await month("07");
  assert.equal(a.totals.revenue, 30000);
  assert.equal(a.now.deposits, before.deposits);
  assert.equal(a.totals.aov, 80000);

  const cancelled = await makeOrder("2026-07-05", [item(1, 55000, "CancelledThing")], { payment: payment(10000, "2026-07-05") });
  await ok("PATCH", `/orders/${cancelled}/status`, { body: { status: "cancelled" } });
  a = await month("07");
  assert.equal(a.totals.revenue, 30000);
  assert.equal(a.totals.aov, 80000);
  assert.equal(a.totals.byStatus.cancelled, 1);
  assert.equal(a.now.outstanding, before.outstanding + 50000); // only 80000 - 30000
  assert.equal(a.now.heldOnCancelled, before.heldOnCancelled + 10000);
  assert.ok(!a.topItems.some((i) => i.name === "CancelledThing"));
  assert.equal((await order(cancelled)).order.balance_minor, 0);
  assert.equal((await pay(cancelled, payment(1, "2026-07-05"))).status, 409);
});

test("editing an order keeps transactions untouched and logs before/after", async () => {
  const id = await makeOrder("2026-08-02", [item(1, 60000)], { payment: payment(20000, "2026-08-02") });
  const before = await order(id);
  await ok("PUT", `/orders/${id}`, { body: { customer: { id: before.order.customer_id, name: "Test Customer" }, orderDate: at("2026-08-02"), items: [item(3, 30000, "Changed")], discount: 5000, charges: 1000 } });
  const after = await order(id);
  assert.equal(after.order.total_minor, 86000); // 90000 - 5000 + 1000
  assert.equal(after.order.balance_minor, 66000);
  assert.deepEqual(after.transactions, before.transactions);
  const entry = after.history.find((h) => h.event === "order_edited");
  const details = JSON.parse(entry.details);
  assert.equal(details.before.total_minor, 60000);
  assert.equal(details.after.total_minor, 86000);
});

test("partial and full refunds", async () => {
  const id = await makeOrder("2026-09-02", [item(1, 90000)], { payment: payment(90000, "2026-09-02") });
  assert.equal((await refund(id, payment(90001, "2026-09-03"))).status, 409);
  const r1 = payment(30000, "2026-09-03");
  assert.equal((await refund(id, r1)).status, 201);
  assert.equal((await refund(id, r1)).status, 409);
  let d = await order(id);
  assert.deepEqual(figures(d.order), { total: 90000, received: 90000, refunded: 30000, balance: 0, status: "processing", payment: "paid" });
  assert.equal((await month("09")).totals.revenue, 60000);
  assert.equal((await refund(id, payment(60001, "2026-09-04"))).status, 409);
  assert.equal((await refund(id, payment(60000, "2026-09-04"))).status, 201);
  d = await order(id);
  assert.deepEqual(figures(d.order), { total: 90000, received: 90000, refunded: 90000, balance: 0, status: "refunded", payment: "refunded" });
  const a = await month("09");
  assert.deepEqual([a.totals.revenue, a.totals.received, a.totals.refunds], [0, 90000, 90000]);
  const receipt = await get(`/receipts/${d.transactions[1].receipt_id}`);
  assert.equal(receipt.receipt.kind, "refund");
  assert.equal(receipt.transaction.amount_minor, 30000);
  assert.equal((await pay(id, payment(1, "2026-09-05"))).status, 409);
});

test("void restores balance; not twice; not a refunded payment", async () => {
  const p = payment(45000, "2026-10-02");
  const id = await makeOrder("2026-10-02", [item(1, 45000)], { payment: p });
  await ok("POST", `/transactions/${p.id}/void`, { body: { reason: "mistake" } });
  assert.deepEqual(figures((await order(id)).order), { total: 45000, received: 0, refunded: 0, balance: 45000, status: "processing", payment: "unpaid" });
  assert.equal((await api("POST", `/transactions/${p.id}/void`, { body: { reason: "again" } })).status, 409);
  assert.equal((await month("10")).totals.revenue, 0);
  const p2 = payment(45000, "2026-10-03");
  assert.equal((await pay(id, p2)).status, 201);
  assert.equal((await refund(id, payment(1000, "2026-10-04"))).status, 201);
  assert.equal((await refund(id, payment(0, "2026-10-04"))).status, 400);
  assert.equal((await api("POST", `/transactions/${p2.id}/void`, { body: { reason: "has refund" } })).status, 409);
  const d = await order(id);
  assert.deepEqual([d.order.received_minor, d.order.refunded_minor], [45000, 1000]);
  assert.equal(d.transactions.find((t) => t.id === p2.id).status, "completed");
});

test("voiding the refund that closed a pending order returns it to pending", async () => {
  const id = await makeOrder("2026-11-02", [item(1, 25000)], { status: "pending", payment: payment(10000, "2026-11-02") });
  const r = payment(10000, "2026-11-03");
  assert.equal((await refund(id, r)).status, 201);
  assert.equal((await order(id)).order.status, "refunded");
  await ok("POST", `/transactions/${r.id}/void`, { body: { reason: "refund entered by mistake" } });
  const status = (await order(id)).order.status;
  const revenue = (await month("11")).totals.revenue;
  assert.deepEqual({ status, revenue }, { status: "pending", revenue: 0 });
});

test("order with payments can't be deleted; one without can, and its audit stays", async () => {
  const withPayment = await makeOrder("2026-12-01", [item(1, 1000)], { payment: payment(500, "2026-12-01") });
  assert.equal((await api("DELETE", `/orders/${withPayment}`)).status, 409);
  const id = await makeOrder("2026-12-01", [item(1, 1234)]);
  const d = await order(id);
  await ok("DELETE", `/orders/${id}`);
  assert.equal((await api("GET", `/orders/${id}`)).status, 404);
  assert.equal((await get(`/orders?q=${d.order.order_no}`)).total, 0);
  const c = await get(`/customers/${d.order.customer_id}`);
  assert.ok(!c.orders.some((o) => o.id === id));
  const events = (await get(`/history?q=${d.order.order_no}`)).rows.map((r) => r.event);
  assert.ok(events.includes("order_created") && events.includes("order_deleted"), events.join());
});

test("expenses create, edit, delete change profit", async () => {
  await makeOrder("2026-01-05", [item(1, 100000)], { payment: payment(100000, "2026-01-05") });
  const e = { id: randomUUID(), name: "Ribbon", categoryId: 4, amount: 25000, occurredAt: at("2026-01-06"), vendor: "Paper Lane" };
  await ok("POST", "/expenses", { body: e }, 201);
  assert.equal((await api("POST", "/expenses", { body: e })).status, 409);
  const check = async (expenses) => {
    const a = await month("01");
    assert.deepEqual([a.totals.revenue, a.totals.expenses, a.totals.profit], [100000, expenses, 100000 - expenses]);
    assertSeries(a);
  };
  await check(25000);
  const detail = await get(`/expenses/${e.id}`);
  const receipt = await get(`/receipts/${detail.expense.receipt_id}`);
  assert.equal(receipt.receipt.kind, "expense");
  assert.equal(receipt.expense.amount_minor, 25000);
  await ok("PUT", `/expenses/${e.id}`, { body: { ...e, amount: 40000 } });
  await check(40000);
  assert.ok((await get(`/expenses/${e.id}`)).history.some((h) => h.event === "expense_edited"));
  await ok("DELETE", `/expenses/${e.id}`);
  await check(0);
  assert.equal((await api("GET", `/expenses/${e.id}`)).status, 404);
  assert.equal((await get("/expenses?q=Ribbon")).total, 0);
});

test("analytics totals equal the sum of the series for several ranges and buckets", async () => {
  await ok("POST", "/expenses", { body: { id: randomUUID(), name: "Boundary", categoryId: 1, amount: 3300, occurredAt: "2026-03-01T19:30:00Z" } }, 201);
  const ranges = [["2026-01-01", "2026-12-31"], ["2026-03-02", "2026-03-02"], ["2026-03-15", "2026-09-20"], ["2025-11-01", "2027-02-01"], ["all", "2026-12-31"]];
  for (const [from, to] of ranges)
    for (const bucket of ["", "day", "week", "month", "year"]) {
      if (from === "all" && bucket === "day") continue; // spans years: refused by design
      const a = await analytics(from, to, bucket);
      assertSeries(a);
    }
  assert.equal((await analytics("2026-03-01", "2026-03-01")).totals.expenses, 0);
  assert.equal((await analytics("2026-03-02", "2026-03-02")).totals.expenses, 3300);
  assert.equal((await api("GET", "/analytics?from=2026-05-02&to=2026-05-01")).status, 400);
});

test("customers are auto-created, re-used and totalled", async () => {
  const customer = { name: "Sana O'Brien 100%", phone: "0300 1112223" };
  const a = await makeOrder("2026-02-02", [item(1, 30000)], { customer, payment: payment(30000, "2026-02-02") });
  await makeOrder("2026-02-03", [item(2, 10000)], { customer: { name: customer.name.toUpperCase(), phone: customer.phone }, payment: payment(5000, "2026-02-03") });
  const list = await get(`/customers?q=${encodeURIComponent("O'Brien")}`);
  assert.equal(list.total, 1);
  const c = list.rows[0];
  // 2 orders; 30000 + 5000 kept; 20000 - 5000 owing
  assert.deepEqual([c.order_count, c.spent_minor, c.outstanding_minor], [2, 35000, 15000]);
  assert.equal(c.id, (await order(a)).order.customer_id);
  const detail = await get(`/customers/${c.id}`);
  assert.deepEqual([detail.orders.length, detail.transactions.length, detail.receipts.length], [2, 2, 4]);
  await makeOrder("2026-02-04", [item(1, 1)], { customer: { name: customer.name, phone: "0399 9999999" } });
  assert.equal((await get(`/customers?q=${encodeURIComponent("O'Brien")}`)).total, 2);
});

test("search by name and order ID, including % and ' characters", async () => {
  for (const [q, expected] of [["O'Brien", 3], ["100%", 3], ["%", 3], ["'", 3], ["_", 0], ["a' OR '1'='1", 0]]) {
    assert.equal((await get(`/orders?q=${encodeURIComponent(q)}`)).total, expected, `orders q=${q}`);
    await get(`/customers?q=${encodeURIComponent(q)}`);
    await get(`/transactions?q=${encodeURIComponent(q)}`);
    await get(`/receipts?q=${encodeURIComponent(q)}`);
    await get(`/expenses?q=${encodeURIComponent(q)}`);
    await get(`/history?q=${encodeURIComponent(q)}`);
  }
  const first = (await get(`/orders?q=${encodeURIComponent("O'Brien")}`)).rows[0];
  const found = await get(`/orders?q=${first.order_no}`);
  assert.deepEqual(found.rows.map((r) => r.id), [first.id]);
});

test("search with a long customer name works", async () => {
  const name = "Muhammad Abdul Rehman Siddiqui and Sons Trading Company Lahore";
  await makeOrder("2026-02-06", [item(1, 100)], { customer: { name } });
  const res = await api("GET", `/orders?q=${encodeURIComponent(name)}`);
  assert.equal(res.status, 200, `${name.length}-character search -> ${res.status} ${JSON.stringify(res.data)}`);
  assert.equal(res.data.total, 1);
});

test("pagination", async () => {
  for (let i = 0; i < 17; i++) await makeOrder("2025-06-10", [item(1, 100 + i)], { customer: { name: "Paging Person" } });
  const one = await get("/orders?q=Paging&page=1"), two = await get("/orders?q=Paging&page=2"), three = await get("/orders?q=Paging&page=3");
  assert.deepEqual([one.total, one.pageSize, one.rows.length, two.rows.length, three.rows.length], [17, 15, 15, 2, 0]);
  assert.equal(new Set([...one.rows, ...two.rows].map((r) => r.id)).size, 17);
  assert.equal((await get("/orders?q=Paging&page=-4")).page, 1);
  assert.equal((await get("/orders?q=Paging&sort=highest")).rows[0].total_minor, 116);
});

// ---------------------------------------------------------------- files

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
function upload(parentId, bytes, name) {
  const form = new FormData();
  form.set("file", new Blob([bytes], { type: "image/png" }), name);
  form.set("parentType", "order");
  form.set("parentId", parentId);
  form.set("category", "payment_proof");
  return api("POST", "/files", { form });
}

test("files: upload, type and size checks, private identical download, delete", async () => {
  const id = await makeOrder("2025-05-10", [item(1, 100)]);
  const res = await upload(id, PNG, "proof.png");
  assert.equal(res.status, 201, JSON.stringify(res.data));
  assert.equal((await upload(id, Buffer.from("just some text, not an image"), "fake.png")).status, 415);
  const big = Buffer.alloc(10 * 1024 * 1024 + 1);
  PNG.copy(big);
  assert.equal((await upload(id, big, "big.png")).status, 413);
  assert.equal((await order(id)).files.length, 1);
  const path = `/files/${res.data.id}`;
  assert.equal((await api("GET", path, { session: "" })).status, 401);
  const download = await api("GET", path);
  assert.equal(download.status, 200);
  assert.equal(download.headers.get("content-type"), "image/png");
  assert.ok(download.data.equals(PNG));
  await ok("DELETE", path);
  assert.equal((await api("GET", path)).status, 404);
  assert.equal((await order(id)).files.length, 0);
});

test("demo load is refused when data exists", async () => {
  const before = (await get("/orders")).total;
  assert.equal((await api("POST", "/demo")).status, 409);
  assert.equal((await get("/orders")).total, before);
  assert.equal((await get("/bootstrap")).hasDemo, false);
});

// ---------------------------------------------------------------- last: locks out this IP

test("login is rate limited after 8 failures", async () => {
  // Failures count against both the email and the IP. A separate email and IP keep this from mixing with earlier tests.
  const options = { session: "", headers: { "cf-connecting-ip": "203.0.113.9" }, body: { email: "attacker@example.com", key: "c".repeat(64) } };
  const statuses = [];
  for (let i = 0; i < 9; i++) statuses.push((await api("POST", "/auth/login", options)).status);
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 401, 401, 401, 429]);
});
