import { Suspense } from "react";
import { requireAdmin } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import ExceptionCard from "@/components/exception-card";
import type { ExceptionDto } from "@/components/exception-card";

export const metadata = { title: "Exceptions" };

export default function ExceptionsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Exception queue
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Status updates that failed validation, ranked by severity. Review,
          resolve or escalate — every action is audited.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="grid gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="card h-44 animate-pulse bg-slate-100/70" />
            ))}
          </div>
        }
      >
        <ExceptionList />
      </Suspense>
    </div>
  );
}

async function ExceptionList() {
  await requireAdmin();

  const exceptions = await prisma.exception.findMany({
    orderBy: [{ status: "asc" }, { severity: "desc" }, { createdAt: "desc" }],
    include: {
      shipment: { select: { trackingId: true, consigneeName: true } },
      statusEvent: { select: { verdict: true, distanceMeters: true, photoUrl: true } },
    },
  });

  const dtos: ExceptionDto[] = exceptions.map((ex) => ({
    id: ex.id,
    type: ex.type,
    status: ex.status,
    severity: ex.severity,
    detail: ex.detail,
    createdAt: ex.createdAt.toISOString(),
    shipmentId: ex.shipmentId,
    trackingId: ex.shipment.trackingId,
    consigneeName: ex.shipment.consigneeName,
    resolution: ex.resolution,
    eventVerdict: ex.statusEvent?.verdict ?? null,
    eventDistance: ex.statusEvent?.distanceMeters ?? null,
    eventPhotoUrl: ex.statusEvent?.photoUrl ?? null,
  }));

  if (dtos.length === 0) {
    return (
      <div className="card p-10 text-center">
        <p className="font-medium text-slate-700">No exceptions raised</p>
        <p className="mt-1 text-sm text-slate-500">
          Every status update so far has passed validation.
        </p>
      </div>
    );
  }

  const open = dtos.filter((d) => d.status !== "RESOLVED");
  const resolved = dtos.filter((d) => d.status === "RESOLVED");

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">
          Needs attention ({open.length})
        </h2>
        <ul className="grid gap-4">
          {open.map((ex) => (
            <ExceptionCard key={ex.id} exception={ex} />
          ))}
        </ul>
      </section>

      {resolved.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">
            Resolved ({resolved.length})
          </h2>
          <ul className="grid gap-4">
            {resolved.map((ex) => (
              <ExceptionCard key={ex.id} exception={ex} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
