import { Calculator, Clock3, Coins, Plus, ShoppingBag, TrendingUp, Wallet } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { addDays, addMonths, bucketStart, daysBetween, type Bucket } from "../../shared/time";
import type { Analytics, OrderRow, Page, Txn } from "../../shared/types";
import { Mascot } from "../components/brand";
import { CompareChart, Legend, ProfitChart, RevenueChart, StatusBar } from "../components/charts";
import { Delta } from "../components/Delta";
import { Badge, ButtonLink, Card, cx, EmptyState, LoadError, PageHeader, PageSkeleton, Segmented, Select, Skeleton, useFilters, Figure } from "../components/ui";
import { qs, useApi } from "../lib/api";
import { useApp } from "../lib/app";
import { ORDER_STATUS, PAYMENT_STATUS, TXN_KIND } from "../lib/labels";
import { RANGE_LABEL, rangeOf, type RangeKey } from "../lib/ranges";

const PRESETS = ["today", "7d", "30d", "month", "last_month", "year", "all"] as const;
const WINDOW: Record<Bucket, string> = { day: "Last 30 days", week: "Last 12 weeks", month: "Last 12 months", year: "Last 5 years" };

function trendStart(bucket: Bucket, today: string) {
  if (bucket === "day") return addDays(today, -29);
  if (bucket === "week") return addDays(bucketStart(today, "week"), -77);
  return bucket === "month" ? addMonths(today, -11) : addMonths(`${today.slice(0, 4)}-01-01`, -48);
}

const Stat = ({ label, value, icon, className, children }: { label: string; value: string | number; icon: ReactNode; className?: string; children?: ReactNode }) => (
  <div className={cx("flex min-w-0 flex-col justify-between gap-5 p-5 sm:p-6", className)}>
    <p className="flex items-center justify-between gap-2 font-medium">{label} <span className="opacity-70 [&_svg]:size-[18px]">{icon}</span></p>
    <div>
      <Figure size={32} count>{String(value)}</Figure>
      <div className="mt-2.5 min-h-4">{children}</div>
    </div>
  </div>
);

