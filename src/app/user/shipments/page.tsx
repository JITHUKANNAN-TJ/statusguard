import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { StatusBadge } from "@/components/badges";

export const metadata = { title: "Shipments" };

export default function ShipmentsPage(props: PageProps<"/user/shipments">) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Shipments
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Search by tracking ID or consignee, and inspect each status timeline.
        </p>
      </div>

      <Suspense
        fallback={<div className="card h-96 animate-pulse bg-slate-100/70" />}
      >
        <ShipmentExplorer searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function ShipmentExplorer({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const q = params.q?.trim();
  const status = params.status;

  const shipments = await prisma.shipment.findMany({
    where: {
      AND: [
        q
          ? {
              OR: [
                { trackingId: { contains: q } },
                { consigneeName: { contains: q } },
              ],
            }
          : {},
        status ? { status: status as never } : {},
      ],
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: {
      assignedRider: { select: { name: true, employeeId: true } },
      _count: {
        select: {
          statusEvents: true,
          exceptions: { where: { status: { in: ["OPEN", "ESCALATED"] } } },
        },
      },
    },
  });

  return (
    <div className="space-y-4">
      <form method="GET" className="flex flex-wrap gap-2">
        <input
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="Search tracking ID or name…"
          className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:w-72"
        />
        <select
          name="status"
          defaultValue={params.status ?? ""}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All statuses</option>
          <option value="IN_TRANSIT">In transit</option>
          <option value="OUT_FOR_DELIVERY">Out for delivery</option>
          <option value="DELIVERED">Delivered</option>
          <option value="UNDELIVERED">Undelivered</option>
          <option value="RETURNED">Returned</option>
        </select>
        <button
          type="submit"
          className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Search
        </button>
      </form>

      {shipments.length === 0 ? (
        <div className="card p-10 text-center">
          <p className="font-medium text-slate-700">No shipments found</p>
          <p className="mt-1 text-sm text-slate-500">
            Try a different search term or filter.
          </p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3">Tracking</th>
                  <th className="px-5 py-3">Consignee</th>
                  <th className="px-5 py-3">Rider</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Events</th>
                  <th className="px-5 py-3">Open alerts</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shipments.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs font-medium text-slate-700">
                      {s.trackingId}
                    </td>
                    <td className="px-5 py-3 text-slate-700">
                      {s.consigneeName}
                    </td>
                    <td className="px-5 py-3 text-slate-600">
                      {s.assignedRider ? (
                        <>
                          {s.assignedRider.name}{" "}
                          <span className="text-xs text-slate-400">
                            {s.assignedRider.employeeId}
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-400">Unassigned</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500">
                      {s._count.statusEvents}
                    </td>
                    <td className="px-5 py-3">
                      {s._count.exceptions > 0 ? (
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-100 px-1.5 text-xs font-bold text-rose-700">
                          {s._count.exceptions}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link
                        href={`/user/shipments/${s.id}`}
                        className="text-sm font-medium text-indigo-600 hover:text-indigo-500"
                      >
                        Timeline →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
