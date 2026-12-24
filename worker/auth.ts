import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Context } from "hono";
import { loginSchema, passwordSchema, profileSchema, setupSchema } from "../shared/schemas";
import type { Session, User } from "../shared/types";
import { now } from "./db";
import type { App } from "./env";
import { body, fail } from "./http";

const COOKIE = "__Host-session";
const SESSION_DAYS = 14;
const ATTEMPT_LIMIT = 8;
const ATTEMPT_WINDOW_MS = 15 * 60_000;

const hex = (bytes: ArrayBuffer | Uint8Array) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const randomHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (text: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// The browser stretches the password with 600,000 rounds of PBKDF2 (src/lib/password.ts) and sends only the result.
// That result is salted and hashed again here, so neither the password nor a usable login key is ever stored.
async function hashKey(key: string, salt: string): Promise<string> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 10_000 }, material, 256));
}

async function limitAttempts(c: Context<App>, buckets: string[]) {
  const since = new Date(Date.now() - ATTEMPT_WINDOW_MS).toISOString();
  const marks = buckets.map(() => "?").join(",");
  const [, count] = await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM login_attempts WHERE at < ?").bind(since),
    c.env.DB.prepare(`SELECT MAX(n) AS n FROM (SELECT COUNT(*) AS n FROM login_attempts WHERE bucket IN (${marks}) GROUP BY bucket)`).bind(...buckets),
  ]);
  if (((count.results[0] as { n: number | null }).n ?? 0) >= ATTEMPT_LIMIT) fail(429, "Too many attempts. Wait 15 minutes and try again.");
}
const recordFailure = (c: Context<App>, buckets: string[]) =>
  c.env.DB.batch(buckets.map((b) => c.env.DB.prepare("INSERT INTO login_attempts (bucket, at) VALUES (?, ?)").bind(b, now())));

const ip = (c: Context) => c.req.header("cf-connecting-ip") ?? "local";

async function startSession(c: Context<App>, userId: string) {
  const token = randomHex(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now()),
    c.env.DB.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").bind(await sha256(token), userId, now(), expires.toISOString()),
  ]);
  setCookie(c, COOKIE, token, { path: "/", httpOnly: true, secure: true, sameSite: "Strict", expires });
}

async function currentUser(c: Context<App>): Promise<User | null> {
  const token = getCookie(c, COOKIE);
  if (!token) return null;
  return c.env.DB
    .prepare("SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?")
    .bind(await sha256(token), now())
    .first<User>();
}

export const requireUser = createMiddleware<App>(async (c, next) => {
  const user = await currentUser(c);
  if (!user) fail(401, "Please sign in.");
  c.set("user", user);
  await next();
});

/** Blocks cross-site writes. SameSite=Strict already stops most of them; this covers the rest. */
export const sameOrigin = createMiddleware<App>(async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin");
    if (!origin || new URL(origin).host !== new URL(c.req.url).host) fail(403, "Request blocked.");
  }
  await next();
});

const hasOwner = async (db: D1Database) => !!(await db.prepare("SELECT 1 FROM users WHERE password_hash <> '' LIMIT 1").first());

export const publicAuth = new Hono<App>()
  .get("/session", async (c) => {
    const user = await currentUser(c);
    return c.json<Session>({ user, needsSetup: !user && !(await hasOwner(c.env.DB)) });
  })
  .post("/setup", async (c) => {
    const input = await body(c, setupSchema);
    const buckets = [`setup:${ip(c)}`];
    await limitAttempts(c, buckets);
    if (await hasOwner(c.env.DB)) fail(409, "This dashboard already has an owner. Sign in instead.");
    if (!c.env.SETUP_CODE) fail(503, "The SETUP_CODE secret has not been set on the Worker yet.");
    if (!safeEqual(await sha256(input.code.trim()), await sha256(c.env.SETUP_CODE))) {
      await recordFailure(c, buckets);
      fail(403, "That setup code is not correct.");
    }
    const salt = randomHex(16);
    const hash = await hashKey(input.key, salt);
    // The condition is repeated inside the statement, so two simultaneous requests can't both become the owner.
    // After a password reset (see docs) the existing owner row is reused, which keeps old records attributed.
    const id = crypto.randomUUID();
    const row = await c.env.DB
      .prepare(
        `INSERT INTO users (id, email, name, password_hash, password_salt, created_at, updated_at)
         SELECT COALESCE((SELECT id FROM users LIMIT 1), ?1), ?2, ?3, ?4, ?5, ?6, ?6 WHERE NOT EXISTS (SELECT 1 FROM users WHERE password_hash <> '')
         ON CONFLICT (id) DO UPDATE SET email = ?2, name = ?3, password_hash = ?4, password_salt = ?5, updated_at = ?6
         RETURNING id`,
      )
      .bind(id, input.email.toLowerCase(), input.name, hash, salt, now())
      .first<{ id: string }>();
    if (!row) fail(409, "This dashboard already has an owner. Sign in instead.");
    await startSession(c, row.id);
    return c.json({ ok: true });
  })
  .post("/login", async (c) => {
    const input = await body(c, loginSchema);
    const buckets = [`ip:${ip(c)}`, `email:${input.email.toLowerCase()}`];
    await limitAttempts(c, buckets);
    const user = await c.env.DB.prepare("SELECT id, password_hash, password_salt FROM users WHERE email = ? AND password_hash <> ''").bind(input.email).first<{ id: string; password_hash: string; password_salt: string }>();
    const hash = await hashKey(input.key, user?.password_salt ?? "no-such-user");
    if (!user || !safeEqual(hash, user.password_hash)) {
      await recordFailure(c, buckets);
      fail(401, "That email and password don't match.");
    }
    await startSession(c, user.id);
    return c.json({ ok: true });
  })
  .post("/logout", async (c) => {
    const token = getCookie(c, COOKIE);
    if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
    deleteCookie(c, COOKIE, { path: "/", secure: true });
    return c.json({ ok: true });
  });

export const account = new Hono<App>()
  .put("/profile", async (c) => {
    const { name } = await body(c, profileSchema);
    await c.env.DB.prepare("UPDATE users SET name = ?, updated_at = ? WHERE id = ?").bind(name, now(), c.var.user.id).run();
    return c.json({ ok: true });
  })
  .put("/password", async (c) => {
    const input = await body(c, passwordSchema);
    const buckets = [`password:${c.var.user.id}`];
    await limitAttempts(c, buckets);
    const user = await c.env.DB.prepare("SELECT password_hash, password_salt FROM users WHERE id = ?").bind(c.var.user.id).first<{ password_hash: string; password_salt: string }>();
    if (!user || !safeEqual(await hashKey(input.currentKey, user.password_salt), user.password_hash)) {
      await recordFailure(c, buckets);
      fail(403, "Your current password is not correct.");
    }
    const salt = randomHex(16);
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?").bind(await hashKey(input.newKey, salt), salt, now(), c.var.user.id),
      c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(c.var.user.id),
    ]);
    await startSession(c, c.var.user.id);
    return c.json({ ok: true });
  });
