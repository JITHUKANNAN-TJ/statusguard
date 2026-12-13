import type { NextRequest } from "next/server";
import { getRiderSession } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { UploadError, savePhoto } from "@/lib/uploads";

/**
 * Upload a proof-of-delivery photo (camera capture or gallery pick) from the
 * rider portal. Returns the URL to attach to a status update.
 */
export async function POST(request: NextRequest) {
  const rider = await getRiderSession();
  if (!rider) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const limit = rateLimit(`upload:${rider.id}`, 20, 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json(
      { error: "Send the photo as multipart form data." },
      { status: 400 }
    );
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "Attach an image file." }, { status: 400 });
  }

  try {
    const photo = await savePhoto(file);
    return Response.json({ ok: true, ...photo }, { status: 201 });
  } catch (error) {
    if (error instanceof UploadError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[uploads] failed to store photo", error);
    return Response.json(
      { error: "Could not store the photo. Please try again." },
      { status: 500 }
    );
  }
}
