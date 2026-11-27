"use client";

import React from "react";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { useI18n } from "@/lib/i18n";

/** shared bottom-sheet shell */
export function SheetShell({
  open,
  onOpenChange,
  title,
  children,
  contentClassName,
  dismissible = true,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  children: React.ReactNode;
  contentClassName?: string;
  /** false = no overlay-click / swipe-dismiss (e.g. protected meal draft) */
  dismissible?: boolean;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} repositionInputs={false} dismissible={dismissible}>
      <DrawerContent
        className="mx-auto max-w-md rounded-t-[28px] border-t border-border bg-card focus:outline-none data-[vaul-drawer-direction=bottom]:max-h-[92dvh]"
        aria-describedby={undefined}
      >
        <VisuallyHidden>
          <DrawerTitle>{title}</DrawerTitle>
        </VisuallyHidden>
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border" aria-hidden />
        {/* scrolls when content is taller than the sheet (small phones, keyboard open) —
            vaul only starts a drag-to-close once this is scrolled to the top */}
        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain nutra-scroll px-5 pt-3 pb-[max(env(safe-area-inset-bottom),20px)] ${contentClassName ?? ""}`}
        >
          <h2 className="text-base font-bold mb-4 text-center">{title}</h2>
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
