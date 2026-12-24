import { useState, type FormEvent } from "react";
import { minorToDecimal, parseMoney } from "../../shared/money";
import type { AdjustmentInput, PaymentInput } from "../../shared/schemas";
import { localToUtc } from "../../shared/time";
import type { Order } from "../../shared/types";
import { api, uploadFile, useSave } from "../lib/api";
import { useApp } from "../lib/app";
import { FilePicker } from "./records";
import { Button, Dialog, DialogActions, Field, Input, AmountSlider, MoneyInput, Notice, Segmented, Select, Textarea, useToast } from "./ui";

type Mode = "payment" | "refund" | "adjustment";
const TEXT = {
  payment: { title: "Record a payment", save: "Record payment", done: "Payment recorded" },
  refund: { title: "Issue a refund", save: "Record refund", done: "Refund recorded" },
  adjustment: { title: "Manual adjustment", save: "Record adjustment", done: "Adjustment recorded" },
};

/** Records money against an order (payment, refund) or on its own (adjustment). */
export function MoneyDialog({ mode, order, onClose }: { mode: Mode; order?: Order; onClose: () => void }) {
  const { money, activeMethods, nowLocal, tz } = useApp();
  const toast = useToast();
  const [id] = useState(() => crypto.randomUUID());
  const limit = mode === "payment" ? order!.balance_minor : mode === "refund" ? order!.received_minor - order!.refunded_minor : null;
  const [form, setForm] = useState({ amount: limit ? minorToDecimal(limit) : "", method: String(activeMethods[0]?.id ?? ""), when: nowLocal(), reference: "", notes: "" });
  const [pending, setPending] = useState(false);
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }) });

  const save = useSave(async (input: PaymentInput) => {
    if (mode === "adjustment") await api("/transactions", { method: "POST", json: { ...input, direction: direction === "in" ? 1 : -1 } satisfies AdjustmentInput });
    else await api(`/orders/${order!.id}/${mode}s`, { method: "POST", json: input });
    // The money is saved at this point, so a failed upload must not look like a failed payment.
    if (file) await uploadFile(file, "transaction", input.id, "payment_proof").catch((e: Error) => toast(`${TEXT[mode].done}, but the file didn't upload: ${e.message}`, "bad"));
    return { id: input.id };
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const amount = parseMoney(form.amount);
    if (!amount) return setError("Enter an amount, for example 2500 or 2500.50.");
    if (limit !== null && amount > limit) return setError(mode === "payment" ? `This order only owes ${money(limit)}.` : `Only ${money(limit)} is left to refund.`);
    setError("");
    save.mutate(
      { id, amount, methodId: Number(form.method), occurredAt: localToUtc(form.when, tz), status: pending ? "pending" : "completed", reference: form.reference, notes: form.notes },
      { onSuccess: () => { toast(TEXT[mode].done); onClose(); }, onError: (e) => setError(e.message) },
    );
  };

  return (
    <Dialog title={TEXT[mode].title} onClose={onClose}
      description={order ? <>{order.order_no}, {order.customer_name}. {mode === "payment" ? `${money(limit!)} still owed.` : `${money(limit!)} can be refunded.`}</> : "For money that doesn't belong to an order. It counts towards revenue."}>
      <form onSubmit={submit} className="space-y-4">
        {mode === "adjustment" && <Segmented label="Direction" value={direction} onChange={setDirection} options={[["in", "Money in"], ["out", "Money out"]]} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount" error={error}>{(p) => <MoneyInput {...p} {...field("amount")} autoFocus required />}</Field>
          <Field label="Payment method">{(p) => <Select {...p} {...field("method")} required>{activeMethods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>}</Field>
          {!!limit && (
            <div className="sm:col-span-2">
              <AmountSlider label={mode === "payment" ? "How much was paid" : "How much to refund"} value={parseMoney(form.amount) ?? 0} max={limit} format={money}
                onChange={(minor) => { setError(""); setForm({ ...form, amount: minorToDecimal(minor) }); }} />
            </div>
          )}
          <Field label="Date and time">{(p) => <Input {...p} {...field("when")} type="datetime-local" required />}</Field>
          <Field label="Reference number" optional>{(p) => <Input {...p} {...field("reference")} maxLength={120} />}</Field>
        </div>
        <Field label="Notes" optional>{(p) => <Textarea {...p} {...field("notes")} rows={2} maxLength={1000} />}</Field>
        {mode === "payment" && (
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} className="mt-0.5 size-4 accent-blue" />
            <span>The money hasn't arrived yet <span className="block text-xs text-muted">Kept as pending and left out of revenue until you confirm it.</span></span>
          </label>
        )}
        <FilePicker file={file} onChange={setFile} label={mode === "payment" ? "Add payment proof." : "Add a file."} />
        {mode === "payment" && order!.status === "pending" && !pending && <Notice tone="warn">This order is still pending, so the money is held as a deposit until you move the order to processing or completed.</Notice>}
        <DialogActions>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={save.isPending}>{TEXT[mode].save}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
