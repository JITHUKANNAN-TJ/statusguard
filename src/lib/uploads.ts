import "server-only";

import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Proof-of-delivery photo storage.
 *
 * Photos live next to the SQLite database (or in `UPLOAD_DIR`), so they are
 * covered by the same persistent volume as the data in Docker. Only image
 * bytes are accepted and files are served back through `/api/uploads/[name]`
 * with a strict, generated filename — never from a user-supplied path.
 */

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

/** Generated names only: 32 hex chars + a known image extension. */
export const PHOTO_NAME_RE = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

/** Values accepted for `StatusEvent.photoUrl`. */
export const PHOTO_URL_RE = /^\/api\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/;

const MIME_BY_EXT = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
} as const;

type ImageKind = { ext: keyof typeof MIME_BY_EXT; mime: string };

export class UploadError extends Error {}

export interface SavedPhoto {
  url: string;
  name: string;
  bytes: number;
  mime: string;
}

/** Resolve the upload directory: `UPLOAD_DIR`, else beside the SQLite file. */
function resolveUploadDir(): string {
  if (process.env.UPLOAD_DIR) {
    return path.resolve(process.env.UPLOAD_DIR);
  }
  const raw = process.env.DATABASE_URL ?? "file:./prisma/dev.db";
  const dbFile = raw.startsWith("file:") ? raw.slice("file:".length) : raw;
  const dbPath = path.isAbsolute(dbFile)
    ? dbFile
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), dbFile);
  return path.join(path.dirname(dbPath), "uploads");
}

// Resolved once so route bundling treats the path as static.
const uploadDir = resolveUploadDir();

/** Persist an uploaded image and return the URL to store on the status event. */
export async function savePhoto(file: File): Promise<SavedPhoto> {
  if (file.size === 0) {
    throw new UploadError("That file is empty.");
  }
  if (file.size > MAX_PHOTO_BYTES) {
    throw new UploadError("Photos must be 8 MB or smaller.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const kind = sniffImage(buffer);
  if (!kind) {
    throw new UploadError("Only JPG, PNG or WebP images are supported.");
  }

  const name = `${randomUUID().replace(/-/g, "")}.${kind.ext}`;
  await mkdir(uploadDir, { recursive: true });
  await writeFile(
    path.join(/*turbopackIgnore: true*/ uploadDir, name),
    buffer,
    { flag: "wx" }
  );

  return {
    url: `/api/uploads/${name}`,
    name,
    bytes: buffer.byteLength,
    mime: kind.mime,
  };
}

/** Read a stored photo, or `null` when the name is invalid / unknown. */
export async function readPhoto(
  name: string
): Promise<{ data: Buffer; mime: string } | null> {
  if (!PHOTO_NAME_RE.test(name)) return null;
  const ext = name.slice(name.lastIndexOf(".") + 1) as keyof typeof MIME_BY_EXT;
  try {
    const data = await readFile(
      path.join(/*turbopackIgnore: true*/ uploadDir, name)
    );
    return { data, mime: MIME_BY_EXT[ext] };
  } catch {
    return null;
  }
}

/** Identify the image from its magic bytes instead of trusting the client. */
function sniffImage(buffer: Buffer): ImageKind | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { ext: "jpg", mime: MIME_BY_EXT.jpg };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: "png", mime: MIME_BY_EXT.png };
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { ext: "webp", mime: MIME_BY_EXT.webp };
  }
  return null;
}
