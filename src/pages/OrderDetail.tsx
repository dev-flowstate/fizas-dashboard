import { Banknote, Pencil, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { OrderDetail as Detail, OrderStatus } from "../../shared/types";
import { MoneyDialog } from "../components/MoneyDialog";
import { ReceiptPanel } from "../components/Receipt";
import { Attachments, HistoryList } from "../components/records";
import { Badge, Button, ButtonLink, Card, ConfirmDialog, cx, DemoTag, Details, LoadError, Notice, PageHeader, PageSkeleton, Select, useToast, Figure } from "../components/ui";
import { api, useApi, useSave } from "../lib/api";
import { useApp } from "../lib/app";
import { ORDER_STATUS, PAYMENT_STATUS, TXN_KIND, txnStatus } from "../lib/labels";

export default function OrderDetail() {
  const { id } = useParams();
  const { data, error, refetch } = useApi<Detail>(`/orders/${id}`);
  const { money, dateTime } = useApp();
  const toast = useToast();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<"payment" | "refund" | "delete" | "cancel" | null>(null);
  const setStatus = useSave((status: string) => api<{ id: string }>(`/orders/${id}/status`, { method: "PATCH", json: { status } }));
  const remove = useSave(() => api<{ id: string }>(`/orders/${id}`, { method: "DELETE" }));
  if (error) return <LoadError error={error} retry={refetch} />;
  if (!data || data.order.id !== id) return <PageSkeleton />;

  const { order: o, items, transactions, files, history } = data;
  const kept = o.received_minor - o.refunded_minor;
  const overpaid = o.status === "cancelled" || o.status === "refunded" ? 0 : Math.max(0, kept - o.total_minor);
  const closed = o.status === "cancelled" || o.status === "refunded";
  const onError = (e: Error) => toast(e.message, "bad");
  const change = (status: OrderStatus) => setStatus.mutate(status, { onSuccess: () => { toast(`Order marked as ${ORDER_STATUS[status][0].toLowerCase()}`); setDialog(null); }, onError });
  const references = transactions.map((t) => t.reference).filter(Boolean).join(", ");

  return (
    <>
      <PageHeader back={{ to: "/orders", label: "Orders" }} title={<>{o.order_no} <Badge value={ORDER_STATUS[o.status]} /><Badge value={PAYMENT_STATUS[o.payment_status]} /><DemoTag show={o.is_demo} /></>}
        description={<>For <Link to={`/customers/${o.customer_id}`} className="font-medium text-blue hover:underline">{o.customer_name}</Link>, {dateTime(o.order_date)}</>}
        actions={<>
          {o.balance_minor > 0 && <Button onClick={() => setDialog("payment")}><Banknote /> Record payment</Button>}
          {kept > 0 && <Button variant="outline" onClick={() => setDialog("refund")}><Undo2 /> Refund</Button>}
          {!closed && <ButtonLink variant="outline" to={`/orders/${o.id}/edit`}><Pencil /> Edit</ButtonLink>}
          <Button variant="ghost" onClick={() => setDialog("delete")}><Trash2 /> Delete</Button>
        </>} />

      <div className="mb-5 space-y-3 empty:hidden">
        {o.status === "pending" && kept > 0 && <Notice tone="warn" action={<Button variant="outline" busy={setStatus.isPending} onClick={() => change("processing")}>Move to processing</Button>}>{money(kept)} is held as a deposit. It counts as revenue once this order is processing or completed.</Notice>}
        {o.status === "cancelled" && kept > 0 && <Notice tone="bad" action={<Button variant="outline" onClick={() => setDialog("refund")}>Refund it</Button>}>This order is cancelled, but {money(kept)} from the customer is still with you. It isn't counted as revenue.</Notice>}
        {overpaid > 0 && <Notice tone="warn" action={<Button variant="outline" onClick={() => setDialog("refund")}>Refund the difference</Button>}>The customer has paid {money(overpaid)} more than the order total.</Notice>}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <section aria-label="Money on this order" className="grid grid-cols-3 overflow-hidden rounded-card border border-line/80">
            {([["Order total", o.total_minor, "printed bg-blue text-paper"], ["Paid", o.received_minor, "bg-cream"], ["Still owed", o.balance_minor, "bg-card"]] as const).map(([label, value, style]) => (
              <div key={label} className={cx("min-w-0 px-4 py-5 sm:px-6", style)}>
                <p className="text-[13px]">{label}</p>
                <Figure className="mt-1" size={28} fit={[o.total_minor, o.received_minor, o.balance_minor].map((v) => money(v)).reduce((a, b) => (b.length > a.length ? b : a))}>{money(value)}</Figure>
              </div>
            ))}
          </section>

          <Card title="Items" flush>
            <ul>
              {items.map((i, n) => (
                <li key={n} className="flex items-baseline justify-between gap-4 border-t border-line/60 px-5 py-3.5 sm:px-6">
                  <span className="min-w-0"><span className="font-medium">{i.name}</span>{i.description && <span className="block text-xs text-muted">{i.description}</span>}<span className="num block text-xs text-muted">{i.quantity} × {money(i.unit_price_minor)}</span></span>
                  <span className="num shrink-0 font-medium">{money(i.line_total_minor)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-2 border-t border-line bg-paper/60 px-5 py-4 sm:px-6">
              {([["Subtotal", o.subtotal_minor], ["Discount", -o.discount_minor], ["Additional charges", o.charges_minor], ["Total", o.total_minor]] as const).map(([label, value]) => (
                <div key={label} className={cx("flex justify-between", label === "Total" ? "font-semibold" : "text-muted")}><dt>{label}</dt><dd className="num text-ink">{money(value)}</dd></div>
              ))}
            </dl>
          </Card>

          <Card title="Payments" flush>
            {transactions.length ? (
              <ol className="pb-2">
                {transactions.map((t) => (
                  <li key={t.id} className="border-t border-line/60">
                    <Link to={`/transactions/${t.id}`} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-5 py-3.5 transition-colors duration-150 hover:bg-cream/30 sm:px-6">
                      <span className="font-medium">{TXN_KIND[t.kind]}</span>
                      <span className={cx("num text-right font-medium", t.status === "voided" && "text-muted line-through")}>{money(t.amount_minor * t.direction)}</span>
                      <span className="text-xs text-muted">{t.txn_no}, {dateTime(t.occurred_at)}{t.method && `, ${t.method}`}</span>
                      <span className="text-right"><Badge value={txnStatus(t)} /></span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : <p className="px-5 pb-6 text-muted sm:px-6">No payments yet.</p>}
          </Card>

          <Card title="Details" action={o.status !== "refunded" && (
            <Select aria-label="Change order status" value={o.status} disabled={setStatus.isPending} className="w-auto"
              onChange={(e) => (e.target.value === "cancelled" ? setDialog("cancel") : change(e.target.value as OrderStatus))}>
              {(["pending", "processing", "completed", "cancelled"] as const).map((s) => <option key={s} value={s}>{ORDER_STATUS[s][0]}</option>)}
            </Select>
          )}>
            <Details rows={[
              ["Customer", o.customer_name], ["Phone", o.customer_phone], ["Email", o.customer_email], ["Address", o.customer_address],
              ["Order date", dateTime(o.order_date)], ["Recorded", dateTime(o.created_at)], ["Last updated", dateTime(o.updated_at)], ["Completed", o.completed_at && dateTime(o.completed_at)],
              ["Refunded", o.refunded_minor > 0 && money(o.refunded_minor)].map((v) => v || "") as [string, string],
              ["Transaction references", references], ["Notes", o.notes],
            ]} />
          </Card>

          <Attachments files={files} parentType="order" parentId={o.id} category="payment_proof" title="Payment proof and files" />
          <Card title="Order history"><HistoryList rows={history} /></Card>
        </div>
        <Card title="Receipt" className="xl:sticky xl:top-8"><ReceiptPanel receiptId={data.receipt_id} /></Card>
      </div>

      {(dialog === "payment" || dialog === "refund") && <MoneyDialog mode={dialog} order={o} onClose={() => setDialog(null)} />}
      {dialog === "cancel" && (
        <ConfirmDialog title={`Cancel ${o.order_no}?`} confirm="Cancel order" busy={setStatus.isPending} onClose={() => setDialog(null)} onConfirm={() => change("cancelled")}>
          It will stop counting towards your sales. {kept > 0 && `You still hold ${money(kept)} from the customer, which you can refund afterwards.`}
        </ConfirmDialog>
      )}
      {dialog === "delete" && (
        <ConfirmDialog title={`Delete ${o.order_no}?`} confirm="Delete order" busy={remove.isPending} onClose={() => setDialog(null)}
          onConfirm={() => remove.mutate(undefined, { onSuccess: () => { toast("Order deleted"); navigate("/orders", { replace: true }); }, onError: (e) => { onError(e); setDialog(null); } })}>
          It disappears from your orders, and the deletion is kept in the financial history. Orders with payments can't be deleted, so cancel or refund those instead.
        </ConfirmDialog>
      )}
    </>
  );
}
