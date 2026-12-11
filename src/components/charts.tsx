"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface TrendPoint {
  day: string;
  ACCEPTED: number;
  REVIEW: number;
  BLOCKED: number;
}

export interface RiderPoint {
  name: string;
  employeeId: string;
  accepted: number;
  review: number;
  blocked: number;
  reliability: number;
}

export interface NamedValue {
  name: string;
  value: number;
  color?: string;
}

const VERDICT_COLORS = {
  ACCEPTED: "#10b981",
  REVIEW: "#f59e0b",
  BLOCKED: "#e11d48",
};

const AXIS_TICK = { fontSize: 11, fill: "#64748b" as const };

const TOOLTIP_STYLE = {
  borderRadius: 12,
  border: "1px solid #e2e8f0",
  fontSize: 12,
  boxShadow: "0 8px 24px -12px rgba(15, 23, 42, 0.25)",
};

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card p-5">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      <p className="text-xs text-slate-500">{subtitle}</p>
      <div className="mt-4">{children}</div>
    </div>
  );
}

export default function ChartsPanel({
  trend,
  riders,
  statuses,
  exceptions,
}: {
  trend: TrendPoint[];
  riders: RiderPoint[];
  statuses: NamedValue[];
  exceptions: NamedValue[];
}) {
  return (
    <>
      <ChartCard
        title="Validation verdicts · last 7 days"
        subtitle="Every scan that entered the pipeline, bucketed by day"
      >
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey="day" tick={AXIS_TICK} axisLine={false} tickLine={false} />
            <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip cursor={{ fill: "#f1f5f9" }} contentStyle={TOOLTIP_STYLE} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="ACCEPTED" stackId="v" fill={VERDICT_COLORS.ACCEPTED} />
            <Bar dataKey="REVIEW" stackId="v" fill={VERDICT_COLORS.REVIEW} />
            <Bar dataKey="BLOCKED" stackId="v" fill={VERDICT_COLORS.BLOCKED} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ChartCard
            title="Associate performance"
            subtitle="Accepted vs held vs blocked scans · all time"
          >
            <ResponsiveContainer width="100%" height={280}>
              <BarChart
                data={riders}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={120}
                  tick={{ fontSize: 11, fill: "#334155" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip cursor={{ fill: "#f1f5f9" }} contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="accepted" stackId="p" name="Accepted" fill={VERDICT_COLORS.ACCEPTED} />
                <Bar dataKey="review" stackId="p" name="Review" fill={VERDICT_COLORS.REVIEW} />
                <Bar dataKey="blocked" stackId="p" name="Blocked" fill={VERDICT_COLORS.BLOCKED} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>

        <ChartCard title="Shipment status mix" subtitle="Current portfolio">
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie
                data={statuses}
                dataKey="value"
                nameKey="name"
                innerRadius={52}
                outerRadius={88}
                paddingAngle={3}
              >
                {statuses.map((entry) => (
                  <Cell key={entry.name} fill={entry.color ?? "#6366f1"} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <ChartCard
        title="Exceptions by category"
        subtitle="Why updates are being held or blocked"
      >
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={exceptions} margin={{ top: 8, right: 8, left: -18, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
              interval={0}
              angle={-18}
              textAnchor="end"
              height={56}
            />
            <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip cursor={{ fill: "#f1f5f9" }} contentStyle={TOOLTIP_STYLE} />
            <Bar dataKey="value" fill="#6366f1" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </>
  );
}
