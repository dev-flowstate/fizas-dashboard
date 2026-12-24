import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, ChartColumn, History, LayoutDashboard, LogOut, Menu, ReceiptText, Settings, ShoppingBag, Users, Wallet, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import type { User } from "../../shared/types";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { Logo } from "./brand";
import { cx, IconButton, useToast } from "./ui";

const NAV = [
  ["/", "Overview", LayoutDashboard], ["/orders", "Orders", ShoppingBag], ["/transactions", "Transactions", ArrowLeftRight], ["/expenses", "Expenses", Wallet],
  ["/receipts", "Receipts", ReceiptText], ["/analytics", "Analytics", ChartColumn], ["/customers", "Customers", Users], ["/history", "Financial history", History], ["/settings", "Settings", Settings],
] as const;

function Sidebar({ user, onClose }: { user: User; onClose?: () => void }) {
  const client = useQueryClient();
  const toast = useToast();
  const { pathname } = useLocation();
  const list = useRef<HTMLUListElement>(null);
  const highlight = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    const on = list.current?.querySelector<HTMLElement>("[aria-current=page]");
    Object.assign(highlight.current!.style, on ? { opacity: "1", transform: `translateY(${on.offsetTop}px)` } : { opacity: "0" });
  }, [pathname]);
  const logout = async () => {
    try {
      await api("/auth/logout", { method: "POST" });
      // Nothing private stays in memory after signing out.
      client.clear();
      window.location.assign("/");
    } catch (error) {
      toast((error as Error).message, "bad");
    }
  };
  return (
    <div className="flex h-full flex-col overflow-y-auto bg-linear-to-b from-white via-[#eaf3fb] to-mist px-4 py-6 shadow-card">
      <div className="mb-7 flex items-start justify-between px-2">
        <Link to="/" aria-label="Fiza,s Dashboard, overview" className="rounded-lg"><Logo /></Link>
        {onClose && <IconButton label="Close menu" onClick={onClose}><X /></IconButton>}
      </div>
      <nav aria-label="Main" className="flex-1">
        <ul ref={list} className="relative space-y-1">
          <li ref={highlight} role="presentation" className="fill-denim absolute inset-x-0 top-0 h-11 rounded-control shadow-button transition-[transform,opacity] duration-350 ease-soft" />
          {NAV.map(([to, label, Icon]) => (
            <li key={to}>
              <NavLink to={to} end={to === "/"} className={({ isActive }) => cx("pressable relative flex h-11 items-center gap-3 rounded-control px-3 font-medium", isActive ? "text-ink" : "text-ink hover:bg-frost/70")}>
                <Icon className="size-[18px]" strokeWidth={1.9} aria-hidden="true" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-6 flex items-center gap-3 border-t border-ink/12 px-2 pt-5">
        <Link to="/settings#profile" title="Profile settings" className="flex min-w-0 flex-1 items-center gap-3 rounded-lg">
          <span className="grid size-10 shrink-0 place-items-center fill-pistachio rounded-full font-display text-lg font-medium text-ink" aria-hidden="true">{[...user.name][0]?.toUpperCase()}</span>
          <span className="min-w-0">
            <span className="block truncate font-medium">{user.name}</span>
            <span className="block truncate text-xs text-muted">{user.email}</span>
          </span>
        </Link>
        <IconButton label="Log out" onClick={logout}><LogOut /></IconButton>
      </div>
    </div>
  );
}

export function Shell({ user, children }: { user: User; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { hasDemo } = useApp();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", close);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", close); document.body.style.overflow = ""; };
  }, [open]);
  return (
    <div className="lg:pl-[264px]">
      <a href="#content" className="fixed top-2 left-2 z-50 -translate-y-20 rounded-control fill-denim px-4 py-2 text-ink focus:translate-y-0">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 hidden w-[264px] lg:block"><Sidebar user={user} /></aside>
      <div className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-white/85 backdrop-blur-md px-4 py-2 lg:hidden">
        <Link to="/" aria-label="Overview"><Logo /></Link>
        <IconButton label="Open menu" aria-expanded={open} onClick={() => setOpen(true)} className="size-11"><Menu /></IconButton>
      </div>
      {open && (
        <div className="fixed inset-0 z-30 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" tabIndex={-1} aria-label="Close menu" className="absolute inset-0 bg-ink/45" onClick={() => setOpen(false)} />
          <div className="relative h-full w-[min(300px,86vw)] shadow-float" style={{ animation: "slide-in 220ms var(--ease-soft)" }}><Sidebar user={user} onClose={() => setOpen(false)} /></div>
        </div>
      )}
      {hasDemo && (
        <p className="bg-pistachio-tint px-4 py-2 text-center text-[13px] text-ink">
          You're looking at sample data. <Link to="/settings#sample" className="font-medium underline underline-offset-2">Remove it</Link> before recording real business.
        </p>
      )}
      <main id="content" key={pathname} className="enter mx-auto max-w-[1240px] px-4 py-6 sm:px-8 sm:py-10">{children}</main>
    </div>
  );
}
