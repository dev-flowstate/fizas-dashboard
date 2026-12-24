import { Plus } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { customerSchema, type CustomerInput } from "../../shared/schemas";
import type { Customer, CustomerDetail } from "../../shared/types";
import { Button, ButtonLink, Card, DataTable, DemoTag, Details, Dialog, DialogActions, EmptyState, Field, Input, LoadError, Notice, PageHeader, PageSkeleton, Segmented, Textarea, useToast } from "../components/ui";
import { api, useApi, useSave } from "../lib/api";
import { useApp } from "../lib/app";
import { useOrderColumns } from "./Orders";
import { useReceiptColumns } from "./Receipts";
import { useTransactionColumns } from "./Transactions";

type Tab = "orders" | "transactions" | "receipts";

export default function CustomerDetailPage() {
  const { id } = useParams();
  const { data, error, refetch } = useApi<CustomerDetail>(`/customers/${id}`);
  const { money, date } = useApp();
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<Tab>("orders");
  // Every row here belongs to this customer, so their name column is left out.
  const orderColumns = useOrderColumns().filter((c) => c.label !== "Customer");
  const transactionColumns = useTransactionColumns().filter((c) => c.label !== "Customer");
  const receiptColumns = useReceiptColumns().filter((c) => c.label !== "Customer or vendor");

  if (error) return <LoadError error={error} retry={refetch} />;
  if (!data) return <PageSkeleton />;
  const { customer: c, orders, transactions, receipts } = data;
  const owing = orders.filter((o) => o.balance_minor > 0);
  const figures: [string, ReactNode][] = [
    ["Orders", c.order_count],
    ["Total spent", money(c.spent_minor)],
    ["Outstanding", money(c.outstanding_minor)],
    ["First and last order", c.first_order && c.last_order ? <span className="text-base">{date(c.first_order)} to {date(c.last_order)}</span> : <span className="text-base">No orders yet</span>],
  ];
  const none = (text: string) => <EmptyState title={text} />;

  return (
    <>
      <PageHeader back={{ to: "/customers", label: "Customers" }} title={<>{c.name}<DemoTag show={c.is_demo} /></>}
        actions={
          <>
            <Button variant="outline" onClick={() => setEditing(true)}>Edit details</Button>
            <ButtonLink to={`/orders/new?customer=${c.id}`}><Plus /> Add order</ButtonLink>
          </>
        } />
      <div className="space-y-6">
        <Card flush className="overflow-hidden">
          <dl className="grid gap-px bg-line/80 sm:grid-cols-2 lg:grid-cols-4">
            {figures.map(([label, value]) => (
              <div key={label} className="bg-card px-5 py-4 sm:px-6">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="num mt-1 font-display text-2xl">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="Contact">
          {c.phone || c.email || c.address
            ? <Details rows={[["Phone", c.phone], ["Email", c.email], ["Address", c.address]]} />
            : <p className="text-muted">No contact details saved yet.</p>}
        </Card>
        {c.outstanding_minor > 0 && owing.length > 0 && (
          <Card title="Still to be paid" flush>
            <ul className="border-t border-line/80">
              {owing.map((o) => (
                <li key={o.id} className="relative flex items-baseline justify-between gap-4 border-b border-line/60 px-5 py-3 last:border-0 hover:bg-cream/30 sm:px-6">
                  <span className="min-w-0">
                    <Link to={`/orders/${o.id}`} className="font-medium after:absolute after:inset-0">{o.order_no}</Link>
                    <span className="ml-3 text-[13px] text-muted">{date(o.order_date)}</span>
                  </span>
                  <span className="num shrink-0 font-medium text-warn">{money(o.balance_minor)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card title="Records" flush action={<Segmented<Tab> label="Records" value={tab} onChange={setTab} options={[["orders", "Orders"], ["transactions", "Transactions"], ["receipts", "Receipts"]]} />}>
          {tab === "orders" && (orders.length ? <DataTable columns={orderColumns} rows={orders} to={(o) => `/orders/${o.id}`} /> : none("No orders yet"))}
          {tab === "transactions" && (transactions.length ? <DataTable columns={transactionColumns} rows={transactions} to={(t) => `/transactions/${t.id}`} /> : none("No transactions yet"))}
          {tab === "receipts" && (receipts.length ? <DataTable columns={receiptColumns} rows={receipts} to={(r) => `/receipts/${r.id}`} /> : none("No receipts yet"))}
        </Card>
      </div>
      {editing && <EditDialog customer={c} onClose={() => setEditing(false)} />}
    </>
  );
}

function EditDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: customer.name, phone: customer.phone, email: customer.email, address: customer.address });
  const [error, setError] = useState("");
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }) });
  const save = useSave((input: CustomerInput) => api<{ id: string }>(`/customers/${customer.id}`, { method: "PUT", json: input }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = customerSchema.safeParse(form);
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    setError("");
    save.mutate(parsed.data, { onSuccess: () => { toast("Customer saved"); onClose(); }, onError: (e) => setError(e.message) });
  };
  return (
    <Dialog title="Edit details" onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        <Field label="Name">{(p) => <Input {...p} {...field("name")} maxLength={120} required autoFocus />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" optional>{(p) => <Input {...p} {...field("phone")} type="tel" maxLength={40} />}</Field>
          <Field label="Email" optional>{(p) => <Input {...p} {...field("email")} type="email" maxLength={200} />}</Field>
        </div>
        <Field label="Address" optional>{(p) => <Textarea {...p} {...field("address")} rows={2} maxLength={400} />}</Field>
        <DialogActions>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={save.isPending}>Save changes</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
