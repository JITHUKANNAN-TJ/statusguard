import type { NextRequest } from "next/server";
import { getAdminSession, getClientIp } from "@/lib/auth";
import { orderReleaseSchema } from "@/lib/schemas";
import { releasePreflight, OrderError } from "@/lib/orders";

/** Operations release of a HIGH-risk pre-flight hold. */
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const { id } = await ctx.params;
  const body = await request.json().catch(() => null);
  const parsed = orderReleaseSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const note = parsed.data.note?.trim() || "Reviewed and released by operations.";
  if (note.length < 8) {
    return Response.json(
      { error: "Add a short note explaining how the risk was resolved." },
      { status: 400 }
    );
  }

  try {
    await releasePreflight(
      id,
      session.user.id,
      note,
      getClientIp(request)
    );
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof OrderError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("[orders] release failed", error);
    return Response.json(
      { error: "Could not release the order." },
      { status: 500 }
    );
  }
}
