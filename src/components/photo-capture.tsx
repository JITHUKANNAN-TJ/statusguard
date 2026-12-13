/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, UploadIcon } from "@/components/icons";

const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const MAX_EDGE = 1600;
const PASS_THROUGH = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * Downscale large camera photos before upload. Keeps doorstep uploads quick on
 * mobile data and stays comfortably below the server limit. Falls back to the
 * original file whenever the browser cannot decode it.
 */
async function compress(file: File): Promise<Blob> {
  if (PASS_THROUGH.has(file.type) && file.size <= 500 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close?.();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85)
    );
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

export default function PhotoCapture({
  value,
  onChange,
  onBusyChange,
  disabled = false,
}: {
  /** Uploaded photo URL (or `null` when no proof is attached). */
  value: string | null;
  onChange: (url: string | null) => void;
  /** Lets the parent disable submit buttons while the photo uploads. */
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewRef = useRef<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onBusyChange?.(uploading);
  }, [uploading, onBusyChange]);

  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    []
  );

  function clearPreview() {
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    }
    setPreview(null);
  }

  async function handleFile(file: File | undefined) {
    // Allow picking the same file again after a removal.
    if (cameraInput.current) cameraInput.current.value = "";
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;

    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file (JPG, PNG or WebP).");
      return;
    }
    if (file.size > MAX_INPUT_BYTES) {
      setError("That image is larger than 8 MB. Try a smaller photo.");
      return;
    }

    clearPreview();
    const localUrl = URL.createObjectURL(file);
    previewRef.current = localUrl;
    setPreview(localUrl);
    setUploading(true);
    try {
      const blob = await compress(file);
      const ext =
        blob.type === "image/png"
          ? "png"
          : blob.type === "image/webp"
            ? "webp"
            : "jpg";
      const body = new FormData();
      body.append("file", blob, `delivery-proof.${ext}`);

      const res = await fetch("/api/uploads", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Upload failed. Please try again.");
        clearPreview();
        return;
      }
      onChange(data.url as string);
      clearPreview();
    } catch {
      setError("Upload failed — check your connection and try again.");
      clearPreview();
    } finally {
      setUploading(false);
    }
  }

  function remove() {
    clearPreview();
    setError(null);
    onChange(null);
  }

  const shown = preview ?? value;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-slate-700">Delivery photo</p>
        <span className="text-[11px] text-slate-400">
          JPG, PNG or WebP · up to 8 MB
        </span>
      </div>

      {shown ? (
        <div className="mt-1.5 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <img
            src={shown}
            alt="Proof-of-delivery preview"
            className="h-20 w-20 rounded-lg object-cover ring-1 ring-slate-200"
          />
          <div className="min-w-0 flex-1">
            <p
              className="text-xs font-semibold text-emerald-700"
              aria-live="polite"
            >
              {uploading ? "Uploading photo…" : "Photo attached ✓"}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => cameraInput.current?.click()}
                disabled={disabled || uploading}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
              >
                Retake
              </button>
              <button
                type="button"
                onClick={remove}
                disabled={disabled || uploading}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => cameraInput.current?.click()}
            disabled={disabled || uploading}
            className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
          >
            <Camera className="h-4.5 w-4.5 text-slate-400" />
            {uploading ? "Uploading…" : "Take photo"}
          </button>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={disabled || uploading}
            className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-600 shadow-sm hover:bg-slate-50 disabled:opacity-60"
          >
            <UploadIcon className="h-4.5 w-4.5 text-slate-400" />
            Upload picture
          </button>
        </div>
      )}

      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