export default function Overview() {
  const { money, date, today, isEmpty } = useApp();
  const filters = useFilters();
  const [bucket, setBucket] = useState<Bucket>("month");
  const key = (PRESETS as readonly string[]).includes(filters.values.range ?? "") ? (filters.values.range as (typeof PRESETS)[number]) : "month";
  const range = rangeOf(key, today());
  const summary = useApi<Analytics>(`/analytics${qs({ from: range.from, to: range.to, bucket: key === "all" ? "year" : undefined })}`);
  const trend = useApi<Analytics>(`/analytics${qs({ from: trendStart(bucket, today()), to: today(), bucket })}`);
  const orders = useApi<Page<OrderRow>>("/orders");
  const txns = useApi<Page<Txn>>("/transactions");

  const actions = (
    <>
      <Select aria-label="Period" value={key} onChange={(e) => filters.set({ range: e.target.value })} className="w-auto">
        {PRESETS.map((k) => <option key={k} value={k}>{RANGE_LABEL[k as RangeKey]}</option>)}
      </Select>
      <ButtonLink to="/orders/new"><Plus /> Add order</ButtonLink>
    </>
  );

  if (summary.error) return <LoadError error={summary.error} retry={summary.refetch} />;
  if (!summary.data) return <PageSkeleton />;
  if (isEmpty) {
    return (
      <>
        <PageHeader title="Overview" />
        <Card>
          <EmptyState title="Ready when you are" action={<div className="flex flex-wrap justify-center gap-2"><ButtonLink to="/orders/new"><Plus /> Add your first order</ButtonLink><ButtonLink to="/settings#sample" variant="outline">Try it with sample data</ButtonLink></div>}>
            Add an order or an expense, and your revenue, spending and profit will show up here.
          </EmptyState>
        </Card>
      </>
    );
  }

  const { totals: t, previous: p, now } = summary.data;
  const days = daysBetween(summary.data.from, summary.data.to) + 1;
  const held = [
    now.outstanding > 0 && ["Customers still owe you", now.outstanding, "/orders?owing=1"],
    now.deposits > 0 && ["Deposits on pending orders, not counted yet", now.deposits, "/orders?status=pending"],
    now.pendingPayments > 0 && ["Payments waiting to be confirmed", now.pendingPayments, "/transactions?status=pending"],
    now.heldOnCancelled > 0 && ["Held on cancelled orders", now.heldOnCancelled, "/orders?status=cancelled"],
    t.refunds > 0 && [`Refunded, ${RANGE_LABEL[key].toLowerCase()}`, t.refunds, "/transactions?kind=refund"],
  ].filter(Boolean) as [string, number, string][];

  return (
    <>
      <PageHeader title="Overview" description={key === "all" ? "Everything recorded so far." : `${date(`${summary.data.from}T12:00:00Z`)} to ${date(`${summary.data.to}T12:00:00Z`)}`} actions={actions} />

      <section aria-label="Summary" className={cx("grid overflow-hidden stagger rounded-[20px] border border-line/80 shadow-lift transition-opacity duration-300 md:grid-cols-6 xl:grid-cols-12", summary.isPlaceholderData && "opacity-60")}>
        <div className="fill-horizon min-h-60 p-6 text-ink sm:p-8 md:col-span-6">
          <p className="flex items-center gap-2 font-medium"><TrendingUp className="size-[18px] opacity-80" /> Net profit</p>
          <Figure className="mt-9 max-w-[70%] sm:max-w-[62%]" size={60} count>{money(t.profit)}</Figure>
          <div className="mt-4 max-w-[70%]"><Delta now={t.profit} before={p?.profit} days={days} /></div>
          <Mascot className="bob absolute right-3 bottom-3 w-24 sm:right-6 sm:w-40" ink="#14283C" paper="#FBFDFF" />
        </div>
        <Stat label="Total revenue" value={money(t.revenue)} icon={<Coins />} className="bg-mist md:col-span-3"><Delta now={t.revenue} before={p?.revenue} days={days} /></Stat>
        <Stat label="Total expenses" value={money(t.expenses)} icon={<Wallet />} className="fill-pistachio text-ink md:col-span-3"><Delta now={t.expenses} before={p?.expenses} days={days} /></Stat>
        <Stat label="Total orders" value={t.orders} icon={<ShoppingBag />} className="border-t border-line/80 bg-card md:col-span-2 xl:col-span-4"><Delta now={t.orders} before={p?.orders} days={days} /></Stat>
        <Stat label="Pending orders" value={now.pendingOrders} icon={<Clock3 />} className="border-t border-line/80 bg-card md:col-span-2 md:border-l xl:col-span-4"><Link to="/orders?status=pending" className="text-xs text-blue hover:underline">Waiting for you right now</Link></Stat>
        <Stat label="Average order value" value={money(t.aov)} icon={<Calculator />} className="border-t border-line/80 bg-card md:col-span-2 md:border-l xl:col-span-4"><Delta now={t.aov} before={p?.aov} days={days} /></Stat>
      </section>

      {held.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-1 px-1 text-[13px]">
          {held.map(([label, amount, to]) => <li key={label}><Link to={to} className="inline-flex min-h-8 items-center gap-2 text-muted hover:text-blue">{label} <span className="num font-semibold text-ink">{money(amount)}</span></Link></li>)}
        </ul>
      )}

      <div className="mt-12 mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl">How it's going</h2>
          <p className="text-muted">{WINDOW[bucket]}</p>
        </div>
        <Segmented label="Group by" value={bucket} onChange={setBucket} options={[["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"], ["year", "Yearly"]]} />
      </div>
      <div className={cx("stagger grid gap-5 transition-opacity duration-300 lg:grid-cols-6", trend.isPlaceholderData && "opacity-60")}>
        <Card title="Revenue" className="lg:col-span-4">{trend.data ? <RevenueChart data={trend.data.series} bucket={trend.data.bucket} /> : <Skeleton className="h-80" />}</Card>
        <Card title="Orders by status" action={<span className="text-xs text-muted">{RANGE_LABEL[key]}</span>} className="lg:col-span-2"><StatusBar counts={t.byStatus} /></Card>
        <Card title="Revenue and expenses" action={<Legend />} className="lg:col-span-3">{trend.data ? <CompareChart data={trend.data.series} bucket={trend.data.bucket} /> : <Skeleton className="h-64" />}</Card>
        <Card title="Net profit" className="lg:col-span-3">{trend.data ? <ProfitChart data={trend.data.series} bucket={trend.data.bucket} /> : <Skeleton className="h-64" />}</Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card title="Recent orders" action={<Link to="/orders" className="text-[13px] font-medium text-blue hover:underline">All orders</Link>} flush>
          <ul className="pb-2">
            {orders.data?.rows.slice(0, 6).map((o) => (
              <li key={o.id} className="border-t border-line/60">
                <Link to={`/orders/${o.id}`} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 px-5 py-3 transition-colors duration-150 hover:bg-mist/30 sm:px-6">
                  <span className="truncate font-medium">{o.customer_name}</span>
                  <span className="num text-right font-medium">{money(o.total_minor)}</span>
                  <span className="text-xs text-muted">{o.order_no}, {date(o.order_date)}</span>
                  <span className="flex justify-end gap-1.5"><Badge value={PAYMENT_STATUS[o.payment_status]} /><Badge value={ORDER_STATUS[o.status]} /></span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Recent transactions" action={<Link to="/transactions" className="text-[13px] font-medium text-blue hover:underline">All transactions</Link>} flush>
          <ul className="pb-2">
            {txns.data?.rows.slice(0, 6).map((x) => (
              <li key={x.id} className="border-t border-line/60">
                <Link to={`/transactions/${x.id}`} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 px-5 py-3 transition-colors duration-150 hover:bg-mist/30 sm:px-6">
                  <span className="truncate font-medium">{x.customer_name ?? TXN_KIND[x.kind]}</span>
                  <span className={cx("num text-right font-medium", x.status === "voided" && "text-muted line-through")}>{money(x.amount_minor * x.direction)}</span>
                  <span className="flex min-h-6 items-center text-xs text-muted">{TXN_KIND[x.kind]}{x.status !== "completed" && `, ${x.status}`}</span>
                  <span className="flex items-center justify-end text-xs text-muted">{date(x.occurred_at)}</span>
                </Link>
              </li>
            ))}
            {txns.data && !txns.data.rows.length && <li className="px-6 py-8 text-center text-muted">Payments show up here once you record one on an order.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
