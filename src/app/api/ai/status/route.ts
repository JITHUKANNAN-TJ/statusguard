import { getAdminSession } from "@/lib/auth";
import { getOllamaStatus } from "@/lib/ai";

/** Whether the local model is reachable and the configured model is pulled. */
export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const status = await getOllamaStatus();
  return Response.json({ ok: true, ...status });
}
