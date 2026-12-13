import type { ReactNode } from "react";
import { ORDER_STATUS_META, RISK_META } from "@/lib/order-status";

export function VerdictBadge({ verdict }: { verdict: string }) {
  const styles: Record<string, string> = {
    ACCEPTED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    REVIEW: "bg-amber-50 text-amber-700 ring-amber-200",
    BLOCKED: "bg-red-50 text-red-700 ring-red-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${styles[verdict] ?? "bg-slate-50 text-slate-600 ring-slate-200"}`}
    >
      {verdict}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    DELIVERED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    OUT_FOR_DELIVERY: "bg-amber-50 text-amber-700 ring-amber-200",
    IN_TRANSIT: "bg-brand-50 text-brand-700 ring-brand-200",
    UNDELIVERED: "bg-red-50 text-red-700 ring-red-200",
    RETURNED: "bg-slate-100 text-slate-600 ring-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${styles[status] ?? "bg-slate-50 text-slate-600 ring-slate-200"}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function ExceptionStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    OPEN: "bg-red-50 text-red-700 ring-red-200",
    IN_REVIEW: "bg-amber-50 text-amber-700 ring-amber-200",
    ESCALATED: "bg-slate-900 text-white ring-slate-900",
    RESOLVED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${styles[status] ?? "bg-slate-50 text-slate-600 ring-slate-200"}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function SeverityMeter({ value }: { value: number }) {
  const color =
    value >= 70 ? "bg-red-500" : value >= 40 ? "bg-amber-500" : "bg-slate-400";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
      </div>
      <span className="font-mono text-xs text-slate-500">{value}</span>
    </div>
  );
}

export function OrderStatusBadge({ status }: { status: string }) {
  const meta = ORDER_STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${
        meta?.badge ?? "bg-slate-50 text-slate-600 ring-slate-200"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta?.dot ?? "bg-slate-400"}`} />
      {meta?.label ?? status.replace(/_/g, " ")}
    </span>
  );
}

export function RiskBadge({
  level,
  score,
}: {
  level: string;
  score?: number;
}) {
  const meta = RISK_META[level] ?? RISK_META.LOW!;
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${meta.badge}`}
    >
      {meta.label}
      {score !== undefined && (
        <span className="ml-1 font-mono font-normal opacity-75">{score}</span>
      )}
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  accent = "text-slate-900",
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  accent?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        {icon}
      </div>
      <p className={`mt-2 text-3xl font-bold tracking-tight ${accent}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}
