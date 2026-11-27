"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface ShinyTextProps {
  text: string;
  disabled?: boolean;
  speed?: number;
  className?: string;
}

/** React Bits — ShinyText: sweeping sheen across text without affecting underlying layout */
export function ShinyText({
  text,
  disabled = false,
  speed = 4,
  className = "",
}: ShinyTextProps) {
  return (
    <span
      className={cn(
        "inline-block bg-clip-text relative",
        !disabled && "nutra-shine",
        className
      )}
      style={{
        backgroundImage:
          // sheen is a lighter tint of the text colour (not white) so the label stays
          // readable on pale chips at every point of the sweep
          "linear-gradient(110deg, currentColor 35%, color-mix(in oklab, currentColor 72%, white) 50%, currentColor 65%)",
        backgroundSize: "200% 100%",
        WebkitBackgroundClip: "text",
        // hide the glyph fill but keep `color`, so currentColor in the gradient stays the
        // real text colour (text-transparent made the whole label invisible)
        WebkitTextFillColor: disabled ? undefined : "transparent",
        animationDuration: `${speed}s`,
      }}
    >
      {text}
    </span>
  );
}
