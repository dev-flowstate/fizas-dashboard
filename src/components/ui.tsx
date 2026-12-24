import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ButtonHTMLAttributes, CSSProperties, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams, type LinkProps } from "react-router";
import type { Page } from "../../shared/types";
import { useApp } from "../lib/app";
import type { Tone } from "../lib/labels";
import { RANGE_LABEL, rangeOf, type RangeKey } from "../lib/ranges";
import { Mascot } from "./brand";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/* ---------- Buttons ---------- */

const VARIANTS = {
  primary: "fill-denim text-ink shadow-button hover:brightness-105 hover:shadow-lift",
  secondary: "fill-pistachio text-ink shadow-card hover:brightness-105 hover:shadow-lift",
  outline: "border border-line bg-card text-ink shadow-card hover:border-denim hover:bg-white",
  ghost: "text-ink hover:bg-ink/6",
  danger: "bg-bad text-white hover:bg-[#832a21]",
};
type Variant = keyof typeof VARIANTS;
const buttonClass = (variant: Variant, className?: string) =>
  cx("pressable inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-control px-4 font-medium whitespace-nowrap disabled:opacity-55 [&_svg]:size-4", VARIANTS[variant], className);

export function Button({ variant = "primary", busy, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button type="button" {...rest} disabled={rest.disabled || busy} aria-busy={busy} className={buttonClass(variant, className)}>
      {busy && <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />}
      {children}
    </button>
  );
}

export const ButtonLink = ({ variant = "primary", className, ...rest }: LinkProps & { variant?: Variant; className?: string }) => <Link {...rest} className={buttonClass(variant, className)} />;

export function IconButton({ label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest}
      className={cx("pressable inline-grid size-10 shrink-0 place-items-center rounded-control text-muted hover:bg-ink/6 hover:text-ink disabled:opacity-40 [&_svg]:size-[18px]", className)} />
  );
}

/* ---------- Form controls ---------- */

const control = "rounded-control border border-line bg-white px-3 text-ink transition-colors duration-150 placeholder:text-muted/70 hover:border-denim focus:border-blue focus:outline-2 focus:outline-offset-0 focus:outline-denim/35 aria-invalid:border-bad disabled:bg-frost";

/** Controls fill their space unless a width is given. */
const fullWidth = (className?: string) => !/(^| )w-/.test(className ?? "") && "w-full";

/** Label, control and message, tied together for screen readers. The child receives the generated id. */
export function Field({ label, hint, error, optional, className, children }: { label: string; hint?: ReactNode; error?: string | null; optional?: boolean; className?: string; children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode }) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={cx("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">
        {label} {optional && <span className="font-normal text-muted">(optional)</span>}
      </label>
      {children({ id, "aria-describedby": note ? `${id}-note` : undefined, "aria-invalid": error ? true : undefined })}
      {note && <p id={`${id}-note`} className={cx("mt-1.5 text-xs", error ? "text-bad" : "text-muted")}>{note}</p>}
    </div>
  );
}

