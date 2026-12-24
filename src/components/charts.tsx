import { Area, AreaChart, Bar, BarChart, Brush, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Bucket } from "../../shared/time";
import { ORDER_STATUSES, type OrderStatus, type SeriesPoint } from "../../shared/types";
import { useApp } from "../lib/app";
import { ORDER_STATUS } from "../lib/labels";

// Revenue is always denim and expenses always pistachio (a step deeper, so thin bars stay visible), on every chart in the app.
export const SERIES = { revenue: "#4A8CCD", expenses: "#8D972A" };
const GRID = "#D9E6F2", TEXT = "#4A6076";

const utc = (key: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(new Date(`${key}T00:00:00Z`));
/** Short axis label for a bucket. */
export const tick = (key: string, bucket: Bucket) =>
  bucket === "year" ? key.slice(0, 4) : bucket === "month" ? utc(key, { month: "short", ...(key.slice(5, 7) === "01" && { year: "2-digit" }) }) : utc(key, { day: "numeric", month: "short" });
/** Full name for tooltips and tables. */
export const bucketName = (key: string, bucket: Bucket) =>
  bucket === "year" ? key.slice(0, 4) : bucket === "month" ? utc(key, { month: "long", year: "numeric" }) : `${bucket === "week" ? "Week of " : ""}${utc(key, { day: "numeric", month: "short", year: "numeric" })}`;

const compact = (minor: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(minor / 100).replace("-", "−");

type Props = { data: SeriesPoint[]; bucket: Bucket };
const NAMES: Record<string, string> = { revenue: "Revenue", expenses: "Expenses", profit: "Net profit" };

function Tip({ active, payload, label, bucket }: { active?: boolean; payload?: readonly { dataKey?: unknown; value?: unknown; color?: string }[]; label?: unknown; bucket: Bucket }) {
  const { money } = useApp();
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-white px-3.5 py-2.5 text-[13px] shadow-float">
      <p className="mb-1 text-xs text-muted">{bucketName(String(label), bucket)}</p>
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center gap-2">
          {payload.length > 1 && <span className="size-2.5 rounded-sm" style={{ background: p.color }} />}
          {NAMES[String(p.dataKey)]} <span className="num ml-auto pl-4 font-semibold">{money(Number(p.value))}</span>
        </p>
      ))}
    </div>
  );
}

const axes = (bucket: Bucket) => [
  <CartesianGrid key="grid" vertical={false} stroke={GRID} />,
  <XAxis key="x" dataKey="key" tickFormatter={(k: string) => tick(k, bucket)} tickLine={false} axisLine={false} minTickGap={24} tickMargin={10} tick={{ fill: TEXT, fontSize: 11 }} />,
  <YAxis key="y" tickFormatter={compact} tickLine={false} axisLine={false} width={46} tick={{ fill: TEXT, fontSize: 11 }} />,
  <Tooltip key="tip" content={(p) => <Tip {...p} bucket={bucket} />} cursor={{ fill: "#CFE2F4", fillOpacity: 0.45, stroke: "#9DBEDD" }} isAnimationActive={false} />,
];
const motion = { isAnimationActive: !matchMedia("(prefers-reduced-motion: reduce)").matches, animationDuration: 700, animationEasing: "ease-out" } as const;
const frame = { margin: { top: 8, right: 6, bottom: 0, left: 0 } };

