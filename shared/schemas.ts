import { z } from "zod";
import { CURRENCIES } from "./money";

const text = (max: number) => z.string().trim().max(max);
const required = (max: number, label: string) => z.string().trim().min(1, `${label} is required`).max(max);
const MAX_AMOUNT = 10_000_000_000; // 100 million in major units
const amount = z.number().int().positive("Enter an amount above zero").max(MAX_AMOUNT, "That amount is too large");
const amountOrZero = z.number().int().min(0).max(MAX_AMOUNT, "That amount is too large");
const timestamp = z.string().datetime("Enter a valid date and time");
const id = z.string().uuid();
const email = z.union([z.literal(""), z.string().trim().email("Enter a valid email address").max(200)]);
const derivedKey = z.string().regex(/^[0-9a-f]{64}$/);

export const loginSchema = z.object({ email: z.string().trim().email().max(200), key: derivedKey });
export const setupSchema = loginSchema.extend({ name: required(100, "Name"), code: z.string().min(1).max(200) });
export const passwordSchema = z.object({ currentKey: derivedKey, newKey: derivedKey });
export const profileSchema = z.object({ name: required(100, "Name") });

export const paymentSchema = z.object({
  id, amount, methodId: z.number().int(), occurredAt: timestamp, status: z.enum(["completed", "pending"]).default("completed"),
  reference: text(120).default(""), notes: text(1000).default(""),
});
export const refundSchema = paymentSchema.omit({ status: true });
export const adjustmentSchema = refundSchema.extend({ direction: z.union([z.literal(1), z.literal(-1)]), customerId: id.nullable().default(null) });
export const voidSchema = z.object({ reason: required(300, "A reason") });

const orderBase = z.object({
  customer: z.object({ id: id.nullable().default(null), name: required(120, "Customer name"), phone: text(40).default(""), email: email.default(""), address: text(400).default("") }),
  orderDate: timestamp,
  status: z.enum(["pending", "processing", "completed", "cancelled"]),
  notes: text(2000).default(""),
  items: z.array(z.object({
    name: required(160, "Product or service name"), description: text(500).default(""),
    quantity: z.number().int().min(1, "Quantity must be at least 1").max(100_000), unitPrice: amountOrZero,
  })).min(1, "Add at least one item").max(100),
  discount: amountOrZero.default(0),
  charges: amountOrZero.default(0),
});
export const orderCreateSchema = orderBase.extend({ id, payment: paymentSchema.nullable().default(null) });
export const orderUpdateSchema = orderBase.omit({ status: true });
export const statusSchema = z.object({ status: z.enum(["pending", "processing", "completed", "cancelled"]) });

export const expenseSchema = z.object({
  id, name: required(160, "Expense name"), description: text(1000).default(""), categoryId: z.number().int(), amount, occurredAt: timestamp,
  methodId: z.number().int().nullable().default(null), vendor: text(160).default(""), reference: text(120).default(""), notes: text(1000).default(""),
});
export const customerSchema = z.object({ name: required(120, "Customer name"), phone: text(40), email, address: text(400) });
export const optionSchema = z.object({ name: required(60, "Name") });
export const optionPatchSchema = z.object({ isActive: z.boolean() });
export const settingsSchema = z.object({
  business_name: required(80, "Business name"), business_phone: text(40), business_email: email, business_address: text(300), receipt_footer: text(200),
  currency: z.string().refine((c) => c in CURRENCIES, "Unsupported currency"),
  timezone: z.string().refine((tz) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } }, "Unknown timezone"),
});

export type OrderCreate = z.input<typeof orderCreateSchema>;
export type OrderUpdate = z.input<typeof orderUpdateSchema>;
export type PaymentInput = z.input<typeof paymentSchema>;
export type AdjustmentInput = z.input<typeof adjustmentSchema>;
export type ExpenseInput = z.input<typeof expenseSchema>;
export type CustomerInput = z.input<typeof customerSchema>;
