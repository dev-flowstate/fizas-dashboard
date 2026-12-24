import { Link } from "react-router";
import type { AuditRow, Page } from "../../shared/types";
import { auditLink, Changes } from "../components/records";
import { Button, Card, cx, DateFilter, DemoTag, EmptyState, FilterBar, FilterSelect, LoadError, PageHeader, Pagination, SearchBox, TableSkeleton, useFilters } from "../components/ui";
import { qs, useApi } from "../lib/api";
import { useApp } from "../lib/app";
import { EVENT } from "../lib/labels";

export default function History() {
  const { money, date, time } = useApp();
  const filters = useFilters();
  const { q, event, from, to, page } = filters.values;
  const { data, error, refetch, isPlaceholderData } = useApi<Page<AuditRow>>(`/history${qs({ q, event, from, to, page })}`);
  // Rows arrive newest first, so each day is one unbroken run.
  const days = new Map<string, AuditRow[]>();
  for (const row of data?.rows ?? []) {
    const day = date(row.at);
    days.set(day, [...(days.get(day) ?? []), row]);
  }
  return (
    <>
      <PageHeader title="Financial history" description="Every change to your money and records, newest first." />
      <Card flush>
        <FilterBar filters={filters}>
          <SearchBox filters={filters} placeholder="Search ID, customer or person" />
          <FilterSelect filters={filters} name="event" label="Event" options={[["", "Any event"], ...Object.entries(EVENT)]} />
          <DateFilter filters={filters} />
        </FilterBar>
        {error ? <LoadError error={error} retry={refetch} /> : !data ? <TableSkeleton /> : data.rows.length ? (
          <>
            <div className={cx("transition-opacity duration-150", isPlaceholderData && "opacity-55")}>
              {[...days].map(([day, rows]) => (
                <section key={day}>
                  <h2 className="border-y border-line/80 bg-paper/60 px-5 py-2 text-[13px] sm:px-6">{day}</h2>
                  <ol>
                    {rows.map((row) => {
                      const href = auditLink(row);
                      return (
                        <li key={row.id} className={cx("relative flex gap-3 border-b border-line/60 px-5 py-3.5 transition-colors duration-150 last:border-0 sm:gap-5 sm:px-6", href && "hover:bg-cream/30")}>
                          <span className="num w-16 shrink-0 text-xs leading-5 text-muted">{time(row.at)}</span>
                          <div className="min-w-0 flex-1 text-[13px]">
                            <p className="font-medium">
                              {href ? <Link to={href} className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-blue">{EVENT[row.event]}</Link> : EVENT[row.event]}
                              <DemoTag show={row.is_demo} />
                            </p>
                            <Changes row={row} />
                            <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                              {row.party && <span className="min-w-0 break-words text-ink">{row.party}</span>}
                              {row.ref && <span>{row.ref}</span>}
                              <span>by {row.user_name}</span>
                            </p>
                          </div>
                          {row.amount_minor !== null && <span className="num shrink-0 text-[13px] font-medium">{money(row.amount_minor)}</span>}
                        </li>
                      );
                    })}
                  </ol>
                </section>
              ))}
            </div>
            <Pagination data={data} onPage={(p) => filters.set({ page: String(p) })} />
          </>
        ) : filters.active ? (
          <EmptyState title="Nothing matches" action={<Button variant="outline" onClick={filters.clear}>Clear filters</Button>}>Try a different search, event or date.</EmptyState>
        ) : (
          <EmptyState title="No history yet">Orders, payments and expenses will be logged here as you record them.</EmptyState>
        )}
      </Card>
    </>
  );
}
