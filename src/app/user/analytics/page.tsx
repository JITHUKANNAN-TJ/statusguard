import { Suspense } from "react";
import { requireAdmin } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import ChartsView from "@/components/charts-view";
import { StatCard } from "@/components/badges";
import {
  AlertTriangle,
  CheckCircle,
  ShieldCheck,
  XCircle,
} from "@/components/icons";
import type { NamedValue, RiderPoint, TrendPoint } from "@/components/charts";

export const metadata = { title: "Analytics" };

const DAYS = 7;
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const STATUS_COLORS: Record<string, string> = {
  DELIVERED: "#10b981",
  OUT_FOR_DELIVERY: "#f59e0b",
  IN_TRANSIT: "#6366f1",
  UNDELIVERED: "#f43f5e",
  RETURNED: "#64748b",
};

const EXCEPTION_LABELS: Record<string, string> = {
  OUT_OF_GEOFENCE: "Geofence",
  TIMESTAMP_ANOMALY: "Timestamp",
  IMPOSSIBLE_VELOCITY: "Velocity",
  CUSTOMER_MISMATCH: "Mismatch",
  MISSING_POD: "No POD",
  SUSPICIOUS_PATTERN: "Pattern",
  MANUAL_FLAG: "Manual",
};

function dayKey(date: Date): string {
  return `${String(date.getDate()).padStart(2, "0")} ${MONTHS[date.getMonth()]}`;
}

export default function AnalyticsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Analytics
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Validation trends, associate performance and exception breakdowns —
          computed live from the pipeline&apos;s own audit data.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="card h-28 animate-pulse bg-slate-100/70" />
            ))}
          </div>
        }
      >
        <AnalyticsContent />
      </Suspense>
    </div>
  );
}

async function AnalyticsContent() {
  await requireAdmin();

  const since = new Date(
    new Date().getTime() - DAYS * 24 * 60 * 60 * 1000
  );

  const [
    recentEvents,
    allTimeEvents,
    riderGroups,
    statusGroups,
    exceptionGroups,
    anomalyAvg,
    openExceptions,
    riders,
  ] = await Promise.all([
    prisma.statusEvent.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true, verdict: true },
    }),
    prisma.statusEvent.findMany({
      select: { verdict: true, anomalyScore: true },
    }),
    prisma.statusEvent.groupBy({
      by: ["riderId", "verdict"],
      _count: { _all: true },
    }),
    prisma.shipment.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.exception.groupBy({
      by: ["type"],
      _count: { _all: true },
    }),
    prisma.statusEvent.aggregate({ _avg: { anomalyScore: true } }),
    prisma.exception.count({
      where: { status: { in: ["OPEN", "IN_REVIEW", "ESCALATED"] } },
    }),
    prisma.rider.findMany({
      select: {
        id: true,
        name: true,
        employeeId: true,
        reliabilityScore: true,
      },
      orderBy: { name: "asc" },
    }),
  ]);

  /* ------------------------------ KPIs ---------------------------------- */
  const blocked7 = recentEvents.filter((e) => e.verdict === "BLOCKED").length;
  const blockedAll = allTimeEvents.filter((e) => e.verdict === "BLOCKED").length;
  const blockRate =
    allTimeEvents.length > 0
      ? Math.round((blockedAll / allTimeEvents.length) * 100)
      : 0;
  const avgAnomaly = Math.round(anomalyAvg._avg.anomalyScore ?? 0);

  /* --------------------------- 7-day trend ------------------------------ */
  const buckets = new Map<string, TrendPoint>();
  for (let i = DAYS - 1; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    buckets.set(dayKey(d), { day: dayKey(d), ACCEPTED: 0, REVIEW: 0, BLOCKED: 0 });
  }
  for (const event of recentEvents) {
    const bucket = buckets.get(dayKey(event.createdAt));
    if (bucket) bucket[event.verdict] += 1;
  }
  const trend: TrendPoint[] = [...buckets.values()];

  /* ------------------------ Rider performance --------------------------- */
  const riderStats = new Map<string, RiderPoint>(
    riders.map((r) => [
      r.id,
      {
        name: r.name,
        employeeId: r.employeeId,
        accepted: 0,
        review: 0,
        blocked: 0,
        reliability: r.reliabilityScore,
      },
    ])
  );
  for (const group of riderGroups) {
    const stat = riderStats.get(group.riderId);
    if (!stat) continue;
    if (group.verdict === "ACCEPTED") stat.accepted += group._count._all;
    else if (group.verdict === "REVIEW") stat.review += group._count._all;
    else stat.blocked += group._count._all;
  }
  const riderPoints: RiderPoint[] = [...riderStats.values()].sort(
    (a, b) => b.accepted + b.blocked - (a.accepted + a.blocked)
  );

  /* --------------------------- Mix + causes ----------------------------- */
  const statuses: NamedValue[] = statusGroups
    .map((g) => ({
      name: g.status.replace(/_/g, " "),
      value: g._count._all,
      color: STATUS_COLORS[g.status] ?? "#6366f1",
    }))
    .sort((a, b) => b.value - a.value);

  const exceptions: NamedValue[] = exceptionGroups
    .map((g) => ({
      name: EXCEPTION_LABELS[g.type] ?? g.type,
      value: g._count._all,
    }))
    .sort((a, b) => b.value - a.value);

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={`Scans · ${DAYS} days`}
          value={recentEvents.length}
          hint={`${blocked7} blocked in the window`}
          accent="text-indigo-600"
          icon={<CheckCircle className="h-5 w-5 text-indigo-500" />}
        />
        <StatCard
          label="Block rate"
          value={`${blockRate}%`}
          hint="All-time share of rejected scans"
          accent="text-rose-600"
          icon={<XCircle className="h-5 w-5 text-rose-500" />}
        />
        <StatCard
          label="Avg anomaly score"
          value={avgAnomaly}
          hint="0 = clean · 100 = fully suspicious"
          accent="text-amber-600"
          icon={<AlertTriangle className="h-5 w-5 text-amber-500" />}
        />
        <StatCard
          label="Open exceptions"
          value={openExceptions}
          hint="Awaiting a supervisor decision"
          accent="text-emerald-600"
          icon={<ShieldCheck className="h-5 w-5 text-emerald-500" />}
        />
      </div>

      {/* Charts */}
      <ChartsView
        trend={trend}
        riders={riderPoints}
        statuses={statuses}
        exceptions={exceptions}
      />
    </div>
  );
}
