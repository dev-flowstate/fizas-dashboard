import { Check } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import type { Txn, TxnDetail } from "../../shared/types";
import { ReceiptPanel } from "../components/Receipt";
import { Attachments, HistoryList } from "../components/records";
import { Badge, Button, Card, cx, DemoTag, Details, Dialog, DialogActions, Field, LoadError, PageHeader, PageSkeleton, Segmented, Textarea, useToast } from "../components/ui";
import { api, useApi, useSave } from "../lib/api";
import { useApp } from "../lib/app";
import { ORDER_STATUS, PAYMENT_STATUS, TXN_KIND, txnStatus } from "../lib/labels";

export default function TransactionDetail() {
  const { id } = useParams();
  const { data, error, refetch } = useApi<TxnDetail>(`/transactions/${id}`);
  const { money, date, dateTime } = useApp();
  const toast = useToast();
  const [voiding, setVoiding] = useState(false);
  const [shown, setShown] = useState<"payment" | "order">("payment");
  const confirm = useSave((txnId: string) => api<{ id: string }>(`/transactions/${txnId}/confirm`, { method: "POST" }));

  if (error) return <LoadError error={error} retry={refetch} />;
  if (!data) return <PageSkeleton />;
  const { transaction: t, siblings, order, files, history, order_receipt_id } = data;
  const receiptId = order && shown === "order" ? order_receipt_id : t.receipt_id;

  let paid = 0;
  const payments = siblings.map((s) => {
    const counts = s.status === "completed" && s.direction === 1;
    if (counts) paid += s.amount_minor;
    return { ...s, owed: counts && order ? Math.max(0, order.total_minor - paid) : null };
  });
  const amount = (x: Txn) => <span className={cx("num", x.status === "voided" && "text-muted line-through")}>{money(x.amount_minor * x.direction)}</span>;

  return (
    <>
      <PageHeader back={{ to: "/transactions", label: "Transactions" }}
        title={<>{t.txn_no} <Badge value={txnStatus(t)} /><DemoTag show={t.is_demo} /></>}
        actions={t.status !== "voided" && (
          <>
            {t.status === "pending" && (
              <Button busy={confirm.isPending} onClick={() => confirm.mutate(t.id, { onSuccess: () => toast("Payment confirmed"), onError: (e) => toast(e.message, "bad") })}><Check /> Confirm received</Button>
            )}
            <Button variant="outline" onClick={() => setVoiding(true)}>Void</Button>
          </>
        )} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Card>
            <p className={cx("num mb-6 font-display text-4xl", t.status === "voided" ? "text-muted line-through" : "text-blue")}>{money(t.amount_minor * t.direction)}</p>
            <Details rows={[
              ["Transaction ID", t.txn_no],
              ["Order", t.order_id && <Link to={`/orders/${t.order_id}`} className="text-blue hover:underline">{t.order_no}</Link>],
              ["Customer", t.customer_id ? <Link to={`/customers/${t.customer_id}`} className="text-blue hover:underline">{t.customer_name}</Link> : t.customer_name],
              ["Date and time", dateTime(t.occurred_at)],
              ["Type", TXN_KIND[t.kind]],
              ["Payment method", t.method],
              ["Reference", t.reference],
              ["Notes", t.notes],
              ["Recorded at", dateTime(t.created_at)],
              ["Void reason", t.void_reason],
            ]} />
          </Card>
          {order && (
            <Card title="Payments on this order" flush>
              <ul className="border-t border-line/80">
                {payments.map((s) => (
                  <li key={s.id} className={cx("relative border-b border-line/60 px-5 py-3 last:border-0 sm:px-6", s.id === t.id ? "bg-blue-tint" : "hover:bg-cream/30")}>
                    <div className="flex items-baseline justify-between gap-4">
                      <Link to={`/transactions/${s.id}`} aria-current={s.id === t.id ? "page" : undefined} className="font-medium after:absolute after:inset-0">{TXN_KIND[s.kind]}</Link>
                      {amount(s)}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-muted">
                      <span>{date(s.occurred_at)}</span>
                      <Badge value={txnStatus(s)} />
                      {s.owed !== null && <span className="num ml-auto">{money(s.owed)} still owed</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {order && (
            <Card title="Order details" action={<Link to={`/orders/${order.id}`} className="font-medium text-blue hover:underline">View {order.order_no}</Link>}>
              <Details rows={[
                ["Order status", <Badge value={ORDER_STATUS[order.status]} />],
                ["Payment status", <Badge value={PAYMENT_STATUS[order.payment_status]} />],
                ["Total", money(order.total_minor)],
                ["Received", money(order.received_minor)],
                ["Refunded", money(order.refunded_minor)],
                ["Balance", money(order.balance_minor)],
              ]} />
            </Card>
          )}
          <Attachments files={files} parentType="transaction" parentId={t.id} category="payment_proof" title="Payment proof" />
        </div>
        <div className="min-w-0 space-y-6">
          <div>
            {order && (
              <div className="mb-4 flex">
                <Segmented label="Receipt" value={shown} onChange={setShown} options={[["payment", t.kind === "refund" ? "Refund receipt" : "Payment receipt"], ["order", "Order receipt"]]} />
              </div>
            )}
            {receiptId ? <ReceiptPanel key={receiptId} receiptId={receiptId} /> : (
              <Card>
                <p className="text-muted">{t.status === "pending" ? "The receipt is made when the payment is confirmed." : "There is no receipt for this record."}</p>
              </Card>
            )}
          </div>
          <Card title="History"><HistoryList rows={history} /></Card>
        </div>
      </div>
      {voiding && <VoidDialog txn={t} onClose={() => setVoiding(false)} />}
    </>
  );
}

function VoidDialog({ txn, onClose }: { txn: Txn; onClose: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const save = useSave((text: string) => api<{ id: string }>(`/transactions/${txn.id}/void`, { method: "POST", json: { reason: text } }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!reason.trim()) return setError("Say why you're voiding it.");
    setError("");
    save.mutate(reason.trim(), {
      onSuccess: () => { toast("Transaction voided"); onClose(); },
      onError: (e) => { setError(e.message); toast(e.message, "bad"); },
    });
  };
  return (
    <Dialog title={`Void ${txn.txn_no}`} onClose={onClose} description="Voiding keeps the record but removes it from all totals.">
      <form onSubmit={submit}>
        <Field label="Reason" error={error}>{(p) => <Textarea {...p} value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={300} autoFocus />}</Field>
        <DialogActions>
          <Button variant="outline" onClick={onClose}>Keep it</Button>
          <Button type="submit" variant="danger" busy={save.isPending}>Void transaction</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
