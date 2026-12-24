import { Download, FileText, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import type { Attachment, AuditRow } from "../../shared/types";
import { api, uploadFile, useSave } from "../lib/api";
import { useApp } from "../lib/app";
import { EVENT } from "../lib/labels";
import { Button, Card, ConfirmDialog, Dialog, IconButton, Notice, useToast } from "./ui";

export const ACCEPT = "image/png,image/jpeg,image/webp,application/pdf";
const size = (bytes: number) => (bytes < 1_048_576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1_048_576).toFixed(1)} MB`);

/** A file input for forms. Upload the chosen file with uploadFile() after the record has been saved. */
export function FilePicker({ file, onChange, label }: { file: File | null; onChange: (file: File | null) => void; label: string }) {
  const { storageEnabled } = useApp();
  if (!storageEnabled) return <p className="rounded-control bg-frost px-3 py-2.5 text-xs text-muted">File uploads are off until Cloudflare R2 storage is switched on.</p>;
  return (
    <label className="flex min-h-12 items-center gap-3 rounded-control border border-dashed border-moss/60 px-4 py-2 text-[13px] transition-colors duration-150 hover:bg-frost has-focus-visible:outline-2 has-focus-visible:outline-blue">
      <Upload className="size-4 shrink-0 text-moss" aria-hidden="true" />
      <span className="min-w-0 truncate">{file ? `${file.name} (${size(file.size)})` : <>{label} <span className="text-muted">PNG, JPG, WebP or PDF, up to 10 MB</span></>}</span>
      <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => onChange(e.target.files?.[0] ?? null)} />
    </label>
  );
}

/** Uploaded proof and documents, shown inline, with upload and remove. */
export function Attachments({ files, parentType, parentId, category, title }: { files: Attachment[]; parentType: "order" | "transaction" | "expense"; parentId: string; category: "payment_proof" | "receipt"; title: string }) {
  const { storageEnabled, dateTime } = useApp();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<Attachment | null>(null);
  const [removing, setRemoving] = useState<Attachment | null>(null);
  const upload = useSave((file: File) => uploadFile(file, parentType, parentId, category));
  const remove = useSave((id: string) => api<{ id: string }>(`/files/${id}`, { method: "DELETE" }));
  const onError = (e: Error) => toast(e.message, "bad");
  return (
    <Card title={title} action={storageEnabled && <Button variant="outline" busy={upload.isPending} onClick={() => input.current?.click()}><Upload /> Upload</Button>}>
      <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) upload.mutate(file, { onSuccess: () => toast("File uploaded"), onError });
      }} />
      {!storageEnabled && <Notice tone="warn">Uploads are off until Cloudflare R2 storage is switched on for this account.</Notice>}
      {storageEnabled && !files.length && <p className="text-muted">Nothing uploaded yet. Add a screenshot, photo or PDF.</p>}
      {files.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {files.map((f) => (
            <li key={f.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-line/80 bg-white p-2">
              <button type="button" onClick={() => setOpen(f)} aria-label={`View ${f.file_name}`} className="pressable grid size-16 shrink-0 place-items-center overflow-hidden rounded-md bg-frost">
                {f.mime_type.startsWith("image/") ? <img src={`/api/files/${f.id}`} alt="" loading="lazy" className="size-full object-cover outline outline-1 -outline-offset-1 outline-black/10" /> : <FileText className="size-6 text-moss" />}
              </button>
              <span className="min-w-0 flex-1 text-[13px]">
                <span className="block truncate font-medium" title={f.file_name}>{f.file_name}</span>
                <span className="block text-xs text-muted">{size(f.size_bytes)}{f.txn_no && parentType === "order" ? `, on ${f.txn_no}` : ""}</span>
                <span className="block text-xs text-muted">{dateTime(f.created_at)}</span>
              </span>
              <IconButton label={`Remove ${f.file_name}`} onClick={() => setRemoving(f)}><Trash2 /></IconButton>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <Dialog wide title={open.file_name} onClose={() => setOpen(null)}>
          {open.mime_type.startsWith("image/")
            ? <img src={`/api/files/${open.id}`} alt={open.file_name} className="mx-auto max-h-[65dvh] rounded-lg outline outline-1 -outline-offset-1 outline-black/10" />
            : <iframe src={`/api/files/${open.id}`} title={open.file_name} className="h-[65dvh] w-full rounded-lg border border-line" />}
          <a href={`/api/files/${open.id}?download=1`} download className="mt-4 inline-flex min-h-10 items-center gap-2 font-medium text-blue hover:underline"><Download className="size-4" /> Download</a>
        </Dialog>
      )}
      {removing && (
        <ConfirmDialog title="Remove this file?" confirm="Remove file" busy={remove.isPending} onClose={() => setRemoving(null)}
          onConfirm={() => remove.mutate(removing.id, { onSuccess: () => { toast("File removed"); setRemoving(null); }, onError })}>
          {removing.file_name} will no longer appear here. The removal stays in the financial history.
        </ConfirmDialog>
      )}
    </Card>
  );
}

/** Where an audit entry leads, or null when its record has no page. */
export function auditLink(row: AuditRow): string | null {
  if (!row.entity_id) return row.entity_type === "settings" ? "/settings" : null;
  if (row.event === "order_deleted" || row.event === "expense_deleted") return null;
  return `/${{ order: "orders", transaction: "transactions", expense: "expenses", customer: "customers", receipt: "receipts", settings: "settings" }[row.entity_type]}/${row.entity_id}`;
}

const FIELD: Record<string, string> = { amount_minor: "Amount", total_minor: "Total", discount_minor: "Discount", charges_minor: "Additional charges", occurred_at: "Date", order_date: "Order date", receipt_footer: "Receipt message" };

/** What changed in an edit, as "Field: before → after". */
export function Changes({ row }: { row: AuditRow }) {
  const { money, dateTime } = useApp();
  const details = JSON.parse(row.details) as { before?: Record<string, unknown>; after?: Record<string, unknown>; reason?: string; file?: string };
  const { before, after } = details;
  const show = (key: string, v: unknown) => (v === "" || v === null || v === undefined ? "empty" : key.endsWith("_minor") ? money(Number(v)) : key.endsWith("_at") || key.endsWith("_date") ? dateTime(String(v)) : String(v));
  if (details.reason) return <p className="text-xs text-muted">Reason: {details.reason}</p>;
  if (details.file) return <p className="text-xs text-muted">{details.file}</p>;
  if (!before || !after) return null;
  const keys = Object.keys(after).filter((k) => String(before[k] ?? "") !== String(after[k] ?? ""));
  if (!keys.length) return <p className="text-xs text-muted">Saved without changes</p>;
  return (
    <ul className="space-y-0.5 text-xs text-muted">
      {keys.map((k) => <li key={k} className="break-words"><span className="text-ink">{FIELD[k] ?? k.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase())}:</span> {show(k, before[k])} → {show(k, after[k])}</li>)}
    </ul>
  );
}

/** Vertical history for a detail page. */
export function HistoryList({ rows }: { rows: AuditRow[] }) {
  const { dateTime, money } = useApp();
  return (
    <ol className="relative space-y-5 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-line">
      {rows.map((row) => {
        const to = row.entity_type === "transaction" || row.entity_type === "receipt" ? auditLink(row) : null;
        return (
          <li key={row.id} className="relative pl-7">
            <span className="absolute top-[5px] left-0 size-[11px] rounded-full border-2 border-card bg-denim" aria-hidden="true" />
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <p className="font-medium">{EVENT[row.event]}{to && <> <Link to={to} className="font-normal text-blue hover:underline">{row.ref}</Link></>}</p>
              {row.amount_minor !== null && row.entity_type !== "receipt" && <span className="num text-[13px]">{money(row.amount_minor)}</span>}
            </div>
            <p className="text-xs text-muted">{dateTime(row.at)} by {row.user_name}</p>
            <div className="mt-1"><Changes row={row} /></div>
          </li>
        );
      })}
    </ol>
  );
}
