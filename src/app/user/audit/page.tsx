import { Suspense } from "react";
import { requireAdmin } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Audit trail" };

export default function AuditPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Audit trail
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Immutable record of logins, status verdicts and exception decisions.
        </p>
      </div>

      <Suspense
        fallback={<div className="card h-96 animate-pulse bg-slate-100/70" />}
      >
        <AuditList />
      </Suspense>
    </div>
  );
}

async function AuditList() {
  await requireAdmin();

  const logs = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { actor: { select: { displayName: true } } },
  });

  if (logs.length === 0) {
    return (
      <div className="card p-10 text-center">
        <p className="font-medium text-slate-700">No audit entries yet</p>
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="px-5 py-3">When</th>
              <th className="px-5 py-3">Actor</th>
              <th className="px-5 py-3">Action</th>
              <th className="px-5 py-3">Entity</th>
              <th className="px-5 py-3">Detail</th>
              <th className="px-5 py-3">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-slate-50/70">
                <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">
                  {formatDateTime(log.createdAt)}
                </td>
                <td className="px-5 py-3 text-slate-700">
                  {log.actor?.displayName ?? (
                    <span className="text-slate-400">system</span>
                  )}
                </td>
                <td className="px-5 py-3">
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold ${
                      log.action.includes("BLOCKED")
                        ? "bg-rose-50 text-rose-700"
                        : log.action.includes("FAILED")
                          ? "bg-amber-50 text-amber-700"
                          : log.action.includes("ACCEPTED")
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {log.action}
                  </span>
                </td>
                <td className="px-5 py-3 text-slate-600">{log.entity}</td>
                <td className="max-w-md truncate px-5 py-3 font-mono text-xs text-slate-500">
                  {log.after ?? log.before ?? "—"}
                </td>
                <td className="px-5 py-3 font-mono text-xs text-slate-400">
                  {log.ipAddress ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
