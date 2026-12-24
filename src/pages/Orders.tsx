import { Plus } from "lucide-react";
import type { OrderRow, Page } from "../../shared/types";
import { Badge, Button, ButtonLink, Card, DataTable, DateFilter, DemoTag, EmptyState, FilterBar, FilterSelect, LoadError, PageHeader, Pagination, SearchBox, TableSkeleton, useFilters, type Column } from "../components/ui";
import { qs, useApi } from "../lib/api";
import { useApp } from "../lib/app";
import { ORDER_STATUS, PAYMENT_STATUS } from "../lib/labels";

/** Also used by the customer page. */
export function useOrderColumns(): Column<OrderRow>[] {
  const { money, date, time } = useApp();
  return [
    { label: "Order", cell: (o) => <>{o.order_no}<DemoTag show={o.is_demo} /></>, className: "whitespace-nowrap" },
    { label: "Customer", mobile: "title", cell: (o) => o.customer_name, className: "font-medium" },
    { label: "Items", mobile: "hidden", cell: (o) => <span className="line-clamp-2 max-w-56 text-muted">{o.items_summary}{o.item_count > 3 && ` and ${o.item_count - 3} more`}</span> },
    { label: "Order date", cell: (o) => <span className="whitespace-nowrap">{date(o.order_date)}<span className="text-xs text-muted md:block"> {time(o.order_date)}</span></span> },
    { label: "Total", mobile: "value", align: "right", cell: (o) => money(o.total_minor), className: "font-medium" },
    { label: "Paid", mobile: "hidden", align: "right", cell: (o) => money(o.received_minor) },
    { label: "Balance", mobile: "hidden", align: "right", cell: (o) => (o.balance_minor ? money(o.balance_minor) : <span className="text-muted">{money(0)}</span>) },
    { label: "Payment", cell: (o) => <Badge value={PAYMENT_STATUS[o.payment_status]} /> },
    { label: "Status", cell: (o) => <Badge value={ORDER_STATUS[o.status]} /> },
  ];
}

export default function Orders() {
  const filters = useFilters();
  const { q, status, payment, from, to, sort, page, owing } = filters.values;
  const { data, error, refetch, isPlaceholderData } = useApi<Page<OrderRow>>(`/orders${qs({ q, status, payment, from, to, sort, page, owing })}`);
  const columns = useOrderColumns();
  return (
    <>
      <PageHeader title="Orders" description="Everything your customers have ordered, and what they still owe." actions={<ButtonLink to="/orders/new"><Plus /> Add order</ButtonLink>} />
      <Card flush>
        <FilterBar filters={filters}>
          <SearchBox filters={filters} placeholder="Search customer or order ID" />
          <FilterSelect filters={filters} name="status" label="Order status" options={[["", "Any status"], ...Object.entries(ORDER_STATUS).map(([k, [l]]) => [k, l] as [string, string])]} />
          <FilterSelect filters={filters} name="payment" label="Payment status" options={[["", "Any payment"], ...Object.entries(PAYMENT_STATUS).map(([k, [l]]) => [k, l] as [string, string])]} />
          <DateFilter filters={filters} />
          <FilterSelect filters={filters} name="sort" label="Sort" options={[["", "Newest first"], ["oldest", "Oldest first"], ["highest", "Largest first"]]} />
        </FilterBar>
        {error ? <LoadError error={error} retry={refetch} /> : !data ? <TableSkeleton /> : data.rows.length ? (
          <>
            <DataTable columns={columns} rows={data.rows} to={(o) => `/orders/${o.id}`} stale={isPlaceholderData} />
            <Pagination data={data} onPage={(p) => filters.set({ page: String(p) })} />
          </>
        ) : filters.active ? (
          <EmptyState title="No orders match" action={<Button variant="outline" onClick={filters.clear}>Clear filters</Button>}>Try a different name, date or status.</EmptyState>
        ) : (
          <EmptyState title="Your first order goes here" action={<ButtonLink to="/orders/new"><Plus /> Add order</ButtonLink>}>Add an order and its receipt, balance and history are kept for you.</EmptyState>
        )}
      </Card>
    </>
  );
}
