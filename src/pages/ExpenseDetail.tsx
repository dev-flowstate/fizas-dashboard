import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import type { ExpenseDetail as Detail } from "../../shared/types";
import { ExpenseDialog } from "../components/ExpenseDialog";
import { ReceiptPanel } from "../components/Receipt";
import { Attachments, HistoryList } from "../components/records";
import { Button, Card, ConfirmDialog, DemoTag, Details, LoadError, PageHeader, PageSkeleton, useToast } from "../components/ui";
import { api, useApi, useSave } from "../lib/api";
import { useApp } from "../lib/app";

export default function ExpenseDetail() {
  const { id } = useParams();
  const { money, dateTime } = useApp();
  const toast = useToast();
  const navigate = useNavigate();
  const { data, error, refetch } = useApi<Detail>(`/expenses/${id}`);
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  // Leaving inside the mutation means the refresh that follows doesn't reload the deleted record.
  const remove = useSave(async (expenseId: string) => {
    await api(`/expenses/${expenseId}`, { method: "DELETE" });
    toast("Expense deleted");
    navigate("/expenses");
    return { id: expenseId };
  });
  if (error) return <LoadError error={error} retry={refetch} />;
  if (!data) return <PageSkeleton />;
  const { expense: e, files, history } = data;
  return (
    <>
      <PageHeader
        back={{ to: "/expenses", label: "Expenses" }}
        title={<>{e.name}<DemoTag show={e.is_demo} /></>}
        actions={<>
          <Button variant="outline" onClick={() => setDialog("edit")}><Pencil /> Edit</Button>
          <Button variant="outline" onClick={() => setDialog("delete")}><Trash2 /> Delete</Button>
        </>}
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <Card>
            <p className="num font-display text-4xl break-words text-blue">{money(e.amount_minor)}</p>
            <Details className="mt-6" rows={[
              ["Expense ID", e.expense_no],
              ["Category", e.category],
              ["Date and time", dateTime(e.occurred_at)],
              ["Payment method", e.method ?? "Not recorded"],
              ["Vendor or recipient", e.vendor],
              ["Reference number", e.reference],
              ["Description", e.description],
              ["Notes", e.notes],
              ["Recorded at", dateTime(e.created_at)],
              ["Last updated", dateTime(e.updated_at)],
            ]} />
          </Card>
          <Attachments files={files} parentType="expense" parentId={e.id} category="receipt" title="Receipt and payment proof" />
          <Card title="Edit history"><HistoryList rows={history} /></Card>
        </div>
        {e.receipt_id && <div className="min-w-0"><ReceiptPanel receiptId={e.receipt_id} /></div>}
      </div>
      {dialog === "edit" && <ExpenseDialog expense={e} onClose={() => setDialog(null)} />}
      {dialog === "delete" && (
        <ConfirmDialog title="Delete this expense?" confirm="Delete expense" busy={remove.isPending} onClose={() => setDialog(null)}
          onConfirm={() => remove.mutate(e.id, { onError: (err) => toast(err.message, "bad") })}>
          {e.name} will leave your totals, but it stays in the financial history.
        </ConfirmDialog>
      )}
    </>
  );
}
