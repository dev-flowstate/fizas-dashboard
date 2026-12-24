import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { account, publicAuth, requireUser, sameOrigin } from "./auth";
import type { App } from "./env";
import { databaseMessage } from "./http";
import { analytics } from "./routes/analytics";
import { customers } from "./routes/customers";
import { expenses } from "./routes/expenses";
import { files } from "./routes/files";
import { orders } from "./routes/orders";
import { receipts } from "./routes/receipts";
import { settings } from "./routes/settings";
import { transactions } from "./routes/transactions";

const app = new Hono<App>().basePath("/api");

app.use(async (c, next) => {
  await next();
  if (!c.res.headers.has("Cache-Control")) c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
});
app.use(sameOrigin);
app.route("/auth", publicAuth);

// Everything below this line needs a signed-in user.
app.use(requireUser);
app.route("/account", account);
app.route("/orders", orders);
app.route("/transactions", transactions);
app.route("/expenses", expenses);
app.route("/receipts", receipts);
app.route("/customers", customers);
app.route("/files", files);
app.route("/", analytics);
app.route("/", settings);

app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
  const message = databaseMessage(error);
  if (message) return c.json({ error: message }, 409);
  console.error(JSON.stringify({ path: c.req.path, method: c.req.method, error: error instanceof Error ? error.stack : String(error) }));
  return c.json({ error: "Something went wrong on our side. Nothing was saved." }, 500);
});

export default app;
