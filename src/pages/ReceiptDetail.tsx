import { useParams } from "react-router";
import type { ReceiptDoc } from "../../shared/types";
import { ReceiptPanel } from "../components/Receipt";
import { ButtonLink, LoadError, PageHeader, PageSkeleton } from "../components/ui";
import { useApi } from "../lib/api";
import { RECEIPT_KIND } from "../lib/labels";

export default function ReceiptDetail() {
  const { id } = useParams();
  const { data, error, refetch } = useApi<ReceiptDoc>(`/receipts/${id}`);
  if (error) return <LoadError error={error} retry={refetch} />;
  if (!data) return <PageSkeleton />;
  const { receipt, transaction, expense, order } = data;
  const source = transaction ? { to: `/transactions/${transaction.id}`, label: "View transaction" }
    : expense ? { to: `/expenses/${expense.id}`, label: "View expense" }
    : order ? { to: `/orders/${order.id}`, label: "View order" } : null;
  return (
    <>
      <PageHeader back={{ to: "/receipts", label: "Receipts" }} title={receipt.receipt_no} description={RECEIPT_KIND[receipt.kind]}
        actions={source && <ButtonLink variant="outline" to={source.to}>{source.label}</ButtonLink>} />
      <div className="mx-auto max-w-2xl">
        <ReceiptPanel key={receipt.id} receiptId={receipt.id} />
      </div>
    </>
  );
}
