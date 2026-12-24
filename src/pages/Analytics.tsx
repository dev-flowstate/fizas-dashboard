import { FileSpreadsheet, FileText } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { daysBetween, type Bucket } from "../../shared/time";
import type { Analytics as Data, Expense, Txn } from "../../shared/types";
import { bucketName, CompareChart, Legend, ProfitChart, RankedBars, RevenueChart, SERIES, StatusBar } from "../components/charts";
import { Delta } from "../components/Delta";
import { Button, Card, cx, Input, LoadError, PageHeader, PageSkeleton, Segmented, Select, useFilters, useToast, Figure } from "../components/ui";
import { api, qs, useApi } from "../lib/api";
import { useApp } from "../lib/app";
import { RANGE_LABEL, rangeOf, type RangeKey } from "../lib/ranges";
import { reportCsv, reportPdf } from "../lib/report";

const KEYS: RangeKey[] = ["today", "yesterday", "7d", "30d", "month", "last_month", "year", "all", "custom"];

export default function Analytics() {
  const app = useApp();
  const { money, date, today } = app;
  const toast = useToast();
  const filters = useFilters();
  const [busy, setBusy] = useState("");
  const key = (KEYS.find((k) => k === filters.values.range) ?? "30d") as RangeKey;
  const range = key === "custom" ? { from: filters.values.from ?? today(), to: filters.values.to ?? today() } : rangeOf(key, today());
  const valid = !!range.from && !!range.to && (range.from === "all" || range.from <= range.to);
  const { data, error, refetch, isPlaceholderData } = useApi<Data>(`/analytics${qs({ ...range, bucket: filters.values.bucket })}`, valid);

  const pick = (next: RangeKey) => {
    const current = data ?? { from: today(), to: today() };
    filters.set(next === "custom" ? { range: next, from: current.from, to: current.to, bucket: "" } : { range: next, from: "", to: "", bucket: "" });
  };
  const run = async (kind: "csv" | "pdf") => {
    if (!data) return;
    setBusy(kind);
    try {
      if (kind === "pdf") await reportPdf(data, app);
      else reportCsv(data, await api<{ transactions: Txn[]; expenses: Expense[] }>(`/ledger${qs({ from: data.from, to: data.to })}`), app);
      toast("Report downloaded");
    } catch (e) {
      toast((e as Error).message, "bad");
    }
    setBusy("");
  };

  const header = (
    <>
      <PageHeader title="Analytics" description={data && `${date(`${data.from}T12:00:00Z`)} to ${date(`${data.to}T12:00:00Z`)}`}
        actions={<>
          <Button variant="outline" busy={busy === "csv"} disabled={!data} onClick={() => run("csv")}><FileSpreadsheet /> Export CSV</Button>
          <Button variant="outline" busy={busy === "pdf"} disabled={!data} onClick={() => run("pdf")}><FileText /> Export PDF</Button>
        </>} />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Select aria-label="Period" value={key} onChange={(e) => pick(e.target.value as RangeKey)} className="w-auto">{KEYS.map((k) => <option key={k} value={k}>{RANGE_LABEL[k]}</option>)}</Select>
        {key === "custom" && (
          <span className="flex items-center gap-2">
            <Input type="date" aria-label="From" value={range.from} max={range.to} onChange={(e) => filters.set({ from: e.target.value })} />
            <span className="text-muted">to</span>
            <Input type="date" aria-label="To" value={range.to} min={range.from} onChange={(e) => filters.set({ to: e.target.value })} />
          </span>
        )}
        {data && <Segmented<Bucket> label="Group by" value={data.bucket} onChange={(b) => filters.set({ bucket: b })} options={[["day", "Day"], ["week", "Week"], ["month", "Month"], ["year", "Year"]]} />}
      </div>
    </>
  );
  if (error) return <>{header}<LoadError error={error} retry={refetch} /></>;
  if (!data) return <>{header}<PageSkeleton /></>;

  const { totals: t, previous: p } = data;
  const days = daysBetween(data.from, data.to) + 1;
  const statement: [string, number, string?][] = [["Payments received", t.received], ["Refunds", -t.refunds], ["Manual adjustments", t.adjustments], ["Total revenue", t.revenue, "strong"], ["Total expenses", -t.expenses]];
  const active = data.series.filter((s) => s.revenue || s.expenses);
  const none = (text: string) => <p className="py-6 text-muted">{text}</p>;

  return (
    <>
      {header}
      <div className={cx("space-y-5 transition-opacity duration-150", isPlaceholderData && "opacity-60")}>
        <div className="grid gap-5 lg:grid-cols-6">
          <section aria-label="Profit statement" className="flex flex-col overflow-hidden rounded-card border border-line/80 bg-card lg:col-span-2">
            <dl className="flex-1 space-y-3 p-6">
              {statement.map(([label, amount, strong]) => (
                <div key={label} className={cx("flex justify-between gap-4", strong ? "border-t border-line pt-3 font-semibold" : "text-muted")}><dt>{label}</dt><dd className="num text-ink">{money(amount)}</dd></div>
              ))}
            </dl>
            <div className="printed bg-blue p-6 text-paper">
              <p>Net profit</p>
              <Figure className="mt-1 mb-2" size={38}>{money(t.profit)}</Figure>
              <Delta now={t.profit} before={p?.profit} days={days} />
              <p className="mt-4 border-t border-paper/25 pt-3 text-[13px]">{t.revenue > 0 ? `Profit margin of ${((t.profit / t.revenue) * 100).toFixed(1)}%` : "No revenue to work out a margin from"}</p>
            </div>
          </section>
          <Card title="Revenue" action={<Delta now={t.revenue} before={p?.revenue} days={days} />} className="lg:col-span-4"><RevenueChart data={data.series} bucket={data.bucket} /></Card>
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Revenue and expenses" action={<Legend />}><CompareChart data={data.series} bucket={data.bucket} /></Card>
          <Card title="Net profit"><ProfitChart data={data.series} bucket={data.bucket} /></Card>
          <Card title="Expenses by category">
            {data.categories.length ? <RankedBars fill={SERIES.expenses} rows={data.categories.map((c) => ({ name: c.name, value: c.amount, label: money(c.amount), note: `${c.count} ${c.count === 1 ? "expense" : "expenses"}` }))} /> : none("No expenses in this period.")}
          </Card>
          <Card title="Largest expenses" flush>
            {data.topExpenses.length ? (
              <ul className="pb-2">
                {data.topExpenses.map((e) => (
                  <li key={e.id} className="border-t border-line/60">
                    <Link to={`/expenses/${e.id}`} className="flex items-baseline justify-between gap-4 px-6 py-3 transition-colors duration-150 hover:bg-cream/30">
                      <span className="min-w-0"><span className="block truncate font-medium">{e.name}</span><span className="text-xs text-muted">{e.category}, {date(e.occurred_at)}</span></span>
                      <span className="num shrink-0 font-medium">{money(e.amount_minor)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <div className="px-6 pb-4">{none("No expenses in this period.")}</div>}
          </Card>
          <Card title="Orders" action={<span className="text-[13px] text-muted">{t.orders} in total, {money(t.aov)} on average</span>}><StatusBar counts={t.byStatus} /></Card>
          <Card title="Most ordered">
            {data.topItems.length ? <RankedBars fill={SERIES.revenue} rows={data.topItems.map((i) => ({ name: i.name, value: i.orders, label: `${i.orders} ${i.orders === 1 ? "order" : "orders"}`, note: `${i.quantity} sold, ${money(i.amount)}` }))} /> : none("No orders in this period.")}
          </Card>
        </div>
        <Card title="The figures" flush>
          {active.length ? (
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-card text-xs text-muted">
                  <tr className="border-b border-line">{["Period", "Revenue", "Expenses", "Net profit"].map((h, i) => <th key={h} scope="col" className={cx("px-3 py-2.5 font-medium first:pl-6 last:pr-6", i ? "text-right" : "text-left")}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {active.map((s) => (
                    <tr key={s.key} className="border-b border-line/60 last:border-0">
                      <td className="py-2.5 pr-3 pl-6">{bucketName(s.key, data.bucket)}</td>
                      {[s.revenue, s.expenses, s.profit].map((v, i) => <td key={i} className="num px-3 py-2.5 text-right whitespace-nowrap last:pr-6">{money(v)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="px-6 pb-4">{none("No money moved in this period.")}</div>}
        </Card>
      </div>
    </>
  );
}
