import type { Page, ReceiptKind, ReceiptRow } from "../../shared/types";
import { Badge, Button, Card, DataTable, DateFilter, DemoTag, EmptyState, FilterBar, LoadError, PageHeader, Pagination, SearchBox, Segmented, TableSkeleton, useFilters, type Column } from "../components/ui";
import { qs, useApi } from "../lib/api";
import { useApp } from "../lib/app";
import { RECEIPT_KIND } from "../lib/labels";

/** Also used by the customer page. */
export function useReceiptColumns(): Column<ReceiptRow>[] {
  const { money, date } = useApp();
  return [
    { label: "Receipt no", cell: (r) => <>{r.receipt_no}<DemoTag show={r.is_demo} />{!!r.voided && <Badge value={["Void", "neutral"]} className="ml-1.5" />}</>, className: "whitespace-nowrap" },
    { label: "Type", cell: (r) => RECEIPT_KIND[r.kind] },
    { label: "For", cell: (r) => r.subject_no, className: "whitespace-nowrap" },
    { label: "Customer or vendor", mobile: "title", cell: (r) => r.party || <span className="text-muted">Not named</span>, className: "font-medium" },
    { label: "Issued", cell: (r) => <span className="whitespace-nowrap">{date(r.created_at)}</span> },
    { label: "Amount", mobile: "value", align: "right", cell: (r) => money(r.amount_minor), className: "font-medium" },
  ];
}

export default function Receipts() {
  const filters = useFilters();
  const { q, kind, from, to, page } = filters.values;
  const { data, error, refetch, isPlaceholderData } = useApi<Page<ReceiptRow>>(`/receipts${qs({ q, kind, from, to, page })}`);
  const columns = useReceiptColumns();
  return (
    <>
      <PageHeader title="Receipts" description="Ready to download, print or share." />
      <Card flush>
        <FilterBar filters={filters}>
          <Segmented<"" | ReceiptKind> label="Receipt type" value={(kind ?? "") as "" | ReceiptKind} onChange={(k) => filters.set({ kind: k })}
            options={[["", "All"], ["order", "Orders"], ["payment", "Payments"], ["refund", "Refunds"], ["expense", "Expenses"]]} />
          <SearchBox filters={filters} placeholder="Search receipt, ID or name" />
          <DateFilter filters={filters} />
        </FilterBar>
        {error ? <LoadError error={error} retry={refetch} /> : !data ? <TableSkeleton /> : data.rows.length ? (
          <>
            <DataTable columns={columns} rows={data.rows} to={(r) => `/receipts/${r.id}`} stale={isPlaceholderData} />
            <Pagination data={data} onPage={(p) => filters.set({ page: String(p) })} />
          </>
        ) : filters.active ? (
          <EmptyState title="No receipts match" action={<Button variant="outline" onClick={filters.clear}>Clear filters</Button>}>Try a different search, date or type.</EmptyState>
        ) : (
          <EmptyState title="No receipts yet">Receipts are made automatically when you record an order, payment, refund or expense.</EmptyState>
        )}
      </Card>
    </>
  );
}
