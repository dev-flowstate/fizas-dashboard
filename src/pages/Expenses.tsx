import { Plus } from "lucide-react";
import { useState } from "react";
import type { Expense, Page } from "../../shared/types";
import { ExpenseDialog } from "../components/ExpenseDialog";
import { Button, Card, DataTable, DateFilter, DemoTag, EmptyState, FilterBar, FilterSelect, LoadError, PageHeader, Pagination, SearchBox, TableSkeleton, useFilters, type Column } from "../components/ui";
import { qs, useApi } from "../lib/api";
import { useApp } from "../lib/app";

export default function Expenses() {
  const { money, date, time, categories } = useApp();
  const filters = useFilters();
  const { q, category, from, to, sort, page } = filters.values;
  const { data, error, refetch, isPlaceholderData } = useApi<Page<Expense> & { sum_minor: number }>(`/expenses${qs({ q, category, from, to, sort, page })}`);
  const [adding, setAdding] = useState(false);
  const missing = <span className="text-muted">Not recorded</span>;
  const columns: Column<Expense>[] = [
    { label: "Expense ID", cell: (e) => <>{e.expense_no}<DemoTag show={e.is_demo} /></>, className: "whitespace-nowrap" },
    { label: "Name", mobile: "title", cell: (e) => e.name, className: "font-medium" },
    { label: "Category", cell: (e) => e.category },
    { label: "Date", cell: (e) => <span className="whitespace-nowrap">{date(e.occurred_at)}<span className="text-xs text-muted md:block"> {time(e.occurred_at)}</span></span> },
    { label: "Method", mobile: "hidden", cell: (e) => e.method ?? missing },
    { label: "Vendor", mobile: "hidden", cell: (e) => e.vendor || missing },
    { label: "Amount", mobile: "value", align: "right", cell: (e) => money(e.amount_minor), className: "font-medium" },
  ];
  const addButton = <Button onClick={() => setAdding(true)}><Plus /> Add expense</Button>;
  return (
    <>
      <PageHeader title="Expenses" description="Money the business has spent, and what it went on." actions={addButton} />
      <Card flush>
        <FilterBar filters={filters}>
          <SearchBox filters={filters} placeholder="Search name, vendor or ID" />
          <FilterSelect filters={filters} name="category" label="Category" options={[["", "All categories"], ...categories.map((c) => [String(c.id), c.name] as [string, string])]} />
          <DateFilter filters={filters} />
          <FilterSelect filters={filters} name="sort" label="Sort" options={[["", "Newest first"], ["oldest", "Oldest first"], ["highest", "Largest first"]]} />
        </FilterBar>
        {error ? <LoadError error={error} retry={refetch} /> : !data ? <TableSkeleton /> : data.rows.length ? (
          <>
            <p className="num px-5 pb-3 text-[13px] text-muted sm:px-6">{money(data.sum_minor)} across {data.total} {data.total === 1 ? "expense" : "expenses"}</p>
            <DataTable columns={columns} rows={data.rows} to={(e) => `/expenses/${e.id}`} stale={isPlaceholderData} />
            <Pagination data={data} onPage={(p) => filters.set({ page: String(p) })} />
          </>
        ) : filters.active ? (
          <EmptyState title="No expenses match" action={<Button variant="outline" onClick={filters.clear}>Clear filters</Button>}>Try a different name, category or date.</EmptyState>
        ) : (
          <EmptyState title="Your first expense goes here" action={addButton}>Add what you spend and your profit figures stay accurate.</EmptyState>
        )}
      </Card>
      {adding && <ExpenseDialog onClose={() => setAdding(false)} />}
    </>
  );
}
