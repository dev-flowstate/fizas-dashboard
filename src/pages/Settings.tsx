import { useEffect, useState, type FormEvent } from "react";
import { useLocation } from "react-router";
import { CURRENCIES } from "../../shared/money";
import type { Option, Settings as BusinessSettings, User } from "../../shared/types";
import { Button, Card, ConfirmDialog, Field, Input, PageHeader, Select, Textarea, useToast } from "../components/ui";
import { api, useSave } from "../lib/api";
import { useApp } from "../lib/app";
import { deriveKey } from "../lib/password";

export default function Settings({ user }: { user: User }) {
  const { methods, categories, storageEnabled } = useApp();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === "#profile" || hash === "#sample") document.querySelector(hash)?.scrollIntoView();
  }, [hash]);
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" description="Your account, your business and how the dashboard behaves." />
      <div className="space-y-6">
        <div id="profile" className="scroll-mt-20 space-y-6">
          <Profile user={user} />
          <Password user={user} />
        </div>
        <Business />
        <Options title="Payment methods" kind="methods" items={methods} label="New payment method" />
        <Options title="Expense categories" kind="categories" items={categories} label="New category" />
        <Card title="How the figures are worked out">
          <dl className="space-y-4">
            {[
              ["Revenue", "Payments received minus refunds, for orders that are processing, completed or refunded, plus manual adjustments."],
              ["Pending orders", "Money on a pending order is a deposit. It isn't counted until the order moves on."],
              ["Cancelled orders", "These never count. Money held on them is shown separately."],
              ["Net profit", "Revenue minus expenses."],
              ["Average order value", "Cancelled and refunded orders are left out."],
              ["Dates", "Everything is dated by the day the money moved, in the business time zone."],
            ].map(([term, meaning]) => (
              <div key={term}>
                <dt className="font-medium">{term}</dt>
                <dd className="mt-0.5 text-muted">{meaning}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="File storage">
          <p className="text-muted">
            {storageEnabled
              ? "R2 uploads are on. You can attach receipts and payment proof to your records."
              : "R2 uploads are off. They need R2 switched on in your Cloudflare account. See docs/DEPLOYMENT.md for the steps."}
          </p>
        </Card>
        <div id="sample" className="scroll-mt-20"><SampleData /></div>
      </div>
    </div>
  );
}

function Profile({ user }: { user: User }) {
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const save = useSave(() => api("/account/profile", { method: "PUT", json: { name } }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(undefined, { onSuccess: () => toast("Profile saved"), onError: (e) => toast(e.message, "bad") });
  };
  return (
    <Card title="Your profile">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={100} />}</Field>
          <Field label="Email">{(p) => <Input {...p} value={user.email} type="email" readOnly className="!bg-paper text-muted" />}</Field>
        </div>
        <Button type="submit" busy={save.isPending}>Save profile</Button>
      </form>
    </Card>
  );
}

function Password({ user }: { user: User }) {
  const toast = useToast();
  const empty = { current: "", next: "", repeat: "" };
  const [form, setForm] = useState(empty);
  const [error, setError] = useState("");
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }) });
  const save = useSave(async () => {
    const [currentKey, newKey] = await Promise.all([deriveKey(user.email, form.current), deriveKey(user.email, form.next)]);
    return api<{ id: string }>("/account/password", { method: "PUT", json: { currentKey, newKey } });
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form.next !== form.repeat) return setError("The two new passwords don't match.");
    setError("");
    save.mutate(undefined, { onSuccess: () => { setForm(empty); toast("Password changed"); }, onError: (e) => toast(e.message, "bad") });
  };
  return (
    <Card title="Change password">
      <form onSubmit={submit} className="space-y-4">
        <input type="email" value={user.email} autoComplete="username" readOnly hidden />
        <Field label="Current password">{(p) => <Input {...p} {...field("current")} type="password" autoComplete="current-password" required />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="New password" hint="At least 10 characters.">{(p) => <Input {...p} {...field("next")} type="password" autoComplete="new-password" required minLength={10} />}</Field>
          <Field label="Repeat new password" error={error}>{(p) => <Input {...p} {...field("repeat")} type="password" autoComplete="new-password" required minLength={10} />}</Field>
        </div>
        <Button type="submit" busy={save.isPending}>Change password</Button>
      </form>
    </Card>
  );
}

