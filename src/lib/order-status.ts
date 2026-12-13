/** Client-safe labels and tones for the marketplace order chain. */

export interface StatusMeta {
  label: string;
  badge: string;
  dot: string;
}

export const ORDER_STATUS_META: Record<string, StatusMeta> = {
  PLACED: {
    label: "Order placed",
    badge: "bg-brand-50 text-brand-700 ring-brand-200",
    dot: "bg-brand-500",
  },
  PREFLIGHT_HOLD: {
    label: "Pre-flight hold",
    badge: "bg-amber-50 text-amber-700 ring-amber-200",
    dot: "bg-amber-500",
  },
  DISPATCHED: {
    label: "Supplier dispatched",
    badge: "bg-brand-50 text-brand-700 ring-brand-200",
    dot: "bg-brand-500",
  },
  AT_INTERMEDIARY: {
    label: "At intermediate hub",
    badge: "bg-brand-50 text-brand-700 ring-brand-200",
    dot: "bg-brand-500",
  },
  OUT_FOR_DELIVERY: {
    label: "Out for delivery",
    badge: "bg-amber-50 text-amber-700 ring-amber-200",
    dot: "bg-amber-500",
  },
  DELIVERED: {
    label: "Delivered",
    badge: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
  },
  CANCELLED: {
    label: "Cancelled",
    badge: "bg-slate-100 text-slate-600 ring-slate-200",
    dot: "bg-slate-400",
  },
};

export const LEG_STATUS_META: Record<string, StatusMeta> = {
  PENDING: {
    label: "Pending",
    badge: "bg-slate-100 text-slate-600 ring-slate-200",
    dot: "bg-slate-300",
  },
  IN_TRANSIT: {
    label: "In transit",
    badge: "bg-brand-50 text-brand-700 ring-brand-200",
    dot: "bg-brand-500",
  },
  ARRIVED: {
    label: "Arrived",
    badge: "bg-brand-50 text-brand-700 ring-brand-200",
    dot: "bg-brand-500",
  },
  HANDED_OVER: {
    label: "Handed over",
    badge: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
  },
  DELIVERED: {
    label: "Delivered",
    badge: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
  },
  EXCEPTION: {
    label: "Exception",
    badge: "bg-red-50 text-red-700 ring-red-200",
    dot: "bg-red-500",
  },
};

export const RISK_META: Record<
  string,
  { label: string; badge: string; dot: string; bar: string; ring: string }
> = {
  LOW: {
    label: "Low risk",
    badge: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
    bar: "bg-emerald-500",
    ring: "ring-emerald-200",
  },
  MEDIUM: {
    label: "Watch",
    badge: "bg-amber-50 text-amber-700 ring-amber-200",
    dot: "bg-amber-500",
    bar: "bg-amber-500",
    ring: "ring-amber-200",
  },
  HIGH: {
    label: "Pre-flight hold",
    badge: "bg-red-50 text-red-700 ring-red-200",
    dot: "bg-red-500",
    bar: "bg-red-500",
    ring: "ring-red-200",
  },
};

export const ORDER_STEPS = [
  { status: "PLACED", label: "Order placed", detail: "Pre-flight risk scan" },
  { status: "DISPATCHED", label: "Supplier dispatch", detail: "Main provider" },
  {
    status: "AT_INTERMEDIARY",
    label: "Hub intake",
    detail: "Intermediate provider",
  },
  {
    status: "OUT_FOR_DELIVERY",
    label: "Out for delivery",
    detail: "Last-mile associate",
  },
  { status: "DELIVERED", label: "Delivered", detail: "Verified at doorstep" },
] as const;

/** How far through ORDER_STEPS a status is (0–4). */
export function orderStepIndex(status: string): number {
  switch (status) {
    case "PREFLIGHT_HOLD":
    case "PLACED":
      return 0;
    case "DISPATCHED":
      return 1;
    case "AT_INTERMEDIARY":
      return 2;
    case "OUT_FOR_DELIVERY":
      return 3;
    case "DELIVERED":
      return 4;
    default:
      return 0;
  }
}
