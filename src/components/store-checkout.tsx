"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle, ShieldCheck } from "@/components/icons";
import { formatMoney } from "@/lib/format";
import { ORDER_STATUS_META, RISK_META } from "@/lib/order-status";
import type { RiskAssessment } from "@/lib/risk";

export interface StoreProduct {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  priceCents: number;
  stock: number;
  fragile: boolean;
}

export interface CityOption {
  id: string;
  name: string;
  state: string;
  etaDays: number;
}

interface Defaults {
  customerName: string;
  customerPhone: string;
  address: string;
  landmark: string;
  cityId: string;
  pincode: string;
}

interface PreviewResult {
  risk: RiskAssessment;
  totalCents: number;
  etaDays: number;
  city: string;
  rider: { name: string; employeeId: string };
}

interface PlaceResult {
  orderNumber: string;
  trackingId: string;
  status: string;
  totalCents: number;
  risk: RiskAssessment;
  rider: { name: string; employeeId: string };
}

export default function StoreCheckout({
  products,
  cities,
  defaults,
}: {
  products: StoreProduct[];
  cities: CityOption[];
  defaults: Defaults;
}) {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [form, setForm] = useState(defaults);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [placed, setPlaced] = useState<PlaceResult | null>(null);

  const lines = useMemo(
    () =>
      products.flatMap((product) => {
        const quantity = cart[product.id] ?? 0;
        return quantity > 0 ? [{ product, quantity }] : [];
      }),
    [products, cart]
  );
  const totalCents = lines.reduce(
    (sum, line) => sum + line.product.priceCents * line.quantity,
    0
  );
  const units = lines.reduce((sum, line) => sum + line.quantity, 0);

  function updateCart(product: StoreProduct, quantity: number) {
    const next = Math.max(0, Math.min(10, product.stock, quantity));
    setCart((current) => {
      const copy = { ...current };
      if (next === 0) delete copy[product.id];
      else copy[product.id] = next;
      return copy;
    });
    setPreview(null);
    setNotice(null);
    setError(null);
  }

  function updateField(field: keyof Defaults, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setPreview(null);
    setNotice(null);
    setError(null);
  }

  function payload() {
    return {
      customerName: form.customerName,
      customerPhone: form.customerPhone,
      address: form.address,
      landmark: form.landmark || undefined,
      cityId: form.cityId,
      pincode: form.pincode,
      items: lines.map((line) => ({
        productId: line.product.id,
        quantity: line.quantity,
      })),
    };
  }

  async function runPreview(quiet = false): Promise<boolean> {
    if (lines.length === 0) {
      setError("Add at least one product to the order.");
      return false;
    }
    if (!form.customerName.trim() || !form.customerPhone.trim()) {
      setError("Add the customer name and phone number.");
      return false;
    }
    if (!/^\d{6}$/.test(form.pincode.replace(/\s+/g, ""))) {
      setError("Enter a valid 6-digit PIN code.");
      return false;
    }

    setPreviewBusy(true);
    setError(null);
    if (!quiet) setNotice(null);
    try {
      const res = await fetch("/api/orders/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not run the pre-flight check.");
        return false;
      }
      setPreview(data as PreviewResult);
      return true;
    } catch {
      setError("Network error — could not run the pre-flight check.");
      return false;
    } finally {
      setPreviewBusy(false);
    }
  }

  async function placeOrder() {
    if (!preview) {
      const ok = await runPreview();
      if (ok) {
        setNotice(
          "Pre-flight check complete. Review the findings below, then place the order."
        );
      }
      return;
    }

    setPlacing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not place the order.");
        return;
      }
      setPlaced(data as PlaceResult);
      setCart({});
      setPreview(null);
    } catch {
      setError("Network error — could not place the order.");
    } finally {
      setPlacing(false);
    }
  }

  if (placed) {
    return <OrderSuccess order={placed} onReset={() => setPlaced(null)} />;
  }

  const city = cities.find((c) => c.id === form.cityId) ?? cities[0];
  const risk = preview?.risk;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div>
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Shop the catalog</h2>
            <p className="text-sm text-slate-500">
              Stock is owned and dispatched by Apex Supply Co.
            </p>
          </div>
          <span className="hidden text-xs font-medium text-slate-400 sm:block">
            {products.length} products
          </span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {products.map((product) => {
            const quantity = cart[product.id] ?? 0;
            return (
              <article key={product.id} className="card flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {product.category}
                  </span>
                  {product.fragile && (
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200">
                      Fragile
                    </span>
                  )}
                </div>
                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  {product.name}
                </h3>
                <p className="mt-1 flex-1 text-sm leading-relaxed text-slate-500">
                  {product.description}
                </p>
                <div className="mt-4 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-lg font-bold tracking-tight text-slate-900">
                      {formatMoney(product.priceCents)}
                    </p>
                    <p
                      className={`text-xs ${
                        product.stock <= 5 ? "font-medium text-amber-600" : "text-slate-400"
                      }`}
                    >
                      {product.stock <= 5 ? `Only ${product.stock} left` : `${product.stock} in stock`}
                    </p>
                  </div>
                  {quantity === 0 ? (
                    <button
                      type="button"
                      onClick={() => updateCart(product, 1)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
                    >
                      Add
                    </button>
                  ) : (
                    <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white p-1">
                      <button
                        type="button"
                        onClick={() => updateCart(product, quantity - 1)}
                        aria-label={`Remove one ${product.name}`}
                        className="h-7 w-7 rounded-md text-slate-500 hover:bg-slate-100"
                      >
                        −
                      </button>
                      <span className="w-6 text-center text-sm font-semibold text-slate-800">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCart(product, quantity + 1)}
                        aria-label={`Add one ${product.name}`}
                        className="h-7 w-7 rounded-md text-slate-500 hover:bg-slate-100"
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="card overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Checkout</h2>
              <span className="text-xs font-medium text-slate-500">
                {units} {units === 1 ? "item" : "items"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Served by {city?.name} · ETA {city?.etaDays}{" "}
              {city?.etaDays === 1 ? "day" : "days"}
            </p>
          </div>

          <div className="max-h-[45vh] overflow-y-auto border-b border-slate-200 px-5 py-4">
            {lines.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">
                Your cart is empty. Add a product to begin.
              </p>
            ) : (
              <ul className="space-y-3">
                {lines.map((line) => (
                  <li key={line.product.id} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">
                        {line.product.name}
                      </p>
                      <p className="text-xs text-slate-400">
                        {line.quantity} × {formatMoney(line.product.priceCents)}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-slate-900">
                      {formatMoney(line.product.priceCents * line.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="px-5 py-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">Subtotal</span>
              <span className="font-semibold text-slate-900">{formatMoney(totalCents)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
              <span>Delivery</span>
              <span>Included</span>
            </div>

            <form className="mt-4 space-y-3" onSubmit={(e) => e.preventDefault()}>
              <Field
                label="Customer name"
                value={form.customerName}
                onChange={(v) => updateField("customerName", v)}
                autoComplete="name"
              />
              <Field
                label="Phone (OTP)"
                value={form.customerPhone}
                onChange={(v) => updateField("customerPhone", v)}
                autoComplete="tel"
                inputMode="tel"
              />
              <Field
                label="Delivery address"
                value={form.address}
                onChange={(v) => updateField("address", v)}
                autoComplete="street-address"
              />
              <Field
                label="Landmark (optional)"
                value={form.landmark}
                onChange={(v) => updateField("landmark", v)}
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">City</span>
                  <select
                    value={form.cityId}
                    onChange={(e) => updateField("cityId", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  >
                    {cities.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Field
                  label="PIN code"
                  value={form.pincode}
                  onChange={(v) => updateField("pincode", v.replace(/[^\d]/g, "").slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="postal-code"
                />
              </div>
            </form>

            {error && (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </p>
            )}
            {notice && (
              <p className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-800">
                {notice}
              </p>
            )}

            <button
              type="button"
              onClick={() => runPreview()}
              disabled={previewBusy || lines.length === 0}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-800 transition hover:bg-brand-100 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {previewBusy ? "Checking…" : preview ? "Re-run pre-flight check" : "Run pre-flight check"}
            </button>

            {risk && (
              <RiskPanel
                risk={risk}
                totalCents={preview.totalCents}
                city={preview.city}
                onPlace={placeOrder}
                placing={placing}
              />
            )}

            {!risk && (
              <button
                type="button"
                onClick={placeOrder}
                disabled={placing || lines.length === 0}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800 disabled:opacity-50"
              >
                Place order
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-400">
              Orders are risk-checked before dispatch. A one-time code is sent to
              the customer&apos;s phone for the doorstep handover.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  inputMode,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputMode?: "text" | "tel" | "numeric";
  autoComplete?: string;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={inputMode}
        autoComplete={autoComplete}
        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
      />
    </label>
  );
}

function RiskPanel({
  risk,
  totalCents,
  city,
  onPlace,
  placing,
}: {
  risk: RiskAssessment;
  totalCents: number;
  city: string;
  onPlace: () => void;
  placing: boolean;
}) {
  const meta = RISK_META[risk.level] ?? RISK_META.LOW!;
  return (
    <div className={`mt-3 rounded-xl border bg-white p-4 ring-1 ring-inset ${meta.ring}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <ShieldCheck className="h-4 w-4 text-slate-500" />
          Pre-flight result
        </span>
        <span
          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset ${meta.badge}`}
        >
          {meta.label} · {risk.score}/100
        </span>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${meta.bar}`}
          style={{ width: `${Math.max(risk.score, 3)}%` }}
        />
      </div>

      <p className="mt-2 text-xs text-slate-500">
        {city} lane · {risk.distanceKm} km from the hub · {formatMoney(totalCents)}
      </p>

      {risk.flags.length === 0 ? (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          No blocking findings. The order can move straight to supplier dispatch.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {risk.flags.map((flag) => (
            <li key={flag.code} className="rounded-lg bg-slate-50 p-2.5">
              <p className="flex items-start gap-1.5 text-xs font-semibold text-slate-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                {flag.label}
              </p>
              <p className="mt-1 pl-5 text-[11px] leading-relaxed text-slate-500">
                {flag.action}
              </p>
            </li>
          ))}
        </ul>
      )}

      {risk.level === "HIGH" && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[11px] leading-relaxed text-red-700">
          High risk orders are held for operations review. The supplier cannot
          dispatch until a supervisor releases the hold.
        </p>
      )}

      <button
        type="button"
        onClick={onPlace}
        disabled={placing}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800 disabled:opacity-60"
      >
        {placing
          ? "Placing order…"
          : risk.level === "HIGH"
            ? "Place order with review hold"
            : "Place order"}
        <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  );
}

function OrderSuccess({
  order,
  onReset,
}: {
  order: PlaceResult;
  onReset: () => void;
}) {
  const status = ORDER_STATUS_META[order.status];
  const highRisk = order.status === "PREFLIGHT_HOLD";

  return (
    <div className="mx-auto max-w-2xl">
      <div className="card p-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50">
          <CheckCircle className="h-7 w-7 text-emerald-600" />
        </span>
        <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          Order placed
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          The chain has started. Keep this number to follow every handover.
        </p>

        <div className="mx-auto mt-6 max-w-sm rounded-xl border border-slate-200 bg-slate-50 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Order number
          </p>
          <p className="mt-1 font-mono text-xl font-bold tracking-tight text-slate-900">
            {order.orderNumber}
          </p>
          <div className="mt-3 flex items-center justify-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${
                status?.badge ?? "bg-slate-50 text-slate-600 ring-slate-200"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${status?.dot ?? "bg-slate-400"}`} />
              {status?.label ?? order.status}
            </span>
            <span className="text-xs text-slate-500">{formatMoney(order.totalCents)}</span>
          </div>
        </div>

        {highRisk && (
          <p className="mx-auto mt-5 max-w-md rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Operations has been asked to review the pre-flight findings. The
            supplier is blocked from dispatching until that review clears.
          </p>
        )}

        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Link
            href={`/track/${order.orderNumber}`}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-800"
          >
            Track this order
            <ArrowRight className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={onReset}
            className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Place another order
          </button>
        </div>

        <p className="mt-5 text-xs text-slate-400">
          Assigned last-mile associate: {order.rider.name} ({order.rider.employeeId})
        </p>
      </div>
    </div>
  );
}