export function RevenueChart({ data, bucket }: Props) {
  return (
    <div className="h-80" role="group" aria-label="Line chart of revenue over time. Drag the handles below it to zoom in.">
      <ResponsiveContainer>
        <AreaChart data={data} {...frame}>
          <defs>
            <linearGradient id="revenue-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5798D7" stopOpacity={0.45} /><stop offset="1" stopColor="#B9C255" stopOpacity={0.06} /></linearGradient>
          </defs>
          {axes(bucket)}
          <Area type="monotone" dataKey="revenue" stroke={SERIES.revenue} strokeWidth={2.5} fill="url(#revenue-fade)" activeDot={{ r: 5, stroke: "#FBFDFF", strokeWidth: 2 }} {...motion} />
          {data.length > 6 && <Brush key={`${bucket}${data[0].key}`} dataKey="key" height={22} travellerWidth={12} stroke="#5798D7" fill="#E6F1FA" tickFormatter={(k) => tick(String(k), bucket)} />}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export const Legend = () => (
  <ul className="flex gap-4 text-xs text-muted">
    {(["revenue", "expenses"] as const).map((k) => <li key={k} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: SERIES[k] }} />{NAMES[k]}</li>)}
  </ul>
);

export function CompareChart({ data, bucket }: Props) {
  return (
    <div className="h-64" role="img" aria-label="Bar chart comparing revenue and expenses">
      <ResponsiveContainer>
        <BarChart data={data} {...frame} barGap={2} barCategoryGap="28%">
          {axes(bucket)}
          <Bar dataKey="revenue" fill={SERIES.revenue} radius={[4, 4, 0, 0]} maxBarSize={18} {...motion} />
          <Bar dataKey="expenses" fill={SERIES.expenses} radius={[4, 4, 0, 0]} maxBarSize={18} {...motion} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ProfitChart({ data, bucket }: Props) {
  return (
    <div className="h-64" role="img" aria-label="Bar chart of net profit over time">
      <ResponsiveContainer>
        <BarChart data={data} {...frame} barCategoryGap="28%">
          {axes(bucket)}
          <ReferenceLine y={0} stroke="#9DB4CA" />
          <Bar dataKey="profit" radius={[4, 4, 0, 0]} maxBarSize={24} {...motion}>
            {data.map((p) => <Cell key={p.key} fill={p.profit < 0 ? SERIES.expenses : SERIES.revenue} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const STATUS_FILL: Record<OrderStatus, string> = { completed: "#5798D7", processing: "#A6CBEE", pending: "#B9C255", cancelled: "#6B8197", refunded: "#C3CDD8" };

/** How orders in the period are split between statuses. */
export function StatusBar({ counts }: { counts: Record<OrderStatus, number> }) {
  const order: OrderStatus[] = ["completed", "processing", "pending", "cancelled", "refunded"];
  const total = ORDER_STATUSES.reduce((n, s) => n + counts[s], 0);
  return (
    <div>
      <div className="grow flex h-3 gap-0.5 overflow-hidden rounded-full bg-mist" aria-hidden="true">
        {order.filter((s) => counts[s]).map((s) => <span key={s} style={{ transition: "width 400ms var(--ease-soft)", width: `${(counts[s] / total) * 100}%`, background: STATUS_FILL[s] }} />)}
      </div>
      <dl className="mt-5 divide-y divide-line/70">
        {order.map((s) => (
          <div key={s} className="flex items-center gap-3 py-2.5">
            <span className="size-2.5 rounded-sm" style={{ background: STATUS_FILL[s] }} aria-hidden="true" />
            <dt className="flex-1">{ORDER_STATUS[s][0]}</dt>
            <dd className="num font-semibold">{counts[s]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Ranked horizontal bars with the value beside each name. */
export function RankedBars({ rows, fill }: { rows: { name: string; value: number; label: string; note?: string }[]; fill: string }) {
  const top = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-4">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="mb-1.5 flex items-baseline justify-between gap-4">
            <span className="min-w-0 truncate">{r.name} {r.note && <span className="text-xs text-muted">{r.note}</span>}</span>
            <span className="num shrink-0 font-medium">{r.label}</span>
          </div>
          <div className="h-2 rounded-full bg-mist/70"><div className="grow h-2 rounded-full" style={{ width: `${Math.max((r.value / top) * 100, 1)}%`, background: fill }} /></div>
        </li>
      ))}
    </ul>
  );
}
