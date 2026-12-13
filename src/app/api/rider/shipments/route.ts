import { prisma } from "@/lib/prisma";
import { getRiderSession } from "@/lib/auth";

/**
 * Shipments assigned to the authenticated rider (for the rider console).
 *
 * Order-linked shipments never expose the OTP in this payload: the customer
 * receives it directly and reads it out at the doorstep. Legacy demo shipments
 * keep the code so the original walkthrough still works.
 */
export async function GET() {
  const rider = await getRiderSession();
  if (!rider) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const rows = await prisma.shipment.findMany({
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
      order: { select: { orderNumber: true } },
    },
  });

  const shipments = rows.map(({ order, ...shipment }) => ({
    ...shipment,
    orderNumber: order?.orderNumber ?? null,
    otp: order ? "" : shipment.otp,
  }));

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
