import { Download, Printer, Share2 } from "lucide-react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ReceiptDoc } from "../../shared/types";
import { useApi } from "../lib/api";
import { useApp } from "../lib/app";
import { saveBlob } from "../lib/download";
import { receiptModel, type ReceiptLine, type ReceiptModel } from "../lib/receipt";
import { Mascot } from "./brand";
import { Button, cx, LoadError, Skeleton, useToast } from "./ui";

const Lines = ({ rows, className }: { rows: ReceiptLine[]; className?: string }) => (
  <dl className={cx("space-y-2", className)}>
    {rows.map((r) => (
      <div key={r.label} className={cx("flex justify-between gap-6", r.strong ? "font-semibold" : "text-muted")}>
        <dt className="shrink-0">{r.label}</dt>
        <dd className="num min-w-0 text-right break-words whitespace-pre-line text-ink">{r.value}</dd>
      </div>
    ))}
  </dl>
);

function Paper({ m }: { m: ReceiptModel }) {
  return (
    <article className="overflow-hidden rounded-xl border border-line bg-white text-[13px]">
      <header className="printed relative flex items-start justify-between gap-4 bg-blue px-5 py-6 text-paper sm:px-7">
        <div className="min-w-0">
          <p className="font-display text-2xl leading-tight font-medium">{m.business.name}</p>
          {m.business.lines.map((l) => <p key={l} className="mt-1 text-xs opacity-85">{l}</p>)}
          <p className="mt-4 font-medium">{m.title}</p>
          <p className="num opacity-85">{m.number}</p>
        </div>
        <Mascot className="w-20 shrink-0" ink="#F2EFEA" paper="#0725B0" />
      </header>
      <div className="space-y-6 px-5 py-6 sm:px-7">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="min-w-0">
            <p className="text-xs text-muted">{m.party.heading}</p>
            <p className="mt-0.5 text-[15px] font-semibold break-words">{m.party.name}</p>
            {m.party.lines.map((l) => <p key={l} className="mt-0.5 break-words text-muted">{l}</p>)}
          </div>
          <Lines rows={m.meta} />
        </div>
        {m.stamp && <p className="inline-block -rotate-3 rounded-md border-2 border-bad px-3 py-0.5 font-display text-xl font-medium text-bad">{m.stamp}</p>}
        {m.items.length > 0 && (
          <table className="w-full">
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th className="pb-2 font-medium">Item</th><th className="pb-2 text-right font-medium">Qty</th><th className="hidden pb-2 text-right font-medium sm:table-cell">Price</th><th className="pb-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {m.items.map((i, n) => (
                <tr key={n} className="border-b border-line/60 align-top">
                  <td className="py-2.5 pr-3"><span className="font-medium">{i.name}</span>{i.description && <span className="block text-xs text-muted">{i.description}</span>}</td>
                  <td className="num py-2.5 text-right">{i.quantity}</td>
                  <td className="num hidden py-2.5 pl-3 text-right whitespace-nowrap sm:table-cell">{i.price}</td>
                  <td className="num py-2.5 pl-3 text-right whitespace-nowrap">{i.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {m.totals.length > 0 && <Lines rows={m.totals} className="ml-auto max-w-72" />}
        <div className={cx("flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-paper px-5 py-4", m.items.length > 0 && "ml-auto sm:max-w-80")}>
          <span>{m.hero.label}</span>
          <span className="font-display text-2xl font-medium text-blue">{m.hero.value}</span>
        </div>
        {m.details.length > 0 && <Lines rows={m.details} />}
        {m.footer && <p className="pt-1 text-center font-display text-base text-blue">{m.footer}</p>}
      </div>
    </article>
  );
}

/** The receipt itself with its Download PDF, Print and Share buttons. */
export function ReceiptPanel({ receiptId }: { receiptId: string }) {
  const { data, error, refetch } = useApi<ReceiptDoc>(`/receipts/${receiptId}`);
  const { settings } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(false);
  const shareReady = useRef<File | null>(null);
  if (error) return <LoadError error={error} retry={refetch} />;
  if (!data) return <Skeleton className="h-96 rounded-xl" />;
  const model = receiptModel(data, settings);

  const makePdf = async () => {
    const { receiptPdf } = await import("../lib/pdf");
    return new File([await receiptPdf(model)], `${model.number}.pdf`, { type: "application/pdf" });
  };
  const run = (task: () => Promise<void>) => async () => {
    setBusy(true);
    try { await task(); } catch (e) { if ((e as Error).name !== "AbortError") toast((e as Error).message, "bad"); } finally { setBusy(false); }
  };
  const print = () => {
    setPrinting(true);
    document.body.classList.add("printing");
    // Let React place the copy before the print dialog opens.
    setTimeout(() => {
      window.print();
      document.body.classList.remove("printing");
      setPrinting(false);
    }, 60);
  };
  const share = async () => {
    const file = (shareReady.current ??= await makePdf());
    if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title: `${model.title} ${model.number}` });
    const text = [`${model.business.name}: ${model.title} ${model.number}`, `${model.party.heading} ${model.party.name}`, ...[...model.meta, ...model.totals, model.hero].map((r) => `${r.label}: ${r.value}`)].join("\n");
    await navigator.clipboard.writeText(text);
    toast("Receipt details copied, ready to paste into a message");
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button busy={busy} onClick={run(async () => { const f = await makePdf(); saveBlob(f, f.name); toast("Receipt downloaded"); })}><Download /> Download PDF</Button>
        <Button variant="outline" onClick={print}><Printer /> Print</Button>
        <Button variant="outline" disabled={busy} onClick={run(share)}><Share2 /> Share</Button>
      </div>
      <Paper m={model} />
      {printing && createPortal(<Paper m={model} />, document.getElementById("print-root")!)}
    </div>
  );
}
