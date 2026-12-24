import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router";
import type { Session } from "../shared/types";
import { Shell } from "./components/Shell";
import { ButtonLink, EmptyState, LoadError, PageSkeleton } from "./components/ui";
import { apiQuery } from "./lib/api";
import { SignIn } from "./pages/SignIn";

const Overview = lazy(() => import("./pages/Overview"));
const Orders = lazy(() => import("./pages/Orders"));
const OrderForm = lazy(() => import("./pages/OrderForm"));
const OrderDetail = lazy(() => import("./pages/OrderDetail"));
const Transactions = lazy(() => import("./pages/Transactions"));
const TransactionDetail = lazy(() => import("./pages/TransactionDetail"));
const Expenses = lazy(() => import("./pages/Expenses"));
const ExpenseDetail = lazy(() => import("./pages/ExpenseDetail"));
const Receipts = lazy(() => import("./pages/Receipts"));
const ReceiptDetail = lazy(() => import("./pages/ReceiptDetail"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Customers = lazy(() => import("./pages/Customers"));
const CustomerDetail = lazy(() => import("./pages/CustomerDetail"));
const History = lazy(() => import("./pages/History"));
const Settings = lazy(() => import("./pages/Settings"));

export function App() {
  const session = useQuery({ ...apiQuery<Session>("/auth/session"), staleTime: Infinity });
  if (session.error) return <LoadError error={session.error} retry={() => session.refetch()} />;
  if (!session.data) return null;
  if (!session.data.user) return <SignIn needsSetup={session.data.needsSetup} />;
  return (
    <Suspense>
      <Shell user={session.data.user}>
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            <Route index element={<Overview />} />
            <Route path="orders" element={<Orders />} />
            <Route path="orders/new" element={<OrderForm />} />
            <Route path="orders/:id" element={<OrderDetail />} />
            <Route path="orders/:id/edit" element={<OrderForm />} />
            <Route path="transactions" element={<Transactions />} />
            <Route path="transactions/:id" element={<TransactionDetail />} />
            <Route path="expenses" element={<Expenses />} />
            <Route path="expenses/:id" element={<ExpenseDetail />} />
            <Route path="receipts" element={<Receipts />} />
            <Route path="receipts/:id" element={<ReceiptDetail />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="customers" element={<Customers />} />
            <Route path="customers/:id" element={<CustomerDetail />} />
            <Route path="history" element={<History />} />
            <Route path="settings" element={<Settings user={session.data.user} />} />
            <Route path="*" element={<EmptyState title="Nothing lives here" action={<ButtonLink to="/">Back to overview</ButtonLink>}>That page doesn't exist, or it moved.</EmptyState>} />
          </Routes>
        </Suspense>
      </Shell>
    </Suspense>
  );
}
