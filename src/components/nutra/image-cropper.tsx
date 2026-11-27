"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Images, Minus, Plus, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const OUT = 360; // output thumbnail side (px)
const MAX_ZOOM = 4;

/**
 * Pick which part of a photo becomes the round product image.
 * Drag to move, pinch / wheel / slider to zoom. The image always covers
 * the circle (no empty edges). Output: square JPEG data URL.
 *
 * Rendered in place of the sheet content (inside the drawer focus trap);
 * `data-vaul-no-drag` stops the drawer treating the pan as swipe-to-close.
 */
export function ImageCropper({
  src,
  onDone,
  onCancel,
  onPickOther,
}: {
  src: string;
  onDone: (dataUrl: string) => void;
  onCancel: () => void;
  /** optional: "use another photo" button */
  onPickOther?: () => void;
}) {
  const { t } = useI18n();
  const boxRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [box, setBox] = useState(0);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  /** image point (0..1 of width/height) shown at the circle's centre */
  const [center, setCenter] = useState({ u: 0.5, v: 0.5 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; zoom: number } | null>(null);

  // measure the crop box (ResizeObserver fires once on observe)
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // load image size; a new photo starts centred at 1×
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setNat({ w: img.naturalWidth, h: img.naturalHeight });
      setZoom(1);
      setCenter({ u: 0.5, v: 0.5 });
    };
    img.src = src;
  }, [src]);

  const scaleFor = useCallback(
    (z: number) => (nat && box ? (box / Math.min(nat.w, nat.h)) * z : 1),
    [nat, box]
  );

  /** keep the circle fully covered: centre can't come closer than half a box to an edge */
  const clampUV = useCallback(
    (u: number, v: number, z: number) => {
      if (!nat || !box) return { u, v };
      const s = scaleFor(z);
      const hu = box / 2 / (nat.w * s);
      const hv = box / 2 / (nat.h * s);
      return { u: Math.min(1 - hu, Math.max(hu, u)), v: Math.min(1 - hv, Math.max(hv, v)) };
    },
    [nat, box, scaleFor]
  );

  /** zoom around the circle's centre (centre point stays, re-clamped) */
  const zoomTo = useCallback(
    (zNew: number) => {
      const z2 = Math.min(MAX_ZOOM, Math.max(1, zNew));
      setZoom(z2);
      setCenter((c) => clampUV(c.u, c.v, z2));
    },
    [clampUV]
  );

  /** move the photo by screen pixels */
  const panBy = useCallback(
    (dx: number, dy: number) => {
      if (!nat) return;
      const s = scaleFor(zoom);
      setCenter((c) => clampUV(c.u - dx / (nat.w * s), c.v - dy / (nat.h * s), zoom));
    },
    [nat, zoom, scaleFor, clampUV]
  );

  const onDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomTo(gesture.current.zoom * (d / gesture.current.dist));
      return;
    }
    panBy(e.clientX - prev.x, e.clientY - prev.y);
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
  };

  // wheel zoom (desktop) — non-passive so the page/sheet doesn't scroll
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomTo(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoom, zoomTo]);

  const nudge = panBy;

  // derived pixel position of the image's top-left inside the box
  const s = scaleFor(zoom);
  const cc = clampUV(center.u, center.v, zoom);
  const pos = nat ? { x: box / 2 - cc.u * nat.w * s, y: box / 2 - cc.v * nat.h * s } : { x: 0, y: 0 };

  const confirm = () => {
    const img = imgRef.current;
    if (!img || !nat || !box) return;
    const side = box / s;
    const sx = -pos.x / s;
    const sy = -pos.y / s;
    const out = Math.round(Math.min(OUT, side));
    const canvas = document.createElement("canvas");
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
    onDone(canvas.toDataURL("image/jpeg", 0.8));
  };

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={onCancel}
          aria-label={t("cancel")}
          className="size-11 grid place-items-center rounded-full hover:bg-secondary text-muted-foreground"
        >
          <X className="size-5" />
        </button>
        <h3 className="text-base font-bold">{t("crop_title")}</h3>
        <span className="size-11" aria-hidden />
      </div>

      <p className="text-xs text-muted-foreground text-center mb-3">{t("crop_hint")}</p>

      {/* crop box — physical coordinates, so force LTR */}
      <div
        ref={boxRef}
        dir="ltr"
        data-vaul-no-drag
        role="application"
        aria-label={t("crop_hint")}
        tabIndex={0}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={(e) => {
          const step = 12;
          if (e.key === "ArrowUp") nudge(0, step);
          else if (e.key === "ArrowDown") nudge(0, -step);
          else if (e.key === "ArrowLeft") nudge(step, 0);
          else if (e.key === "ArrowRight") nudge(-step, 0);
          else if (e.key === "+" || e.key === "=") zoomTo(zoom + 0.2);
          else if (e.key === "-") zoomTo(zoom - 0.2);
          else return;
          e.preventDefault();
        }}
        className="relative mx-auto w-full max-w-[320px] aspect-square overflow-hidden rounded-[24px] bg-black touch-none select-none cursor-grab active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {nat && box > 0 && (
          <img
            src={src}
            alt=""
            draggable={false}
            className="absolute top-0 left-0 max-w-none pointer-events-none"
            style={{
              width: nat.w * s,
              height: nat.h * s,
              transform: `translate(${pos.x}px, ${pos.y}px)`,
            }}
          />
        )}
        {/* round window: dims everything outside the circle */}
        <div
          aria-hidden
          className="absolute inset-0 rounded-full pointer-events-none ring-2 ring-white/90"
          style={{ boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)" }}
        />
      </div>

      {/* zoom */}
      <div className="mx-auto w-full max-w-[320px] flex items-center gap-3 mt-4" dir="ltr" data-vaul-no-drag>
        <button
          type="button"
          onClick={() => zoomTo(zoom - 0.25)}
          aria-label={t("zoom_out")}
          className="size-11 grid place-items-center rounded-full bg-secondary active:scale-95"
        >
          <Minus className="size-4" />
        </button>
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          onChange={(e) => zoomTo(Number(e.target.value))}
          aria-label={t("zoom")}
          className="flex-1 accent-[var(--primary)] h-11"
        />
        <button
          type="button"
          onClick={() => zoomTo(zoom + 0.25)}
          aria-label={t("zoom_in")}
          className="size-11 grid place-items-center rounded-full bg-secondary active:scale-95"
        >
          <Plus className="size-4" />
        </button>
      </div>

      <div className="mt-auto pt-4 flex gap-2">
        {onPickOther && (
          <button
            type="button"
            onClick={onPickOther}
            className="h-14 px-4 rounded-full bg-secondary text-sm font-bold inline-flex items-center gap-1.5 active:scale-95"
          >
            <Images className="size-4" />
            {t("crop_other")}
          </button>
        )}
        <button
          type="button"
          onClick={confirm}
          disabled={!nat}
          className="flex-1 h-14 rounded-full bg-primary text-primary-foreground font-bold text-sm inline-flex items-center justify-center gap-2 active:scale-[0.97] disabled:opacity-50 shadow-lg shadow-primary/25"
        >
          <Check className="size-5" />
          {t("crop_use")}
        </button>
      </div>
    </div>
  );
}
