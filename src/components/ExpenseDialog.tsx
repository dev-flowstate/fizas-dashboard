import { useState, type FormEvent } from "react";
import { minorToDecimal, parseMoney } from "../../shared/money";
import type { ExpenseInput } from "../../shared/schemas";
import { localToUtc, utcToLocal } from "../../shared/time";
import type { Expense } from "../../shared/types";
import { api, uploadFile, useSave } from "../lib/api";
import { useApp } from "../lib/app";
import { FilePicker } from "./records";
import { Button, Dialog, DialogActions, Field, Input, MoneyInput, Select, Textarea, useToast } from "./ui";

/** Adds a new expense, or edits the one passed in. */
export function ExpenseDialog({ expense, onClose }: { expense?: Expense; onClose: () => void }) {
  const { categories, methods, nowLocal, tz } = useApp();
  const toast = useToast();
  const [id] = useState(() => expense?.id ?? crypto.randomUUID());
  // A switched-off choice stays available on the record that already uses it.
  const categoryChoices = categories.filter((c) => c.is_active || c.id === expense?.category_id);
  const methodChoices = methods.filter((m) => m.is_active || m.id === expense?.payment_method_id);
  const [initialWhen] = useState(() => (expense ? utcToLocal(expense.occurred_at, tz) : nowLocal()));
  const [form, setForm] = useState({
    name: expense?.name ?? "", amount: expense ? minorToDecimal(expense.amount_minor) : "",
    category: String(expense?.category_id ?? categoryChoices[0]?.id ?? "new"), newCategory: "",
    when: initialWhen, method: String(expense?.payment_method_id ?? ""), vendor: expense?.vendor ?? "",
    reference: expense?.reference ?? "", description: expense?.description ?? "", notes: expense?.notes ?? "",
  });
  const [file, setFile] = useState<File | null>(null);
  const [amountError, setAmountError] = useState("");
  const [error, setError] = useState("");
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }) });

  const save = useSave(async (input: ExpenseInput) => {
    const categoryId = form.category === "new"
      ? (await api<{ id: number }>("/options/categories", { method: "POST", json: { name: form.newCategory } })).id
      : input.categoryId;
    await api(expense ? `/expenses/${id}` : "/expenses", { method: expense ? "PUT" : "POST", json: { ...input, categoryId } satisfies ExpenseInput });
    // The expense is saved at this point, so a failed upload must not look like a failed expense.
    if (file) await uploadFile(file, "expense", id, "receipt").catch((e: Error) => toast(`Expense saved, but the file didn't upload: ${e.message}`, "bad"));
    return { id };
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const amount = parseMoney(form.amount);
    if (!amount) return setAmountError("Enter an amount, for example 2500 or 2500.50.");
    setAmountError("");
    setError("");
    save.mutate(
      {
        id, name: form.name, description: form.description, categoryId: Number(form.category) || 0, amount,
        // The input only holds minutes, so an untouched date keeps its exact stored time.
        occurredAt: expense && form.when === initialWhen ? expense.occurred_at : localToUtc(form.when, tz),
        methodId: form.method ? Number(form.method) : null, vendor: form.vendor, reference: form.reference, notes: form.notes,
      },
      { onSuccess: () => { toast(expense ? "Expense updated" : "Expense added"); onClose(); }, onError: (e) => setError(e.message) },
    );
  };

  return (
    <Dialog title={expense ? "Edit expense" : "Add an expense"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name">{(p) => <Input {...p} {...field("name")} autoFocus required maxLength={160} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount" error={amountError}>{(p) => <MoneyInput {...p} {...field("amount")} required />}</Field>
          <Field label="Category">{(p) => (
            <Select {...p} {...field("category")} required>
              {categoryChoices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="new">Add a new category...</option>
            </Select>
          )}</Field>
          {form.category === "new" && <Field label="New category name" className="sm:col-span-2">{(p) => <Input {...p} {...field("newCategory")} required maxLength={60} />}</Field>}
          <Field label="Date and time">{(p) => <Input {...p} {...field("when")} type="datetime-local" required />}</Field>
          <Field label="Payment method" optional>{(p) => (
            <Select {...p} {...field("method")}>
              <option value="">Not recorded</option>
              {methodChoices.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </Select>
          )}</Field>
          <Field label="Vendor or recipient" optional>{(p) => <Input {...p} {...field("vendor")} maxLength={160} />}</Field>
          <Field label="Reference number" optional>{(p) => <Input {...p} {...field("reference")} maxLength={120} />}</Field>
        </div>
        <Field label="Description" optional>{(p) => <Textarea {...p} {...field("description")} rows={2} maxLength={1000} />}</Field>
        <Field label="Notes" optional>{(p) => <Textarea {...p} {...field("notes")} rows={2} maxLength={1000} />}</Field>
        {!expense && <FilePicker file={file} onChange={setFile} label="Add a receipt or proof." />}
        {error && <p role="alert" className="text-[13px] text-bad">{error}</p>}
        <DialogActions>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={save.isPending}>{expense ? "Save changes" : "Add expense"}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
