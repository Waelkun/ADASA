"use client";

/** compress an image file client-side: max 1024px, JPEG 0.7 (target < 150 KB) */
export async function compressImage(file: File, maxDim = 1024, quality = 0.7): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    ctx.drawImage(bitmap, 0, 0, w, h);
    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    // still large (>150k chars ≈ 110 KB) → lower quality to stay inside provider limits
    if (dataUrl.length > 150_000) dataUrl = canvas.toDataURL("image/jpeg", 0.55);
    return dataUrl;
  } finally {
    bitmap.close?.();
  }
}

/**
 * Product thumbnail: centre-cropped SQUARE (so it fills a circle cleanly),
 * 320px, JPEG 0.78 (~20-35 KB) — sharp on 3x screens at 56-64px.
 */
export async function makeThumbnail(src: string, size = 320, quality = 0.78): Promise<string | null> {
  try {
    const blob = await (await fetch(src)).blob();
    const bitmap = await createImageBitmap(blob);
    try {
      const side = Math.min(bitmap.width, bitmap.height);
      const sx = (bitmap.width - side) / 2;
      const sy = (bitmap.height - side) / 2;
      const out = Math.min(size, side);
      const canvas = document.createElement("canvas");
      canvas.width = out;
      canvas.height = out;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, out, out);
      return canvas.toDataURL("image/jpeg", quality);
    } finally {
      bitmap.close?.();
    }
  } catch {
    return null;
  }
}

const OK_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
const OK_EXT = /\.(jpe?g|png|webp|heic|heif)$/i;
export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif";

export function photoTypeOk(file: File): boolean {
  // some browsers report an empty type for HEIC — fall back to the extension
  return OK_TYPES.includes(file.type) || (!file.type && OK_EXT.test(file.name));
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
