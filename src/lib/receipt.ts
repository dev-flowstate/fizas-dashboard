import { formatMoney } from "../../shared/money";
import type { ReceiptDoc, Settings } from "../../shared/types";
import { ORDER_STATUS, PAYMENT_STATUS, RECEIPT_KIND, txnStatus } from "./labels";

export type ReceiptLine = { label: string; value: string; strong?: boolean };
export type ReceiptModel = {
  title: string; number: string; stamp: string | null;
  business: { name: string; lines: string[] };
  party: { heading: string; name: string; lines: string[] };
  meta: ReceiptLine[];
  items: { name: string; description: string; quantity: string; price: string; total: string }[];
  totals: ReceiptLine[];
  hero: ReceiptLine;
  details: ReceiptLine[];
  footer: string;
};

/** What a receipt says. The screen, the printer and the PDF all draw this same model. */
export function receiptModel(doc: ReceiptDoc, settings: Settings): ReceiptModel {
  const money = (n: number) => formatMoney(n, settings.currency);
  const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: settings.timezone, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
  const { receipt, order, transaction: t, expense: e } = doc;
  const lines = (...values: (string | null | undefined)[]) => values.filter((v): v is string => !!v);
  const rows = (...values: (ReceiptLine | false | null | undefined)[]) => values.filter((v): v is ReceiptLine => !!v && v.value !== "");
  const base = {
    title: RECEIPT_KIND[receipt.kind], number: receipt.receipt_no, footer: settings.receipt_footer,
    business: { name: settings.business_name, lines: lines(settings.business_address, settings.business_phone, settings.business_email) },
  };

  if (e) {
    return {
      ...base, stamp: e.deleted_at ? "Deleted" : null, items: [], totals: [], footer: "",
      party: { heading: "Paid to", name: e.vendor || "Not recorded", lines: [] },
      meta: rows({ label: "Expense", value: e.expense_no }, { label: "Date", value: when(e.occurred_at) }),
      hero: { label: "Amount spent", value: money(e.amount_minor) },
      details: rows({ label: "Expense", value: e.name }, { label: "Description", value: e.description }, { label: "Category", value: e.category }, { label: "Payment method", value: e.method ?? "" }, { label: "Reference", value: e.reference }, { label: "Notes", value: e.notes }),
    };
  }

  const party = order
    ? { heading: receipt.kind === "refund" ? "Refunded to" : receipt.kind === "payment" ? "Received from" : "Billed to", name: order.customer_name, lines: lines(order.customer_phone, order.customer_email, order.customer_address) }
    : { heading: t?.direction === -1 ? "Paid to" : "Received from", name: t?.customer_name ?? "Not recorded", lines: [] };

  if (t) {
    return {
      ...base, party, stamp: t.status === "voided" ? "Void" : null, items: [], totals: [],
      title: t.kind === "adjustment" ? "Adjustment receipt" : base.title,
      meta: rows({ label: "Transaction", value: t.txn_no }, { label: "Order", value: t.order_no ?? "" }, { label: "Date", value: when(t.occurred_at) }),
      hero: { label: t.direction === -1 ? (t.kind === "refund" ? "Amount refunded" : "Amount paid out") : "Amount received", value: money(t.amount_minor) },
      details: rows(
        order && { label: "For", value: doc.items.map((i) => `${i.quantity} × ${i.name}`).join(", ") },
        { label: "Payment method", value: t.method ?? "" }, { label: "Reference", value: t.reference }, { label: "Status", value: txnStatus(t)[0] },
        order && { label: "Order total", value: money(order.total_minor) },
        order && t.direction === 1 && { label: "Paid before this", value: money(doc.paidBefore) },
        order && t.direction === 1 && t.status !== "voided" && { label: "Balance after this", value: money(doc.balanceAfter), strong: true },
        { label: "Notes", value: t.notes },
      ),
    };
  }

  const o = order!;
  const methods = [...new Set(doc.payments.filter((p) => p.direction === 1).map((p) => p.method).filter(Boolean))].join(", ");
  return {
    ...base, party, stamp: o.status === "cancelled" || o.status === "refunded" ? ORDER_STATUS[o.status][0] : null,
    meta: rows({ label: "Order", value: o.order_no }, { label: "Order date", value: when(o.order_date) }, { label: "Payment", value: PAYMENT_STATUS[o.payment_status][0] }),
    items: doc.items.map((i) => ({ name: i.name, description: i.description, quantity: String(i.quantity), price: money(i.unit_price_minor), total: money(i.line_total_minor) })),
    totals: rows(
      { label: "Subtotal", value: money(o.subtotal_minor) },
      o.discount_minor > 0 && { label: "Discount", value: money(-o.discount_minor) },
      o.charges_minor > 0 && { label: "Additional charges", value: money(o.charges_minor) },
      { label: "Total", value: money(o.total_minor), strong: true },
      { label: "Amount paid", value: money(o.received_minor) },
      o.refunded_minor > 0 && { label: "Refunded", value: money(-o.refunded_minor) },
    ),
    hero: { label: "Balance due", value: money(o.balance_minor) },
    details: rows({ label: "Payment method", value: methods }, { label: "Notes", value: o.notes }),
  };
}
