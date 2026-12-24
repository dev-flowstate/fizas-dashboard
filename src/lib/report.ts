import { minorToDecimal } from "../../shared/money";
import type { Analytics, Expense, Txn } from "../../shared/types";
import { bucketName } from "../components/charts";
import type { AppInfo } from "./app";
import { saveBlob, saveCsv } from "./download";
import { TXN_KIND } from "./labels";

const margin = (a: Analytics) => (a.totals.revenue > 0 ? `${((a.totals.profit / a.totals.revenue) * 100).toFixed(1)}%` : "n/a");
const fileName = (a: Analytics, ext: string) => `financial-report_${a.from}_to_${a.to}.${ext}`;

export function reportCsv(a: Analytics, ledger: { transactions: Txn[]; expenses: Expense[] }, app: AppInfo) {
  const n = minorToDecimal, t = a.totals;
  saveCsv([
    [app.settings.business_name, "Financial report"], ["From", a.from], ["To", a.to], ["Currency", app.settings.currency], ["Time zone", app.tz], [],
    ["Summary"], ["Total revenue", n(t.revenue)], ["Payments received", n(t.received)], ["Refunds", n(-t.refunds)], ["Manual adjustments", n(t.adjustments)],
    ["Total expenses", n(t.expenses)], ["Net profit", n(t.profit)], ["Profit margin", margin(a)], ["Orders", t.orders], ["Average order value", n(t.aov)], [],
    ["Period", "Revenue", "Expenses", "Net profit"], ...a.series.map((s) => [bucketName(s.key, a.bucket), n(s.revenue), n(s.expenses), n(s.profit)]), [],
    ["Expense category", "Amount", "Count"], ...a.categories.map((c) => [c.name, n(c.amount), c.count]), [],
    ["Transaction", "Date", "Order", "Customer", "Type", "Method", "Status", "Reference", "Amount"],
    ...ledger.transactions.map((x) => [x.txn_no, app.dateTime(x.occurred_at), x.order_no ?? "", x.customer_name ?? "", TXN_KIND[x.kind], x.method ?? "", x.status, x.reference, n(x.amount_minor * x.direction)]), [],
    ["Expense", "Date", "Name", "Category", "Vendor", "Method", "Reference", "Amount"],
    ...ledger.expenses.map((e) => [e.expense_no, app.dateTime(e.occurred_at), e.name, e.category, e.vendor, e.method ?? "", e.reference, n(e.amount_minor)]),
  ], fileName(a, "csv"));
}

export async function reportPdf(a: Analytics, app: AppInfo) {
  const { PdfWriter } = await import("./pdf");
  const p = await PdfWriter.create();
  const { money } = app, t = a.totals, PAPER = "#F2EFEA";
  p.band(40);
  p.text(app.settings.business_name, 18, 19, { display: true, size: 21, color: PAPER });
  p.text("Financial report", 18, 28, { size: 10, color: PAPER });
  p.text(`${app.date(`${a.from}T12:00:00Z`)} to ${app.date(`${a.to}T12:00:00Z`)}`, 192, 28, { size: 10, color: PAPER, align: "right" });
  p.y = 56;
  p.text("Net profit", 18, p.y, { size: 9, color: "#6F665D" });
  p.text(money(t.profit), 18, p.y + 11, { display: true, size: 26, color: "#0725B0" });
  p.y += 26;
  const section = (title: string) => { p.room(34); p.text(title, 18, p.y, { display: true, size: 14 }); p.y += 9; };
  p.table(["Summary", ""], [120, 54], [
    ["Payments received", money(t.received)], ["Refunds", money(-t.refunds)], ...(t.adjustments ? [["Manual adjustments", money(t.adjustments)]] : []), ["Total revenue", money(t.revenue)],
    ["Total expenses", money(t.expenses)], ["Profit margin", margin(a)], ["Orders", String(t.orders)], ["Average order value", money(t.aov)],
  ]);
  p.y += 9;
  section("Over time");
  // Quiet days would fill pages with zeros.
  const active = a.series.filter((s) => s.revenue || s.expenses);
  p.table(["Period", "Revenue", "Expenses", "Net profit"], [60, 38, 38, 38], active.map((s) => [bucketName(s.key, a.bucket), money(s.revenue), money(s.expenses), money(s.profit)]));
  if (a.categories.length) { p.y += 9; section("Expenses by category"); p.table(["Category", "Count", "Amount"], [94, 30, 50], a.categories.map((c) => [c.name, String(c.count), money(c.amount)])); }
  if (a.topItems.length) { p.y += 9; section("Most ordered"); p.table(["Product or service", "Quantity", "Orders", "Value"], [84, 26, 24, 40], a.topItems.map((i) => [i.name, String(i.quantity), String(i.orders), money(i.amount)])); }
  saveBlob(p.blob(), fileName(a, "pdf"));
}
