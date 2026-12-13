"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, CheckCircle, LogoutIcon, ShieldCheck } from "@/components/icons";
import { OrderStatusBadge, RiskBadge } from "@/components/badges";
import { formatDateTime, formatMoney } from "@/lib/format";
import { LEG_STATUS_META } from "@/lib/order-status";

export interface PartnerOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  city: string;
  totalCents: number;
  status: string;
  riskLevel: string;
  riskScore: number;
  promisedAt: string;
  trackingId: string | null;
  items: { name: string; quantity: number }[];
  legs: { seq: number; fromLabel: string; toLabel: string; status: string }[];
}

interface PartnerInfo {
  name: string;
  code: string;
  role: string;
  city: string;
}

export default function PartnerConsole(
  props:
    | { mode: "login" }
    | { mode: "dashboard"; partner: PartnerInfo; orders: PartnerOrder[] }
) {
  if (props.mode === "login") return <LoginForm />;
  return <Dashboard partner={props.partner} orders={props.orders} />;
}

/* --------------------------------- Login ---------------------------------- */

function LoginForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/partner/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, pin }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not sign in.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mt-6 space-y-4 p-6">
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Partner code</span>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="e.g. SUP-01"
          autoComplete="username"
          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm uppercase tracking-wide focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        />
      </label>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">PIN</span>
        <input
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          placeholder="4–6 digits"
          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm tracking-widest focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        />
      </label>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || !code.trim() || pin.length < 4}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 disabled:opacity-50"
      >
        <ShieldCheck className="h-4 w-4" />
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

/* -------------------------------- Dashboard ------------------------------- */

function Dashboard({
  partner,
  orders,
}: {
  partner: PartnerInfo;
  orders: PartnerOrder[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const waiting = orders.filter((order) =>
    actionFor(partner.role, order) !== null
  ).length;
  const inChain = orders.filter(
    (order) => !["DELIVERED", "CANCELLED"].includes(order.status)
  ).length;
  const delivered = orders.filter((order) => order.status === "DELIVERED").length;

  async function perform(order: PartnerOrder, action: string, label: string) {
    setBusyId(order.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/partner/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not update the order.");
        return;
      }
      setNotice(`${order.orderNumber}: ${label.toLowerCase()} recorded.`);
      router.refresh();
    } catch {
      setError("Network error.");
    } finally {
      setBusyId(null);
    }
  }

  async function signOut() {
    await fetch("/api/partner/logout", { method: "POST" });
    router.refresh();
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">Partner portal</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {partner.name}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            <span className="font-mono">{partner.code}</span> ·{" "}
            {partner.role === "SUPPLIER" ? "Main provider" : "Intermediate hub"} ·{" "}
            {partner.city}
          </p>
        </div>
        <button
          type="button"
          onClick={signOut}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-600 shadow-sm hover:bg-slate-50"
        >
          <LogoutIcon className="h-4 w-4" />
          Sign out
        </button>
      </div>

      <dl className="mt-6 grid gap-4 sm:grid-cols-3">
        {[
          ["Waiting on you", waiting, "Orders with an available action"],
          ["In the chain", inChain, "Dispatched but not yet delivered"],
          ["Delivered", delivered, "Completed orders"],
        ].map(([label, value, hint]) => (
          <div key={String(label)} className="card p-5">
            <dt className="text-sm font-medium text-slate-500">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {value}
            </dd>
            <p className="mt-1 text-xs text-slate-400">{hint}</p>
          </div>
        ))}
      </dl>

      {error && (
        <p role="alert" className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-5 flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle className="h-4 w-4 text-emerald-600" />
          {notice}
        </p>
      )}

      <div className="mt-6 space-y-4">
        {orders.length === 0 && (
          <div className="card p-10 text-center text-sm text-slate-500">
            No orders have been routed to you yet.
          </div>
        )}

        {orders.map((order) => {
          const action = actionFor(partner.role, order);
          const blockedByPreflight =
            partner.role === "SUPPLIER" && order.status === "PREFLIGHT_HOLD";
          return (
            <article key={order.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/track/${order.orderNumber}`}
                      className="font-mono text-sm font-bold text-slate-900 hover:text-brand-700"
                    >
                      {order.orderNumber}
                    </Link>
                    <OrderStatusBadge status={order.status} />
                    <RiskBadge level={order.riskLevel} score={order.riskScore} />
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600">
                    {order.customerName} · {order.city} ·{" "}
                    {formatMoney(order.totalCents)}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Promised {formatDateTime(order.promisedAt)} ·{" "}
                    {order.items
                      .map((item) => `${item.quantity}× ${item.name}`)
                      .join(", ")}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-2">
                  {action ? (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => perform(order, action.action, action.label)}
                      className="flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 disabled:opacity-60"
                    >
                      {busyId === order.id ? "Working…" : action.label}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : blockedByPreflight ? (
                    <span className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                      Awaiting operations release
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">
                      {order.status === "DELIVERED"
                        ? "Completed"
                        : "No action for your role"}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                {order.legs.map((leg) => {
                  const meta = LEG_STATUS_META[leg.status];
                  return (
                    <div
                      key={leg.seq}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Leg {leg.seq}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${meta?.badge ?? "bg-slate-100 text-slate-600 ring-slate-200"}`}
                        >
                          <span
                            className={`h-1 w-1 rounded-full ${meta?.dot ?? "bg-slate-400"}`}
                          />
                          {meta?.label ?? leg.status}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-slate-600">
                        {leg.fromLabel} → {leg.toLabel}
                      </p>
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function actionFor(
  role: string,
  order: PartnerOrder
): { action: "DISPATCH" | "RECEIVE" | "HANDOVER"; label: string } | null {
  if (role === "SUPPLIER" && order.status === "PLACED") {
    return { action: "DISPATCH", label: "Dispatch parcel" };
  }
  if (role === "INTERMEDIARY" && order.status === "DISPATCHED") {
    return { action: "RECEIVE", label: "Receive at hub" };
  }
  if (role === "INTERMEDIARY" && order.status === "AT_INTERMEDIARY") {
    return { action: "HANDOVER", label: "Hand to last-mile" };
  }
  return null;
}
