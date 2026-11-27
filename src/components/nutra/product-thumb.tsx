"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";

/** stable soft tint per product name — recognisable even without a photo */
const TINTS = [
  "bg-primary/14 text-primary",
  "bg-water/14 text-water",
  "bg-carbs/16 text-carbs-text",
  "bg-negative/12 text-negative",
  "bg-[var(--protein)]/14 text-[var(--protein)]",
  "bg-[var(--fat)]/14 text-[var(--fat)]",
];
function tintFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}
/** first visible letter (skips emoji / punctuation), works for Arabic + Latin */
function initialOf(name: string) {
  const m = name.trim().match(/[\p{L}\p{N}]/u);
  return m ? m[0].toUpperCase() : "؟";
}

/**
 * Fixed-size thumbnail beside a food/entry name.
 * - shape "circle": product-card avatar (photo fills the circle, soft ring)
 * - no photo / load error → tinted initial letter, same size, so rows never shift
 */
export function ProductThumb({
  src,
  name,
  className,
  shape = "rounded",
}: {
  src?: string | null;
  name: string;
  className?: string;
  shape?: "rounded" | "circle";
}) {
  const [err, setErr] = useState(false);
  const hasImg = !!src && !err;
  return (
    <span
      aria-hidden
      className={cn(
        "@container relative shrink-0 overflow-hidden grid place-items-center select-none",
        shape === "circle" ? "rounded-full ring-1 ring-border/70" : "rounded-xl",
        hasImg ? "bg-secondary" : tintFor(name),
        className ?? "size-11"
      )}
    >
      {hasImg ? (
        <img
          src={src!}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setErr(true)}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <span className="font-bold text-[40cqw] leading-none">{initialOf(name)}</span>
      )}
    </span>
  );
}
