import { destroyAdminSession, destroyRiderSession } from "@/lib/auth";

export async function POST() {
  await Promise.all([destroyAdminSession(), destroyRiderSession()]);
  return Response.json({ ok: true });
}
