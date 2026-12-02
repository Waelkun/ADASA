"use client";

import React, { useRef, useState } from "react";
import { AlertTriangle, Camera, Images, Sparkles, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import { useEstimateMeal } from "@/lib/api";
import { compressImage, makeThumbnail, photoTypeOk, IMAGE_ACCEPT } from "@/lib/image";
import type { MealEstimate } from "@/lib/types";
import { SheetShell } from "./sheet-shell";
import { MicButton, appendText } from "../mic-button";

/**
 * "Guess my meal" — restaurant meals with no nutrition info.
 * Photo, description, or both (either one is enough). The description is
 * trusted for quantities; the AI corrects obvious mistakes and says so.
 */
export function EstimateSheet({
  onResult,
}: {
  onResult: (r: MealEstimate, thumb: string | null, full: string | null) => void;
}) {
  const { t } = useI18n();
  const sheet = useAppStore((s) => s.sheet);
  const closeSheet = useAppStore((s) => s.closeSheet);
  const [img, setImg] = useState<string | null>(null);
  const [desc, setDesc] = useState("");
  const [error, setError] = useState<string | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const estimate = useEstimateMeal();

  const reset = () => {
    setImg(null);
    setDesc("");
    setError(null);
    estimate.reset();
  };

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!photoTypeOk(file)) return setError(t("scan_error_type"));
    if (file.size > 12 * 1024 * 1024) return setError(t("scan_error_size"));
    setError(null);
    try {
      setImg(await compressImage(file));
    } catch {
      setError(t("scan_error_generic"));
    }
  };

  const canGo = !!img || desc.trim().length >= 2;

  const go = () => {
    if (!canGo) {
      setError(t("estimate_need_input"));
      return;
    }
    setError(null);
    estimate.mutate(
      { image: img ?? undefined, description: desc.trim() || undefined },
      {
        onSuccess: async (r) => {
          const thumb = img ? await makeThumbnail(img) : null;
          onResult(r, thumb, img);
          reset();
        },
        onError: (e: Error & { payload?: { message?: string } }) => {
          setError(e.payload?.message ?? t("scan_error_generic"));
        },
      }
    );
  };

  return (
    <SheetShell
      open={sheet === "estimate"}
      onOpenChange={(o) => {
        if (!o) {
          closeSheet();
          if (!estimate.isPending) reset();
        }
      }}
      title={t("estimate_meal")}
    >
      {estimate.isPending ? (
        <div className="py-8 flex flex-col items-center gap-3" aria-live="polite">
          <div className="relative size-36 rounded-[28px] overflow-hidden shadow-lg border border-emerald-500/20 bg-[#0e1713]">
            <video
              src="/loading-animation.mp4"
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover pointer-events-none"
              aria-hidden="true"
            />
          </div>
          <p className="text-sm font-bold mt-1">{t("estimating")}</p>
          <p className="text-xs text-muted-foreground">{t("analyzing_hint")}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {/* photo (optional) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold">{t("estimate_photo")}</span>
              <span className="text-xs text-muted-foreground">{t("estimate_photo_hint")}</span>
            </div>
            {img ? (
              <div className="relative h-40 rounded-[20px] overflow-hidden border-2 border-primary/40">
                <img src={img} alt={t("estimate_photo")} className="absolute inset-0 size-full object-cover" />
                <button
                  type="button"
                  onClick={() => setImg(null)}
                  aria-label={t("retake")}
                  className="absolute top-2 end-2 size-10 grid place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm active:scale-95 transition-transform"
                >
                  <X className="size-5" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => cameraRef.current?.click()}
                  className="h-14 rounded-[18px] border-2 border-dashed border-border bg-secondary/50 inline-flex items-center justify-center gap-2 text-sm font-bold active:scale-[0.97] transition-transform"
                >
                  <Camera className="size-5 text-primary" />
                  {t("camera")}
                </button>
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  className="h-14 rounded-[18px] border-2 border-dashed border-border bg-secondary/50 inline-flex items-center justify-center gap-2 text-sm font-bold active:scale-[0.97] transition-transform"
                >
                  <Images className="size-5 text-water" />
                  {t("from_gallery")}
                </button>
              </div>
            )}
            <input ref={cameraRef} type="file" accept={IMAGE_ACCEPT} capture="environment" className="hidden" onChange={pick} aria-hidden />
            <input ref={galleryRef} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={pick} aria-hidden />
          </div>

          {/* description */}
          <label className="flex flex-col gap-2">
            <span className="text-xs font-bold">{t("estimate_desc_label")}</span>
            <span className="relative block">
            <textarea
              value={desc}
              onChange={(e) => {
                setDesc(e.target.value);
                if (error) setError(null);
              }}
              placeholder={t("estimate_desc_ph")}
              maxLength={800}
              rows={3}
              className="w-full rounded-[18px] bg-card border border-border ps-4 pe-14 py-3 text-base font-medium leading-relaxed placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 resize-none"
            />
            <MicButton
              hint="food"
              className="absolute bottom-2.5 end-2.5"
              onText={(txt) => {
                setDesc((d) => appendText(d, txt).slice(0, 800));
                setError(null);
              }}
            />
            </span>
          </label>

          {error && (
            <div role="alert" className="p-3.5 rounded-[18px] bg-negative/10 flex items-start gap-2.5 text-start">
              <AlertTriangle className="size-4.5 text-negative shrink-0 mt-0.5" />
              <p className="text-sm font-semibold text-negative leading-relaxed">{error}</p>
            </div>
          )}

          <button
            type="button"
            onClick={go}
            disabled={!canGo}
            className="w-full h-14 rounded-full bg-primary text-primary-foreground font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.97] transition-transform disabled:opacity-40 shadow-lg shadow-primary/25"
          >
            <Sparkles className="size-5" />
            {t("estimate_go")}
          </button>
          {!canGo && (
            <p className="-mt-2 text-xs text-muted-foreground text-center">{t("estimate_need_input")}</p>
          )}
        </div>
      )}
    </SheetShell>
  );
}
