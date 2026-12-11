import { prisma } from "@/lib/prisma";
import { getRiderSession } from "@/lib/auth";

/** Shipments assigned to the authenticated rider (for the rider console). */
export async function GET() {
  const rider = await getRiderSession();
  if (!rider) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const shipments = await prisma.shipment.findMany({
    where: { assignedRiderId: rider.id },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: {
      id: true,
      trackingId: true,
      consigneeName: true,
      address: true,
      latitude: true,
      longitude: true,
      status: true,
      otp: true,
      otpVerified: true,
      updatedAt: true,
    },
  });

  return Response.json({
    rider: {
      id: rider.id,
      employeeId: rider.employeeId,
      name: rider.name,
      phone: rider.phone,
      reliabilityScore: rider.reliabilityScore,
      deviceFingerprint: rider.deviceFingerprint,
    },
    shipments,
  });
}
