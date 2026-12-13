import { destroyPartnerSession } from "@/lib/auth";

export async function POST() {
  await destroyPartnerSession();
  return Response.json({ ok: true });
}