function Business() {
  const { settings } = useApp();
  const toast = useToast();
  const [form, setForm] = useState<BusinessSettings>(settings);
  const field = (key: keyof BusinessSettings) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }) });
  const zones = Intl.supportedValuesOf("timeZone");
  const save = useSave(() => api("/settings", { method: "PUT", json: form }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(undefined, { onSuccess: () => toast("Business settings saved"), onError: (e) => toast(e.message, "bad") });
  };
  return (
    <Card title="Business details">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-muted">These are printed on your receipts.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name" className="sm:col-span-2">{(p) => <Input {...p} {...field("business_name")} required maxLength={80} />}</Field>
          <Field label="Phone" optional>{(p) => <Input {...p} {...field("business_phone")} type="tel" maxLength={40} />}</Field>
          <Field label="Email" optional>{(p) => <Input {...p} {...field("business_email")} type="email" maxLength={200} />}</Field>
        </div>
        <Field label="Address" optional>{(p) => <Textarea {...p} {...field("business_address")} rows={2} maxLength={300} />}</Field>
        <Field label="Receipt message" optional>{(p) => <Input {...p} {...field("receipt_footer")} maxLength={200} />}</Field>
        <h3 className="pt-2 text-base">Currency and time zone</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Currency" hint="Changing this relabels your amounts. It does not convert them.">{(p) => (
            <Select {...p} {...field("currency")}>{Object.keys(CURRENCIES).map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          )}</Field>
          <Field label="Time zone">{(p) => (
            <Select {...p} {...field("timezone")}>
              {(zones.includes(form.timezone) ? zones : [form.timezone, ...zones]).map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}
            </Select>
          )}</Field>
        </div>
        <Button type="submit" busy={save.isPending}>Save business settings</Button>
      </form>
    </Card>
  );
}

function Options({ title, kind, items, label }: { title: string; kind: "methods" | "categories"; items: Option[]; label: string }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const add = useSave((value: string) => api(`/options/${kind}`, { method: "POST", json: { name: value } }));
  const toggle = useSave((item: Option) => api(`/options/${kind}/${item.id}`, { method: "PATCH", json: { isActive: !item.is_active } }));
  const onError = (e: Error) => toast(e.message, "bad");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate(name, { onSuccess: () => { toast(`${name.trim()} added`); setName(""); }, onError });
  };
  return (
    <Card title={title}>
      <p className="mb-2 text-muted">Anything you switch off stays on old records. It just isn't offered for new ones.</p>
      <ul>
        {items.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-4 border-b border-line/60 py-2">
            <span className="min-w-0 break-words">{item.name} {!item.is_active && <span className="text-xs text-muted">(switched off)</span>}</span>
            <Button variant="ghost" busy={toggle.isPending && toggle.variables?.id === item.id} aria-label={`Switch ${item.is_active ? "off" : "on"} ${item.name}`}
              onClick={() => toggle.mutate(item, { onSuccess: () => toast(`${item.name} switched ${item.is_active ? "off" : "on"}`), onError })}>
              {item.is_active ? "Switch off" : "Switch on"}
            </Button>
          </li>
        ))}
      </ul>
      <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-2">
        <Field label={label} className="flex-1">{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />}</Field>
        <Button type="submit" variant="outline" busy={add.isPending}>Add</Button>
      </form>
    </Card>
  );
}

function SampleData() {
  const { hasDemo, isEmpty } = useApp();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const load = useSave(() => api("/demo", { method: "POST" }));
  const remove = useSave(() => api("/demo", { method: "DELETE" }));
  const onError = (e: Error) => toast(e.message, "bad");
  return (
    <Card title="Sample data">
      {hasDemo ? (
        <>
          <p className="mb-4 text-muted">Your dashboard has sample records in it. Remove them when you're ready to use your own.</p>
          <Button variant="outline" onClick={() => setConfirming(true)}>Remove sample data</Button>
        </>
      ) : isEmpty ? (
        <>
          <p className="mb-4 text-muted">Try the dashboard with made-up orders and expenses. You can remove them later.</p>
          <Button variant="outline" busy={load.isPending} onClick={() => load.mutate(undefined, { onSuccess: () => toast("Sample data loaded"), onError })}>Load sample data</Button>
        </>
      ) : (
        <p className="text-muted">Sample data can only be loaded into an empty dashboard.</p>
      )}
      {confirming && (
        <ConfirmDialog title="Remove sample data?" confirm="Remove sample data" busy={remove.isPending} onClose={() => setConfirming(false)}
          onConfirm={() => remove.mutate(undefined, { onSuccess: () => { toast("Sample data removed"); setConfirming(false); }, onError })}>
          This removes the sample records from your dashboard.
        </ConfirmDialog>
      )}
    </Card>
  );
}
