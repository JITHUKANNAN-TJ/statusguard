import { prisma } from "@/lib/prisma";
import { getRiderSession } from "@/lib/auth";

/** The authenticated rider's own scan history (most recent first). */
export async function GET() {
  const rider = await getRiderSession();
  if (!rider) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const events = await prisma.statusEvent.findMany({
    where: { riderId: rider.id },
    orderBy: { timestamp: "desc" },
    take: 50,
    select: {
      id: true,
      type: true,
      verdict: true,
      anomalyScore: true,
      distanceMeters: true,
      timestamp: true,
      reason: true,
      notes: true,
      photoUrl: true,
      shipment: { select: { trackingId: true, consigneeName: true } },
    },
  });

  return Response.json({ events });
}
