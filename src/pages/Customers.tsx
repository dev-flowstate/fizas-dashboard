import { Plus } from "lucide-react";
import type { Customer, Page } from "../../shared/types";
import { Button, ButtonLink, Card, DataTable, DemoTag, EmptyState, FilterBar, FilterSelect, LoadError, PageHeader, Pagination, SearchBox, TableSkeleton, useFilters, type Column } from "../components/ui";
import { qs, useApi } from "../lib/api";
import { useApp } from "../lib/app";

export default function Customers() {
  const filters = useFilters();
  const { q, sort, page } = filters.values;
  const { data, error, refetch, isPlaceholderData } = useApi<Page<Customer>>(`/customers${qs({ q, sort, page })}`);
  const { money, date } = useApp();
  const none = <span className="text-muted">None</span>;
  const columns: Column<Customer>[] = [
    {
      label: "Name", mobile: "title", className: "font-medium",
      cell: (c) => <>{c.name}<DemoTag show={c.is_demo} />{c.address && <span className="line-clamp-1 max-w-56 text-xs font-normal text-muted max-md:hidden">{c.address}</span>}</>,
    },
    { label: "Phone", cell: (c) => (c.phone ? <span className="whitespace-nowrap">{c.phone}</span> : <span className="text-muted">No phone</span>) },
    { label: "Email", mobile: "hidden", cell: (c) => (c.email ? <span className="break-all">{c.email}</span> : none) },
    { label: "Orders", align: "right", cell: (c) => <>{c.order_count}<span className="md:hidden"> {c.order_count === 1 ? "order" : "orders"}</span></> },
    { label: "Total spent", mobile: "value", align: "right", cell: (c) => money(c.spent_minor), className: "font-medium" },
    { label: "Outstanding", align: "right", cell: (c) => (c.outstanding_minor ? <span className="text-warn">{money(c.outstanding_minor)}<span className="md:hidden"> owing</span></span> : <span className="text-muted">{money(0)}</span>) },
    { label: "First order", mobile: "hidden", cell: (c) => (c.first_order ? <span className="whitespace-nowrap">{date(c.first_order)}</span> : none) },
    { label: "Last order", mobile: "hidden", cell: (c) => (c.last_order ? <span className="whitespace-nowrap">{date(c.last_order)}</span> : none) },
  ];
  return (
    <>
      <PageHeader title="Customers" description="Everyone who has ordered from you, and what they still owe." />
      <Card flush>
        <FilterBar filters={filters}>
          <SearchBox filters={filters} placeholder="Search name, phone or email" />
          <FilterSelect filters={filters} name="sort" label="Sort" options={[["", "Most recent"], ["name", "Name"], ["spent", "Most spent"], ["owing", "Most owing"]]} />
        </FilterBar>
        {error ? <LoadError error={error} retry={refetch} /> : !data ? <TableSkeleton /> : data.rows.length ? (
          <>
            <DataTable columns={columns} rows={data.rows} to={(c) => `/customers/${c.id}`} stale={isPlaceholderData} />
            <Pagination data={data} onPage={(p) => filters.set({ page: String(p) })} />
          </>
        ) : filters.active ? (
          <EmptyState title="No customers match" action={<Button variant="outline" onClick={filters.clear}>Clear filters</Button>}>Try a different name, phone or email.</EmptyState>
        ) : (
          <EmptyState title="No customers yet" action={<ButtonLink to="/orders/new"><Plus /> Add order</ButtonLink>}>Customers appear automatically with their first order.</EmptyState>
        )}
      </Card>
    </>
  );
}