export const Input = ({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) => <input {...rest} className={cx(control, fullWidth(className), "h-10", className)} />;
export const Textarea = ({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...rest} className={cx(control, "w-full py-2.5", className)} />;
export const Select = ({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...rest} className={cx(control, fullWidth(className), "h-10 appearance-none bg-[url('/chevron.svg')] bg-[length:16px] bg-[position:right_10px_center] bg-no-repeat pr-9", className)} />
);

/** Text input for an amount. Keep the raw text in state and read it with parseMoney from shared/money. */
export function MoneyInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <Input inputMode="decimal" autoComplete="off" placeholder="0" {...rest} className={cx("num", className)} />;
}

/** Drag to choose an amount between nothing and `max`, both in minor units. */
export function AmountSlider({ value, max, onChange, label, format }: { value: number; max: number; onChange: (minor: number) => void; label: string; format: (minor: number) => string }) {
  const shown = Math.min(Math.max(value, 0), max);
  // Whole units only, except that the far end is always the exact total.
  const step = 100;
  return (
    <div>
      <input type="range" min={0} max={Math.ceil(max / step) * step} step={step} value={Math.ceil(shown / step) * step} aria-label={label} aria-valuetext={format(shown)}
        onChange={(e) => onChange(Math.min(Number(e.target.value), max))} className="slider" style={{ "--fill": `${(shown / max) * 100}%` } as CSSProperties} />
      <div className="relative h-8">
        {[25, 50, 75, 100].map((p) => (
          <button key={p} type="button" onClick={() => onChange(p === 100 ? max : Math.round((max * p) / 100 / step) * step || max)} style={p === 100 ? { right: 0 } : { left: `${p}%`, translate: "-50%" }} className="pressable absolute min-h-8 rounded-md px-2 text-xs font-medium text-muted hover:bg-mist/60 hover:text-ink">{p === 100 ? "All of it" : `${p}%`}</button>
        ))}
      </div>
    </div>
  );
}

/* ---------- Surfaces ---------- */

export function Card({ title, action, children, className, flush }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx("min-w-0 rounded-card border border-line/80 bg-card shadow-card transition-shadow duration-300 hover:shadow-lift", className)}>
      {title && (
        <header className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pt-5 pb-4 sm:px-6">
          <h2 className="text-lg">{title}</h2>
          {action}
        </header>
      )}
      <div className={cx(!flush && "px-5 pb-5 sm:px-6 sm:pb-6", !flush && !title && "pt-5 sm:pt-6")}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, actions, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <header className="mb-6 sm:mb-8">
      {back && (
        <Link to={back.to} className="-ml-1 mb-2 inline-flex min-h-8 items-center gap-1 text-[13px] text-muted hover:text-blue">
          <ChevronLeft className="size-4" /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[28px] leading-tight">{title}</h1>
          {description && <p className="mt-1 max-w-[80ch] text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

const TONES: Record<Tone, string> = { good: "bg-good-tint text-good", warn: "bg-warn-tint text-warn", bad: "bg-bad-tint text-bad", blue: "bg-blue-tint text-blue", neutral: "bg-mist/70 text-ink" };

/** Status label. Pass a [label, tone] pair from lib/labels. */
export const Badge = ({ value: [label, tone], className }: { value: [string, Tone]; className?: string }) => (
  <span className={cx("inline-flex h-6 items-center rounded-md px-2 font-sans text-xs font-medium whitespace-nowrap", TONES[tone], className)}>{label}</span>
);
export const DemoTag = ({ show }: { show: number }) => (show ? <span className="ml-1.5 rounded border border-moss/50 px-1 text-[11px] font-normal text-moss">Sample</span> : null);

export function Notice({ tone = "blue", children, action }: { tone?: Tone; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={cx("flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-[13px]", TONES[tone])}>
      <p className="max-w-[75ch]">{children}</p>
      {action}
    </div>
  );
}

/** Label and value pairs for detail pages. Rows whose value is empty are left out. */
export function Details({ rows, className }: { rows: [label: string, value: ReactNode][]; className?: string }) {
  return (
    <dl className={cx("grid gap-x-6 gap-y-4 sm:grid-cols-2", className)}>
      {rows.filter(([, v]) => v !== "" && v !== null && v !== undefined).map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="mt-0.5 break-words whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <Mascot className="bob w-32" paper="#FBFDFF" />
      <h3 className="mt-4 text-xl">{title}</h3>
      {children && <p className="mt-1 max-w-[42ch] text-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cx("skeleton rounded-lg", className)} />;

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className="mb-8 h-9 w-56" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-card lg:col-span-2" />
        <Skeleton className="h-80 rounded-card" />
      </div>
    </div>
  );
}

export function LoadError({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <EmptyState title="This didn't load" action={<Button onClick={retry}>Try again</Button>}>
      {error.message}
    </EmptyState>
  );
}

/* ---------- Tables ---------- */

export type Column<T> = {
  label: string;
  cell: (row: T) => ReactNode;
  align?: "right";
  /** On phones each row becomes a card: "title" and "value" form its first line, "hidden" drops the column. */
  mobile?: "title" | "value" | "hidden";
  className?: string;
};

/** A table on wide screens and a list of cards on phones. The whole row links to `to(row)`. */
export function DataTable<T extends { id: string | number }>({ columns, rows, to, stale }: { columns: Column<T>[]; rows: T[]; to?: (row: T) => string | null; stale?: boolean }) {
  const title = columns.find((c) => c.mobile === "title") ?? columns[0];
  const value = columns.find((c) => c.mobile === "value");
  const rest = columns.filter((c) => c !== title && c !== value && c.mobile !== "hidden");
  const linked = (row: T, content: ReactNode) => {
    const href = to?.(row);
    return href ? <Link to={href} className="font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-blue">{content}</Link> : content;
  };
  return (
    <div className={cx("transition-opacity duration-150", stale && "opacity-55")}>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-y border-line/80 bg-frost/60 text-left text-xs text-muted">
              {columns.map((c) => <th key={c.label} scope="col" className={cx("px-3 py-2.5 font-medium whitespace-nowrap first:pl-6 last:pr-6", c.align === "right" && "text-right")}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="relative border-b border-line/60 transition-colors duration-150 last:border-0 hover:bg-mist/30">
                {columns.map((c, i) => (
                  <td key={c.label} className={cx("px-3 py-3.5 first:pl-6 last:pr-6", c.align === "right" && "num text-right whitespace-nowrap", c.className)}>{i === 0 ? linked(row, c.cell(row)) : c.cell(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="border-t border-line/80 md:hidden">
        {rows.map((row) => (
          <li key={row.id} className="relative border-b border-line/60 px-5 py-4 last:border-0 active:bg-mist/40">
            <div className="flex items-baseline justify-between gap-4">
              <span className="min-w-0">{linked(row, title.cell(row))}</span>
              {value && <span className="num shrink-0 font-medium">{value.cell(row)}</span>}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-muted">
              {rest.map((c) => <span key={c.label} className="min-w-0"><span className="sr-only">{c.label}: </span>{c.cell(row)}</span>)}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TableSkeleton() {
  return (
    <div className="space-y-3 px-6 pb-6" role="status" aria-label="Loading">
      {Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="h-10" />)}
    </div>
  );
}

export function Pagination({ data, onPage }: { data: Page<unknown>; onPage: (page: number) => void }) {
  const pages = Math.ceil(data.total / data.pageSize);
  if (pages < 2) return null;
  const first = (data.page - 1) * data.pageSize + 1;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between border-t border-line/80 px-5 py-3 text-[13px] text-muted sm:px-6">
      <span className="num">{first}–{Math.min(data.total, first + data.pageSize - 1)} of {data.total}</span>
      <span className="flex items-center gap-1">
        <IconButton label="Previous page" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}><ChevronLeft /></IconButton>
        <span className="num px-1">Page {data.page} of {pages}</span>
        <IconButton label="Next page" disabled={data.page >= pages} onClick={() => onPage(data.page + 1)}><ChevronRight /></IconButton>
      </span>
    </nav>
  );
}

/* ---------- Filters ---------- */

/** Filters live in the URL, so refreshing or going back keeps them. Changing any filter returns to page 1. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const values = useMemo(() => Object.fromEntries(params) as Record<string, string | undefined>, [params]);
  const set = useCallback((changes: Record<string, string>) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (!("page" in changes)) next.delete("page");
      for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key);
      return next;
    }, { replace: true });
  }, [setParams]);
  return { values, set, active: Object.keys(values).some((k) => k !== "page" && k !== "sort"), clear: () => setParams({}, { replace: true }) };
}
export type Filters = ReturnType<typeof useFilters>;

export function SearchBox({ filters, placeholder }: { filters: Filters; placeholder: string }) {
  const [text, setText] = useState(filters.values.q ?? "");
  const { set } = filters;
  const current = filters.values.q ?? "";
  useEffect(() => {
    if (text === current) return;
    const timer = setTimeout(() => set({ q: text }), 250);
    return () => clearTimeout(timer);
    // Only typing starts the timer.
  }, [text]);
  useEffect(() => { if (!current) setText(""); }, [current]);
  return (
    <div className="relative min-w-52 flex-1">
      <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted" aria-hidden="true" />
      <Input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="pl-9" />
    </div>
  );
}

export function FilterSelect({ filters, name, label, options }: { filters: Filters; name: string; label: string; options: [value: string, label: string][] }) {
  return (
    <Select aria-label={label} value={filters.values[name] ?? ""} onChange={(e) => filters.set({ [name]: e.target.value })} className="w-auto max-w-full max-sm:flex-1">
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </Select>
  );
}

/** Date presets plus custom dates, stored as range/from/to in the URL. "" means any date. */
export function DateFilter({ filters }: { filters: Filters }) {
  const { today } = useApp();
  const { range = "", from = "", to = "" } = filters.values;
  const pick = (key: string) => {
    if (key === "" || key === "custom") return filters.set({ range: key, from: key ? from : "", to: key ? to : "" });
    const r = rangeOf(key as Exclude<RangeKey, "custom">, today());
    filters.set({ range: key, from: r.from, to: r.to });
  };
  const keys: RangeKey[] = ["today", "yesterday", "7d", "30d", "month", "last_month", "year", "custom"];
  return (
    <>
      <Select aria-label="Date range" value={range} onChange={(e) => pick(e.target.value)} className="w-auto max-sm:flex-1">
        <option value="">Any date</option>
        {keys.map((k) => <option key={k} value={k}>{RANGE_LABEL[k]}</option>)}
      </Select>
      {range === "custom" && (
        <span className="flex items-center gap-2 max-sm:w-full">
          <Input type="date" aria-label="From" value={from} max={to || undefined} onChange={(e) => filters.set({ from: e.target.value })} />
          <span className="text-muted">to</span>
          <Input type="date" aria-label="To" value={to} min={from || undefined} onChange={(e) => filters.set({ to: e.target.value })} />
        </span>
      )}
    </>
  );
}

export function FilterBar({ filters, children }: { filters: Filters; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 px-5 py-4 sm:px-6">
      {children}
      {filters.active && <Button variant="ghost" onClick={filters.clear} className="px-3"><X /> Clear</Button>}
    </div>
  );
}

/** A row of choices where exactly one is on. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const group = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const on = group.current?.querySelector<HTMLElement>("[aria-pressed=true]");
      if (on && thumb.current) Object.assign(thumb.current.style, { width: `${on.offsetWidth}px`, transform: `translateX(${on.offsetLeft}px)` });
    };
    place();
    // Widths change when the web font arrives or the screen turns.
    const watch = new ResizeObserver(place);
    for (const button of group.current!.children) watch.observe(button);
    return () => watch.disconnect();
  }, [value]);
  return (
    <div ref={group} role="group" aria-label={label} className="relative flex max-w-full overflow-x-auto rounded-control bg-mist/70 p-1">
      <span ref={thumb} aria-hidden="true" className="absolute left-0 h-8 rounded-md bg-white shadow-card transition-[transform,width] duration-300 ease-soft" />
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}
          className={cx("pressable relative h-8 rounded-md px-3 text-[13px] font-medium whitespace-nowrap", key === value ? "text-blue" : "text-muted hover:text-ink")}>
          {text}
        </button>
      ))}
    </div>
  );
}

/* ---------- Dialogs and toasts ---------- */

/** Render it only while it should be open. Escape, the close button and the backdrop all call onClose. */
export function Dialog({ title, description, onClose, children, wide }: { title: string; description?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return createPortal(
    <dialog ref={ref} aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => e.target === ref.current && onClose()}
      className={cx("max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] overflow-y-auto rounded-[20px] bg-card text-ink shadow-float", wide ? "max-w-3xl" : "max-w-lg")}>
      <div className="p-5 sm:p-7">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-[22px] leading-tight">{title}</h2>
            {description && <div className="mt-1 text-[13px] text-muted">{description}</div>}
          </div>
          <IconButton label="Close" onClick={onClose} className="-mt-1.5 -mr-2"><X /></IconButton>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}

export const DialogActions = ({ children }: { children: ReactNode }) => <div className="mt-6 flex flex-wrap justify-end gap-2">{children}</div>;

export function ConfirmDialog({ title, children, confirm, busy, onConfirm, onClose }: { title: string; children: ReactNode; confirm: string; busy?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="text-muted">{children}</div>
      <DialogActions>
        <Button variant="outline" onClick={onClose}>Keep it</Button>
        <Button variant="danger" busy={busy} onClick={onConfirm}>{confirm}</Button>
      </DialogActions>
    </Dialog>
  );
}

type Toast = { id: number; text: string; tone: "good" | "bad" };
const ToastContext = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});

/** const toast = useToast(); toast("Order created"); toast(error.message, "bad") */
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const region = useRef<HTMLDivElement>(null);
  const push = useCallback((text: string, tone: Toast["tone"] = "good") => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), tone === "bad" ? 7000 : 4000);
  }, []);
  // A popover sits in the top layer, so messages stay visible above an open dialog.
  useEffect(() => {
    region.current?.hidePopover?.();
    if (toasts.length) region.current?.showPopover?.();
  }, [toasts]);
  return (
    <ToastContext value={push}>
      {children}
      <div ref={region} popover="manual" role="status" aria-live="polite" className="fixed inset-auto right-4 bottom-4 m-0 w-[min(360px,calc(100vw-32px))] bg-transparent">
        <div className="space-y-2">
          {toasts.map((t) => (
            <div key={t.id} className={cx("enter flex items-center gap-3 rounded-xl px-4 py-3 text-[13px] text-white shadow-float", t.tone === "good" ? "bg-ink" : "bg-bad")}>
              {t.tone === "good" && <Mascot className="size-8 shrink-0" ink="#E6F1FA" paper="#14283C" />}
              {t.text}
            </div>
          ))}
        </div>
      </div>
    </ToastContext>
  );
}

/** A large amount that shrinks to stay on one line. `fit` is the longest text in its row, so neighbours match. */
export function Figure({ children, size, fit = children, className, count }: { children: string; size: number; fit?: string; className?: string; /** Count up to the value when it appears or changes. */ count?: boolean }) {
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = text.current!, number = children.match(/\d[\d,]*(\.\d+)?/)?.[0];
    if (!count || !number || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const target = Number(number.replaceAll(",", ""));
    let start = 0, frame = requestAnimationFrame(function step(now) {
      start ||= now;
      const t = Math.min((now - start) / 800, 1);
      el.textContent = t < 1 ? children.replace(number, Math.round(target * (1 - (1 - t) ** 4)).toLocaleString("en")) : children;
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => { cancelAnimationFrame(frame); el.textContent = children; };
  }, [children, count]);
  return (
    <div className={cx("@container", className)}>
      <p ref={text} className="num font-display leading-tight font-medium whitespace-nowrap" style={{ fontSize: `min(${size}px, ${(165 / fit.length).toFixed(2)}cqi)` }}>{children}</p>
    </div>
  );
}
