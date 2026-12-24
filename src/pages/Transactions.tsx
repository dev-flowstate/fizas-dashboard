import { Plus } from "lucide-react";
import { useState } from "react";
import { TXN_KINDS, type Page, type Txn } from "../../shared/types";
import { MoneyDialog } from "../components/MoneyDialog";
import { Badge, Button, ButtonLink, Card, cx, DataTable, DateFilter, DemoTag, Dialog, EmptyState, FilterBar, FilterSelect, LoadError, PageHeader, Pagination, SearchBox, TableSkeleton, useFilters, type Column } from "../components/ui";
import { qs, useApi } from "../lib/api";
import { useApp } from "../lib/app";
import { TXN_KIND, TXN_STATUS, txnStatus } from "../lib/labels";

/** Also used by the customer page. */
export function useTransactionColumns(): Column<Txn>[] {
  const { money, date, time } = useApp();
  const none = <span className="text-muted">None</span>;
  return [
    { label: "Transaction ID", cell: (t) => <>{t.txn_no}<DemoTag show={t.is_demo} /></>, className: "whitespace-nowrap" },
    { label: "Order", cell: (t) => t.order_no ?? none, className: "whitespace-nowrap" },
    { label: "Customer", mobile: "title", cell: (t) => t.customer_name || <span className="text-muted">No customer</span>, className: "font-medium" },
    { label: "Date", cell: (t) => <span className="whitespace-nowrap">{date(t.occurred_at)}<span className="text-xs text-muted md:block"> {time(t.occurred_at)}</span></span> },
    { label: "Type", cell: (t) => TXN_KIND[t.kind] },
    { label: "Method", cell: (t) => t.method ?? none },
    { label: "Amount", mobile: "value", align: "right", cell: (t) => <span className={cx(t.status === "voided" && "text-muted line-through")}>{money(t.amount_minor * t.direction)}</span>, className: "font-medium" },
    { label: "Status", cell: (t) => <Badge value={txnStatus(t)} /> },
    { label: "Reference", mobile: "hidden", cell: (t) => <span className="line-clamp-2 max-w-40 break-all text-muted">{t.reference}</span> },
  ];
}

export default function Transactions() {
  const filters = useFilters();
  const { q, kind, status, method, from, to, sort, page } = filters.values;
  const { data, error, refetch, isPlaceholderData } = useApi<Page<Txn>>(`/transactions${qs({ q, kind, status, method, from, to, sort, page })}`);
  const columns = useTransactionColumns();
  const { methods } = useApp();
  const [adding, setAdding] = useState<"choose" | "adjustment" | null>(null);
  const add = <Button onClick={() => setAdding("choose")}><Plus /> Add transaction</Button>;
  return (
    <>
      <PageHeader title="Transactions" description="Every payment, refund and adjustment in one place." actions={add} />
      <Card flush>
        <FilterBar filters={filters}>
          <SearchBox filters={filters} placeholder="Search ID, customer or reference" />
          <FilterSelect filters={filters} name="kind" label="Type" options={[["", "Any type"], ...TXN_KINDS.map((k) => [k, TXN_KIND[k]] as [string, string])]} />
          <FilterSelect filters={filters} name="status" label="Status" options={[["", "Any status"], ...Object.entries(TXN_STATUS).map(([k, [l]]) => [k, l] as [string, string])]} />
          <FilterSelect filters={filters} name="method" label="Payment method" options={[["", "Any method"], ...methods.map((m) => [String(m.id), m.name] as [string, string])]} />
          <DateFilter filters={filters} />
          <FilterSelect filters={filters} name="sort" label="Sort" options={[["", "Newest first"], ["oldest", "Oldest first"]]} />
        </FilterBar>
        {error ? <LoadError error={error} retry={refetch} /> : !data ? <TableSkeleton /> : data.rows.length ? (
          <>
            <DataTable columns={columns} rows={data.rows} to={(t) => `/transactions/${t.id}`} stale={isPlaceholderData} />
            <Pagination data={data} onPage={(p) => filters.set({ page: String(p) })} />
          </>
        ) : filters.active ? (
          <EmptyState title="No transactions match" action={<Button variant="outline" onClick={filters.clear}>Clear filters</Button>}>Try a different search, date or status.</EmptyState>
        ) : (
          <EmptyState title="No money recorded yet" action={add}>Payments, refunds and adjustments appear here as you record them.</EmptyState>
        )}
      </Card>
      {adding === "choose" && (
        <Dialog title="Add transaction" onClose={() => setAdding(null)}>
          <div className="space-y-5">
            <div>
              <h3 className="text-base">Money for an order</h3>
              <p className="mt-1 mb-3 text-muted">Payments and refunds are recorded from the order, so its balance stays right.</p>
              <ButtonLink to="/orders?owing=1">Choose an order</ButtonLink>
            </div>
            <div className="border-t border-line/80 pt-5">
              <h3 className="text-base">Manual adjustment</h3>
              <p className="mt-1 mb-3 text-muted">Money that doesn't belong to any order.</p>
              <Button variant="outline" onClick={() => setAdding("adjustment")}>Manual adjustment</Button>
            </div>
          </div>
        </Dialog>
      )}
      {adding === "adjustment" && <MoneyDialog mode="adjustment" onClose={() => setAdding(null)} />}
    </>
  );
}
