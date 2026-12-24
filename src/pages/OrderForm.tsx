import { Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { minorToDecimal, orderTotals, parseMoney } from "../../shared/money";
import type { OrderCreate, OrderUpdate } from "../../shared/schemas";
import { localToUtc, utcToLocal } from "../../shared/time";
import type { Customer, CustomerDetail, OrderDetail, Page } from "../../shared/types";
import { FilePicker } from "../components/records";
import { Button, Card, cx, Field, IconButton, Input, LoadError, MoneyInput, Notice, PageHeader, PageSkeleton, Select, Textarea, useToast, Figure } from "../components/ui";
import { api, qs, uploadFile, useApi, useSave } from "../lib/api";
import { useApp } from "../lib/app";
import { ORDER_STATUS } from "../lib/labels";

type Item = { key: string; name: string; description: string; quantity: string; price: string };
const blankItem = (): Item => ({ key: crypto.randomUUID(), name: "", description: "", quantity: "1", price: "" });

/** Loads what the form starts from: an order to edit, a chosen customer, or nothing. */
export default function OrderForm() {
  const { id } = useParams();
  const customerId = useSearchParams()[0].get("customer");
  const order = useApi<OrderDetail>(`/orders/${id}`, !!id);
  const customer = useApi<CustomerDetail>(`/customers/${customerId}`, !id && !!customerId);
  const error = order.error ?? customer.error;
  if (error) return <LoadError error={error} retry={() => { order.refetch(); customer.refetch(); }} />;
  if ((id && !order.data) || (!id && customerId && !customer.data)) return <PageSkeleton />;
  return <Form key={id ?? customerId} existing={id ? order.data : undefined} startWith={customer.data?.customer} />;
}

function Form({ existing, startWith }: { existing?: OrderDetail; startWith?: Customer }) {
  const { money, activeMethods, nowLocal, tz } = useApp();
  const navigate = useNavigate();
  const toast = useToast();
  const old = existing?.order;
  const [ids] = useState(() => ({ order: crypto.randomUUID(), payment: crypto.randomUUID() }));
  const [customer, setCustomer] = useState({
    id: old?.customer_id ?? startWith?.id ?? null, name: old?.customer_name ?? startWith?.name ?? "", phone: old?.customer_phone ?? startWith?.phone ?? "",
    email: old?.customer_email ?? startWith?.email ?? "", address: old?.customer_address ?? startWith?.address ?? "",
  });
  const [suggest, setSuggest] = useState(false);
  const [items, setItems] = useState<Item[]>(() => existing?.items.map((i) => ({ key: crypto.randomUUID(), name: i.name, description: i.description, quantity: String(i.quantity), price: minorToDecimal(i.unit_price_minor) })) ?? [blankItem()]);
  const [form, setForm] = useState({
    date: old ? utcToLocal(old.order_date, tz) : nowLocal(), status: "pending", notes: old?.notes ?? "",
    discount: old?.discount_minor ? minorToDecimal(old.discount_minor) : "", charges: old?.charges_minor ? minorToDecimal(old.charges_minor) : "",
    paid: "", method: String(activeMethods[0]?.id ?? ""), paidAt: nowLocal(), reference: "",
  });
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const bind = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }) });
  const bindCustomer = (key: "phone" | "email" | "address") => ({ value: customer[key], onChange: (e: { target: { value: string } }) => setCustomer({ ...customer, [key]: e.target.value }) });
  const setItem = (key: string, change: Partial<Item>) => setItems(items.map((i) => (i.key === key ? { ...i, ...change } : i)));

  const search = customer.name.trim();
  const matches = useApi<Page<Customer>>(`/customers${qs({ q: search })}`, suggest && search.length > 1).data?.rows.slice(0, 5) ?? [];

  const optional = (text: string) => (text.trim() ? parseMoney(text) : 0);
  const lines = items.map((i) => ({ quantity: /^\d{1,6}$/.test(i.quantity) ? Number(i.quantity) : 0, unitPrice: parseMoney(i.price) ?? 0 }));
  const discount = optional(form.discount) ?? 0, charges = optional(form.charges) ?? 0, paid = optional(form.paid) ?? 0;
  const { subtotal, total } = orderTotals(lines, discount, charges);
  const received = old ? old.received_minor : paid;

  const save = useSave(async () => {
    const base: OrderUpdate = {
      customer, orderDate: localToUtc(form.date, tz), notes: form.notes, discount, charges,
      items: items.map((i, n) => ({ name: i.name, description: i.description, ...lines[n] })),
    };
    if (old) return api<{ id: string }>(`/orders/${old.id}`, { method: "PUT", json: base });
    const input: OrderCreate = {
      ...base, id: ids.order, status: form.status as OrderCreate["status"],
      payment: paid ? { id: ids.payment, amount: paid, methodId: Number(form.method), occurredAt: localToUtc(form.paidAt, tz), reference: form.reference } : null,
    };
    const saved = await api<{ id: string }>("/orders", { method: "POST", json: input });
    if (paid && file) await uploadFile(file, "transaction", ids.payment, "payment_proof").catch((e: Error) => toast(`Order saved, but the payment proof didn't upload: ${e.message}`, "bad"));
    return saved;
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!customer.name.trim()) found.name = "Who is this order for?";
    items.forEach((i, n) => {
      if (!i.name.trim()) found[`${i.key}name`] = "Name this item.";
      if (lines[n].quantity < 1) found[`${i.key}quantity`] = "Use 1 or more.";
      if (parseMoney(i.price) === null) found[`${i.key}price`] = "Enter a price.";
    });
    if (optional(form.discount) === null) found.discount = "Enter an amount, like 500.";
    else if (total < 0) found.discount = "The discount is larger than the order.";
    if (optional(form.charges) === null) found.charges = "Enter an amount, like 250.";
    if (optional(form.paid) === null) found.paid = "Enter an amount, like 1500.";
    else if (!old && paid > total) found.paid = `That is more than the total of ${money(total)}.`;
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    save.mutate(undefined, {
      onSuccess: ({ id }) => { toast(old ? "Changes saved" : "Order created"); navigate(`/orders/${id}`, { replace: true }); },
      onError: (e) => toast(e.message, "bad"),
    });
  };

  const summary: [string, number][] = [["Subtotal", subtotal], ["Discount", -discount], ["Additional charges", charges]];
  return (
    <form onSubmit={submit} noValidate>
      <PageHeader title={old ? `Edit ${old.order_no}` : "New order"} back={old ? { to: `/orders/${old.id}`, label: old.order_no } : { to: "/orders", label: "Orders" }} description={old ? "Payments already recorded stay exactly as they are." : "The order ID is made for you when you save."} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Card title="Customer">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="relative">
                <Field label="Full name" error={errors.name} hint={customer.id && !old ? "An existing customer. This order joins their history." : undefined}>
                  {(p) => <Input {...p} value={customer.name} maxLength={120} autoComplete="off" autoFocus={!old && !startWith} onFocus={() => setSuggest(true)} onBlur={() => setTimeout(() => setSuggest(false), 150)}
                    onChange={(e) => { setSuggest(true); setCustomer({ ...customer, name: e.target.value, id: old ? customer.id : null }); }} />}
                </Field>
                {suggest && matches.length > 0 && !(matches.length === 1 && matches[0].id === customer.id) && (
                  <ul className="absolute inset-x-0 top-[70px] z-10 overflow-hidden rounded-xl bg-white py-1 shadow-float">
                    {matches.map((m) => (
                      <li key={m.id}>
                        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setCustomer({ id: m.id, name: m.name, phone: m.phone, email: m.email, address: m.address }); setSuggest(false); }} className="w-full px-3 py-2 text-left hover:bg-paper">
                          <span className="block font-medium">{m.name}</span>
                          <span className="block text-xs text-muted">{m.phone || m.email || "No contact details"}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <Field label="Phone number">{(p) => <Input {...p} {...bindCustomer("phone")} type="tel" maxLength={40} />}</Field>
              <Field label="Email" optional>{(p) => <Input {...p} {...bindCustomer("email")} type="email" maxLength={200} />}</Field>
              <Field label="Address" optional>{(p) => <Input {...p} {...bindCustomer("address")} maxLength={400} />}</Field>
            </div>
          </Card>

          <Card title="Products and services">
            <ul className="space-y-5">
              {items.map((item, n) => (
                <li key={item.key} className="grid grid-cols-[1fr_1fr_40px] items-start gap-3 border-b border-line/70 pb-5 sm:grid-cols-[minmax(0,1fr)_84px_120px_40px]">
                  <Field label="Name" error={errors[`${item.key}name`]} className="col-span-3 sm:col-span-1">{(p) => <Input {...p} value={item.name} maxLength={160} onChange={(e) => setItem(item.key, { name: e.target.value })} />}</Field>
                  <Field label="Quantity" error={errors[`${item.key}quantity`]}>{(p) => <Input {...p} value={item.quantity} inputMode="numeric" className="num" onChange={(e) => setItem(item.key, { quantity: e.target.value })} />}</Field>
                  <Field label="Unit price" error={errors[`${item.key}price`]}>{(p) => <MoneyInput {...p} value={item.price} onChange={(e) => setItem(item.key, { price: e.target.value })} />}</Field>
                  <IconButton label={`Remove item ${n + 1}`} disabled={items.length === 1} onClick={() => setItems(items.filter((i) => i.key !== item.key))} className="mt-[26px]"><Trash2 /></IconButton>
                  <div className="col-span-3 flex items-center gap-4 sm:col-span-4">
                    <Input aria-label={`Description of item ${n + 1}`} placeholder="Description (optional)" value={item.description} maxLength={500} onChange={(e) => setItem(item.key, { description: e.target.value })} />
                    <span className="num shrink-0 text-right font-medium">{money(lines[n].quantity * lines[n].unitPrice)}</span>
                  </div>
                </li>
              ))}
            </ul>
            <Button variant="outline" className="mt-4" onClick={() => setItems([...items, blankItem()])}><Plus /> Add another item</Button>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <Field label="Discount" optional error={errors.discount}>{(p) => <MoneyInput {...p} {...bind("discount")} />}</Field>
              <Field label="Additional charges" optional error={errors.charges} hint="Delivery, wrapping and so on.">{(p) => <MoneyInput {...p} {...bind("charges")} />}</Field>
            </div>
          </Card>

          <Card title="Order details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Order date">{(p) => <Input {...p} {...bind("date")} type="datetime-local" required />}</Field>
              {!old && <Field label="Order status">{(p) => <Select {...p} {...bind("status")}>{(["pending", "processing", "completed"] as const).map((s) => <option key={s} value={s}>{ORDER_STATUS[s][0]}</option>)}</Select>}</Field>}
            </div>
            <Field label="Notes" optional className="mt-4">{(p) => <Textarea {...p} {...bind("notes")} maxLength={2000} />}</Field>
          </Card>

          {!old && (
            <Card title="Payment" action={total > 0 && paid !== total && <Button variant="ghost" className="text-blue" onClick={() => setForm({ ...form, paid: minorToDecimal(total) })}>Paid in full</Button>}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Amount paid so far" error={errors.paid} hint="Leave empty if nothing has been paid.">{(p) => <MoneyInput {...p} {...bind("paid")} />}</Field>
                {paid > 0 && (
                  <>
                    <Field label="Payment method">{(p) => <Select {...p} {...bind("method")}>{activeMethods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>}</Field>
                    <Field label="Payment date">{(p) => <Input {...p} {...bind("paidAt")} type="datetime-local" required />}</Field>
                    <Field label="Reference number" optional>{(p) => <Input {...p} {...bind("reference")} maxLength={120} />}</Field>
                    <div className="sm:col-span-2"><FilePicker file={file} onChange={setFile} label="Add payment proof." /></div>
                  </>
                )}
              </div>
              {paid > 0 && form.status === "pending" && <div className="mt-4"><Notice tone="warn">Money on a pending order is kept as a deposit. It counts as revenue once the order is processing or completed.</Notice></div>}
            </Card>
          )}
        </div>

        <aside className="overflow-hidden rounded-card border border-line/80 bg-card lg:sticky lg:top-8">
          <div className="printed bg-blue px-6 py-6 text-paper">
            <p>Order total</p>
            <div aria-live="polite"><Figure className="mt-1" size={38}>{money(total)}</Figure></div>
          </div>
          <dl className="space-y-3 px-6 py-5">
            {summary.map(([label, value]) => (label === "Subtotal" || value !== 0) && <div key={label} className="flex justify-between gap-4 text-muted"><dt>{label}</dt><dd className="num text-ink">{money(value)}</dd></div>)}
            <div className="flex justify-between gap-4 border-t border-line pt-3 text-muted"><dt>Amount paid</dt><dd className="num text-ink">{money(received)}</dd></div>
            <div className={cx("flex justify-between gap-4 font-semibold", total < received && "text-bad")}><dt>{total < received ? "Overpaid by" : "Remaining balance"}</dt><dd className="num">{money(Math.abs(total - received))}</dd></div>
          </dl>
          {old && total < received && <p className="px-6 pb-4 text-xs text-muted">Refund the difference from the order page after saving.</p>}
          <div className="flex gap-2 px-6 pb-6">
            <Button variant="outline" onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="submit" busy={save.isPending} className="flex-1">{old ? "Save changes" : "Create order"}</Button>
          </div>
        </aside>
      </div>
    </form>
  );
}
