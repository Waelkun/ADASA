"use client";

import React, { useMemo, useState, useRef } from "react";
import { AlertTriangle, Check, Sparkles, Pencil, Camera, Wand2, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAddFoodLog, useCreateFood, useDeleteFood, useUpdateFood, useUpdateFoodImage, localDayStr } from "@/lib/api";
import { ImageCropper } from "../image-cropper";
import { compressImage, photoTypeOk, IMAGE_ACCEPT } from "@/lib/image";
import { useAppStore } from "@/lib/store";
import { MEAL_TYPES, type MealType, type PendingFood } from "@/lib/types";
import { SheetShell } from "./sheet-shell";
import { ProductThumb } from "../product-thumb";
import { NumInput } from "../num-input";
import { Segmented } from "../segmented";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { MicButton } from "../mic-button";

/**
 * Food confirmation sheet — used by scan result, my-foods pick and manual entry.
 * Inner form remounts (via key) per food so state resets without effects.
 */
export function FoodConfirmSheet({
  open,
  food,
  onClose,
}: {
  open: boolean;
  food: PendingFood | null;
  onClose: () => void;
}) {
  const { t } = useI18n();

  if (!open || !food) {
    // keep the drawer mounted with hidden content to avoid exit-animation glitches
    return (
      <SheetShell open={false} onOpenChange={() => undefined} title="">
        <span className="hidden">{t("add_food")}</span>
      </SheetShell>
    );
  }

  const resetKey = `${food.name}|${food.brand ?? ""}|${food.kcal100}|${food.source}|${food.confidence ?? ""}`;

  return (
    <SheetShell
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={
        food.mealItems?.length
          ? t("estimate_result")
          : food.source === "scan"
          ? t("scan_result")
          : food.source === "manual"
            ? t("manual_title")
            : t("add_food")
      }
    >
      <FoodForm key={resetKey} food={food} onClose={onClose} />
    </SheetShell>
  );
}

function FoodForm({ food, onClose }: { food: PendingFood; onClose: () => void }) {
  const { t, nf } = useI18n();
  const addLog = useAddFoodLog();
  const createFood = useCreateFood();

  // every source is editable; for a saved product the edits are written back to it
  const editable = true;
  const isProduct = food.source === "myfoods" && !!food.id;
  const updateFood = useUpdateFood();
  const deleteFood = useDeleteFood();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [name, setName] = useState(food.name ?? "");
  const [brand, setBrand] = useState(food.brand ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  /** food already saved by an earlier attempt whose log insert failed — reuse it on retry */
  const createdFoodIdRef = useRef<string | null>(null);
  const [per100, setPer100] = useState({
    kcal: Math.round(food.kcal100 ?? 0),
    p: food.protein100 ?? 0,
    c: food.carbs100 ?? 0,
    f: food.fat100 ?? 0,
  });
  const [qtyMode, setQtyMode] = useState<"grams" | "servings">("grams");
  // weight priority: AI-estimated meal weight > serving size > 100g
  const [grams, setGrams] = useState(
    Math.round(
      food.source === "scan" && food.estimatedWeightG && food.estimatedWeightG > 0
        ? food.estimatedWeightG
        : food.servingSizeG || 100
    )
  );
  const [servings, setServings] = useState(1);
  // smart default meal by hour
  const [meal, setMeal] = useState<MealType>(() => {
    const h = new Date().getHours();
    return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 22 ? "dinner" : "snack";
  });
  const [saveToFoods, setSaveToFoods] = useState(true);
  const [imageUrl, setImageUrl] = useState<string | null>(food.imageUrl ?? null);
  const photoInput = useRef<HTMLInputElement>(null);
  const updateImage = useUpdateFoodImage();
  const isEstimate = !!food.mealItems?.length;
  const wholeG = Math.round(food.estimatedWeightG ?? 0);

  /** photo being positioned in the cropper (full image) */
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  /** the full photo the thumbnail came from — re-cropping starts from it */
  const [fullImage, setFullImage] = useState<string | null>(food.sourceImage ?? null);

  /** tap on the photo: adjust the current photo, or pick one when there is none */
  const onPhotoTap = () => {
    const src = fullImage ?? imageUrl;
    if (src) setCropSrc(src);
    else photoInput.current?.click();
  };

  /** new file → straight into the cropper */
  const pickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !photoTypeOk(file)) return;
    try {
      const full = await compressImage(file);
      setFullImage(full);
      setCropSrc(full);
    } catch {
      toast.error(t("error_toast"));
    }
  };

  /** cropped thumbnail: kept with the new food, or saved straight onto an existing one */
  const applyCrop = (thumb: string) => {
    setCropSrc(null);
    setImageUrl(thumb);
    {
      if (isProduct) {
        updateImage.mutate(
          { id: food.id!, imageUrl: thumb },
          {
            onSuccess: () => toast.success(t("photo_saved")),
            onError: () => toast.error(t("error_toast")),
          }
        );
      }
    }
  };
  const [advanced, setAdvanced] = useState(!isProduct);

  const hasServing = !!food.servingSizeG && food.servingSizeG > 0;
  const effectiveGrams =
    qtyMode === "servings" && hasServing ? servings * (food?.servingSizeG ?? 0) : grams;

  const derivedKcal = Math.round(4 * per100.p + 4 * per100.c + 9 * per100.f);
  const hasMacros = per100.p > 0 || per100.c > 0 || per100.f > 0;
  const kcalDiff = Math.abs(per100.kcal - derivedKcal);
  const hasKcalMismatch = hasMacros && (kcalDiff > 15 && kcalDiff / Math.max(derivedKcal, 1) > 0.15);

  const totals = useMemo(() => {
    const k = effectiveGrams / 100;
    return {
      kcal: Math.round(per100.kcal * k),
      p: Math.round(per100.p * k * 10) / 10,
      c: Math.round(per100.c * k * 10) / 10,
      f: Math.round(per100.f * k * 10) / 10,
    };
  }, [per100, effectiveGrams]);

  const lowConfidence = food.source === "scan" && (food.confidence ?? 1) < 0.7;
  const showWarning = food.source === "scan" && (lowConfidence || food.sanityOk === false);

  const submit = async () => {
    if (editable && !name.trim()) {
      setNameError(t("error_food_name_required"));
      nameInputRef.current?.focus();
      return;
    }
    if (!name.trim() || effectiveGrams <= 0) {
      toast.error(t("error_toast"));
      return;
    }
    // entries land on the day being viewed on the Today screen (item: day nav)
    const dayDate = useAppStore.getState().selectedDay ?? localDayStr();
    const now = new Date();
    let loggedAt: string;
    if (dayDate === localDayStr()) {
      loggedAt = now.toISOString();
    } else {
      // keep intra-day ordering: viewed day + current clock time (local, no tz slip)
      const [y, m, d] = dayDate.split("-").map(Number);
      loggedAt = new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds()).toISOString();
    }
    try {
      let foodId = food.id ?? createdFoodIdRef.current ?? null;
      // saved product edited → update it (name / brand / per-100g)
      if (isProduct) {
        const changed =
          name.trim() !== (food.name ?? "") ||
          (brand.trim() || null) !== (food.brand || null) ||
          per100.kcal !== Math.round(food.kcal100 ?? 0) ||
          per100.p !== (food.protein100 ?? 0) ||
          per100.c !== (food.carbs100 ?? 0) ||
          per100.f !== (food.fat100 ?? 0);
        if (changed) {
          await updateFood.mutateAsync({
            id: food.id!,
            name: name.trim(),
            brand: brand.trim() || null,
            kcal100: per100.kcal,
            protein100: per100.p,
            carbs100: per100.c,
            fat100: per100.f,
          });
          toast.success(t("product_updated"));
        }
      }
      // save into My foods (scan / manual)
      if (food.source !== "myfoods" && saveToFoods && !foodId) {
        const created = await createFood.mutateAsync({
          name: name.trim(),
          brand: brand.trim() || null,
          servingSizeG: food.servingSizeG ?? null,
          kcal100: per100.kcal,
          protein100: per100.p,
          carbs100: per100.c,
          fat100: per100.f,
          sugar100: food.sugar100 ?? null,
          satFat100: food.satFat100 ?? null,
          fiber100: food.fiber100 ?? null,
          salt100: food.salt100 ?? null,
          imageUrl: imageUrl ?? null,
        });
        foodId = created.id;
        createdFoodIdRef.current = created.id;
      }
      await addLog.mutateAsync({
        name: name.trim(),
        foodId,
        dayDate,
        loggedAt,
        mealType: meal,
        grams: Math.round(effectiveGrams),
        kcal: totals.kcal,
        proteinG: totals.p,
        carbsG: totals.c,
        fatG: totals.f,
        source: food.source,
        kcal100: per100.kcal,
        protein100: per100.p,
        carbs100: per100.c,
        fat100: per100.f,
        imageUrl: imageUrl ?? undefined,
      });
      toast.success(t("added_toast"));
      onClose();
    } catch {
      toast.error(t("error_toast"));
    }
  };

  const removeProduct = () => {
    if (!isProduct) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    deleteFood.mutate(food.id!, {
      onSuccess: () => {
        toast.success(t("product_deleted"));
        onClose();
      },
      onError: () => toast.error(t("error_toast")),
    });
  };

  return (
    <div className="flex flex-col">
      {cropSrc && (
        <ImageCropper
          src={cropSrc}
          onDone={applyCrop}
          onCancel={() => setCropSrc(null)}
          onPickOther={() => photoInput.current?.click()}
        />
      )}
      <div className={cn("flex flex-col", cropSrc && "hidden")}>
      <div className="max-h-[62dvh] overflow-y-auto nutra-scroll flex flex-col gap-4 -mx-1.5 px-1.5 pt-0.5">
        {/* scan meta — confidence /100, colored by value */}
        {food.source === "scan" && (
          <div className="flex items-center justify-between">
            <span
              className={cn(
                "nutra-chip gap-1",
                (food.confidence ?? 1) >= 0.8
                  ? "bg-positive/12 text-positive"
                  : (food.confidence ?? 1) >= 0.5
                    ? "bg-carbs/12 text-carbs-text"
                    : "bg-negative/12 text-negative"
              )}
            >
              <Sparkles className="size-3.5" />
              {isEstimate ? t("ai_estimate_badge") : t("source_scan")} · {t("confidence")} {Math.round((food.confidence ?? 1) * 100)}/100
            </span>
          </div>
        )}

        {showWarning && (
          <div role="alert" className="p-3.5 rounded-[18px] bg-carbs/10 flex items-start gap-2.5 text-start">
            <AlertTriangle className="size-4.5 text-carbs-text shrink-0 mt-0.5" />
            <p className="text-xs font-semibold leading-relaxed">
              {food.sanityOk === false ? t("verify_values") : t("low_confidence")}
            </p>
          </div>
        )}

        {isEstimate && (
          <MealEstimateCard
            food={food}
            wholeG={wholeG}
            grams={grams}
            onPick={(g) => {
              setQtyMode("grams");
              setGrams(g);
            }}
          />
        )}

        {/* thumb + name / brand */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onPhotoTap}
              aria-label={imageUrl ? t("change_photo") : t("add_photo")}
              className="relative shrink-0 rounded-full active:scale-95 transition-transform"
            >
              <ProductThumb src={imageUrl} name={name || "?"} shape="circle" className="size-16" />
              <span className="absolute -bottom-0.5 -end-0.5 size-6 grid place-items-center rounded-full bg-primary text-primary-foreground border-2 border-card">
                <Camera className="size-3" />
              </span>
            </button>
            <input
              ref={photoInput}
              type="file"
              accept={IMAGE_ACCEPT}
              className="hidden"
              onChange={pickPhoto}
              aria-hidden
            />
            {editable ? (
              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                <input
                  ref={nameInputRef}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  placeholder={t("food_name")}
                  aria-label={t("food_name")}
                  aria-invalid={!!nameError}
                  aria-describedby={nameError ? "food-name-error" : undefined}
                  className={cn(
                    "flex-1 min-w-0 h-13 rounded-[18px] bg-secondary px-4 text-base font-bold focus:outline-none focus:ring-2",
                    nameError ? "border border-destructive focus:ring-destructive" : "focus:ring-primary/40"
                  )}
                />
                <MicButton
                  hint="food"
                  size="sm"
                  onText={(txt) => {
                    setName(txt.replace(/[.،!?]+$/g, ""));
                    if (nameError) setNameError(null);
                  }}
                />
                </div>
                {nameError && (
                  <p id="food-name-error" role="alert" className="text-xs text-destructive ps-1">
                    {nameError}
                  </p>
                )}
                <div className="flex items-center gap-2 mt-0.5">
                <input
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder={t("brand")}
                  aria-label={t("brand")}
                  className="flex-1 min-w-0 h-11 rounded-full bg-secondary px-4 text-base font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                <MicButton hint="food" size="sm" onText={(txt) => setBrand(txt.replace(/[.،!?]+$/g, ""))} />
                </div>
              </div>
            ) : (
              <div className="text-start min-w-0">
                <p className="text-lg font-bold leading-tight truncate">{name}</p>
                {brand && <p className="text-xs text-muted-foreground mt-0.5 truncate">{brand}</p>}
              </div>
            )}
          </div>
        </div>

        {/* per-100g values */}
        {editable ? (
          <div className="rounded-2xl bg-secondary/50 border border-border/60 p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Pencil className="size-3.5 text-primary" />
                <span className="text-xs font-bold text-foreground">
                  {t("per_100g")}
                </span>
                <span className="text-xs text-muted-foreground font-medium">
                  ({t("edit")} السعرات والماكروز)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAdvanced((a) => !a)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                {advanced ? `− ${t("hide_values")}` : `+ ${t("edit_values")}`}
              </button>
            </div>

            {advanced && (
              <>
                <div className="grid grid-cols-4 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-primary text-center leading-normal">
                      {t("kcal")}
                    </span>
                    <NumInput
                      value={per100.kcal}
                      onChange={(v) =>
                        setPer100((prev) => ({
                          ...prev,
                          kcal: typeof v === "number" ? Math.round(v) : 0,
                        }))
                      }
                      min={0}
                      max={3000}
                      decimals={0}
                      ariaLabel={t("kcal")}
                      className="h-11 bg-background text-center font-bold text-primary border border-primary/25"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-[var(--protein)] text-center leading-normal">
                      {t("protein")}
                    </span>
                    <NumInput
                      value={per100.p}
                      onChange={(v) =>
                        setPer100((prev) => ({
                          ...prev,
                          p: typeof v === "number" ? v : 0,
                        }))
                      }
                      min={0}
                      max={1000}
                      decimals={1}
                      ariaLabel={t("protein")}
                      className="h-11 bg-background text-center font-bold border border-border"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-[var(--carbs-text)] text-center leading-normal">
                      {t("carbs")}
                    </span>
                    <NumInput
                      value={per100.c}
                      onChange={(v) =>
                        setPer100((prev) => ({
                          ...prev,
                          c: typeof v === "number" ? v : 0,
                        }))
                      }
                      min={0}
                      max={1000}
                      decimals={1}
                      ariaLabel={t("carbs")}
                      className="h-11 bg-background text-center font-bold border border-border"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-[var(--fat)] text-center leading-normal">
                      {t("fat")}
                    </span>
                    <NumInput
                      value={per100.f}
                      onChange={(v) =>
                        setPer100((prev) => ({
                          ...prev,
                          f: typeof v === "number" ? v : 0,
                        }))
                      }
                      min={0}
                      max={1000}
                      decimals={1}
                      ariaLabel={t("fat")}
                      className="h-11 bg-background text-center font-bold border border-border"
                    />
                  </label>
                </div>

                {hasKcalMismatch && (
                  <div className="p-2.5 rounded-xl bg-carbs/10 border border-carbs/25 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 text-carbs-text font-semibold">
                      <AlertTriangle className="size-4 shrink-0" />
                      <span>
                        حسب الماكروز: {nf(derivedKcal)} {t("kcal")}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPer100((prev) => ({ ...prev, kcal: derivedKcal }));
                        toast.success(`تم تعديل السعرات إلى ${derivedKcal}`);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground font-bold shrink-0 text-xs active:scale-95 transition-transform shadow-sm"
                    >
                      تصحيح السعرات
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {(
              [
                [nf(per100.kcal), t("kcal")],
                [nf(per100.p, 1), t("protein")],
                [nf(per100.c, 1), t("carbs")],
                [nf(per100.f, 1), t("fat")],
              ] as const
            ).map(([v, label]) => (
              <div key={label} className="rounded-xl bg-secondary py-2.5 flex flex-col items-center">
                <span className="text-sm font-bold tabular">{v}</span>
                <span className="text-xs font-medium text-muted-foreground leading-normal">{label}</span>
              </div>
            ))}
            <span className="col-span-4 text-xs text-muted-foreground text-center -mt-1 leading-normal">
              {t("per_100g")}
            </span>
          </div>
        )}

        {/* quantity */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-muted-foreground">
              {food.source === "scan" && food.estimatedWeightG && food.estimatedWeightG > 0
                ? t("estimated_weight")
                : t("quantity")}
            </span>
            {food.source === "scan" && food.estimatedWeightG && food.estimatedWeightG > 0 && (
              <span className="text-xs font-medium text-primary leading-normal">{t("estimated_weight_hint")}</span>
            )}
            {hasServing && (
              <div className="w-40">
                <Segmented
                  value={qtyMode}
                  onChange={setQtyMode}
                  options={[
                    { value: "grams", label: t("grams") },
                    { value: "servings", label: t("serving") },
                  ]}
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <NumInput
              value={qtyMode === "grams" ? (grams === Math.round(grams) ? Math.round(grams) : grams) : servings}
              onChange={(v) => {
                if (typeof v !== "number" || v < 0) return;
                if (qtyMode === "grams") setGrams(v);
                else setServings(Math.round(v));
              }}
              min={0}
              max={5000}
              decimals={qtyMode === "grams" ? 1 : 0}
              inputMode={qtyMode === "grams" ? "decimal" : "numeric"}
              ariaLabel={t("quantity")}
              className="flex-1 h-13 bg-secondary px-4 text-2xl text-center"
            />
            <span className="text-xs font-bold text-muted-foreground whitespace-nowrap">
              {qtyMode === "grams" ? t("gramsFull") : t("serving")}
            </span>
          </div>

          <div className="flex gap-2 mt-2 flex-wrap">
            {qtyMode === "grams" ? (
              <>
                {wholeG > 0 && (
                  <QuickChip
                    label={`${t("whole_meal")} (${nf(wholeG)}${t("grams")})`}
                    onClick={() => setGrams(wholeG)}
                    active={Math.round(grams) === wholeG}
                  />
                )}
                <QuickChip label={t("quick_50")} onClick={() => setGrams(50)} active={grams === 50} />
                <QuickChip label={t("quick_100")} onClick={() => setGrams(100)} active={grams === 100} />
                {hasServing && (
                  <QuickChip
                    label={`${t("quick_serving")} (${Math.round(food.servingSizeG!)}${t("grams")})`}
                    onClick={() => setGrams(Math.round(food.servingSizeG!))}
                    active={Math.round(grams) === Math.round(food.servingSizeG!)}
                  />
                )}
              </>
            ) : (
              [1, 2, 3].map((s) => (
                <QuickChip
                  key={s}
                  label={`${s} ${t("serving")}`}
                  onClick={() => setServings(s)}
                  active={servings === s}
                />
              ))
            )}
          </div>
        </div>

        {/* meal selector */}
        <div>
          <span className="text-xs font-semibold text-muted-foreground mb-2 block">{t("meal")}</span>
          <div className="grid grid-cols-4 gap-2">
            {MEAL_TYPES.map((m) => (
              <button
                key={m}
                onClick={() => setMeal(m)}
                className={cn(
                  "h-11 rounded-[18px] text-xs font-bold transition-all active:scale-95",
                  meal === m
                    ? "bg-primary text-primary-foreground shadow-md shadow-primary/25"
                    : "bg-secondary text-muted-foreground"
                )}
              >
                {t(m as "breakfast")}
              </button>
            ))}
          </div>
        </div>

        {/* live totals */}
        <div className="rounded-[22px] bg-primary/8 border border-primary/15 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-baseline gap-1.5">
              <span className="nutra-hero-num text-3xl tabular">{nf(totals.kcal)}</span>
              <span className="text-xs font-bold text-muted-foreground">{t("kcal")}</span>
            </div>
            <span className="text-xs font-medium text-muted-foreground leading-normal">{t("total")}</span>
          </div>
          <div className="mt-2.5 grid grid-cols-3 text-center">
            {(
              [
                [t("protein"), totals.p, "var(--protein)"],
                [t("carbs"), totals.c, "var(--carbs-text)"],
                [t("fat"), totals.f, "var(--fat)"],
              ] as const
            ).map(([label, v, color]) => (
              <div key={label} className="flex flex-col">
                <span className="text-xs font-semibold leading-normal" style={{ color }}>
                  {label}
                </span>
                <span className="text-base font-bold tabular">
                  {nf(v, 1)}
                  <span className="text-xs text-muted-foreground">{t("grams")}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* save to my foods (scan/manual) */}
        {editable && !isProduct && (
          <button
            onClick={() => setSaveToFoods((s) => !s)}
            role="switch"
            aria-checked={saveToFoods}
            className="flex items-center justify-between min-h-[44px] text-start"
          >
            <span className="text-sm font-semibold flex items-center gap-2">
              <span
                className={cn(
                  "size-6 rounded-lg border-2 grid place-items-center transition-colors",
                  saveToFoods ? "bg-primary border-primary" : "border-border"
                )}
              >
                {saveToFoods && <Check className="size-4 text-white" strokeWidth={3} />}
              </span>
              {t("save_to_my_foods")}
            </span>
          </button>
        )}

        {/* notes from AI */}
        {food.notes && (
          <p className="text-xs text-muted-foreground text-start leading-relaxed">
            💬 {t("scan_notes")}: {food.notes}
          </p>
        )}
      </div>

      {isProduct && (
        <p className="mt-3 text-xs text-muted-foreground text-center">{t("product_edit_note")}</p>
      )}
      <button
        onClick={submit}
        disabled={addLog.isPending || createFood.isPending || updateFood.isPending}
        className="w-full h-14 mt-4 rounded-full bg-primary text-primary-foreground font-bold text-sm active:scale-[0.97] transition-transform disabled:opacity-60 shadow-lg shadow-primary/25"
      >
        {t("add_to_log")}
      </button>
      {isProduct && (
        <button
          type="button"
          onClick={removeProduct}
          onBlur={() => setConfirmDelete(false)}
          disabled={deleteFood.isPending}
          className={cn(
            "mt-2 w-full h-11 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors",
            confirmDelete ? "bg-negative text-white" : "text-negative hover:bg-negative/10"
          )}
        >
          <Trash2 className="size-4" />
          {confirmDelete ? t("delete_product_confirm") : t("delete_product")}
        </button>
      )}
      </div>
    </div>
  );
}

function QuickChip({
  label,
  onClick,
  active,
}: {
  label: string;
  onClick: () => void;
  active: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "nutra-chip h-9 px-3.5 text-[12px] transition-all active:scale-95",
        active ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
      )}
    >
      {label}
    </button>
  );
}

/** meal-estimate summary: whole meal vs per-100 g (tapping sets the logged grams),
 *  component breakdown, and what the AI corrected in the description */
function MealEstimateCard({
  food,
  wholeG,
  grams,
  onPick,
}: {
  food: PendingFood;
  wholeG: number;
  grams: number;
  onPick: (g: number) => void;
}) {
  const { t, nf } = useI18n();
  const k100 = food.kcal100;
  const wholeKcal = Math.round((k100 * wholeG) / 100);
  const options = [
    { g: wholeG, label: t("whole_meal"), kcal: wholeKcal, sub: `${nf(wholeG)} ${t("grams")}` },
    { g: 100, label: t("per_100g_short"), kcal: Math.round(k100), sub: `100 ${t("grams")}` },
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("quantity")}>
        {options.map((o) => {
          const active = Math.round(grams) === o.g;
          return (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onPick(o.g)}
              className={cn(
                "rounded-[20px] p-3 text-start border-2 transition-all active:scale-[0.97]",
                active ? "border-primary bg-primary/8" : "border-border bg-secondary/40"
              )}
            >
              <span className={cn("block text-xs font-bold", active ? "text-primary" : "text-muted-foreground")}>
                {o.label}
              </span>
              <span className="flex items-baseline gap-1 mt-1">
                <span className="nutra-hero-num text-2xl tabular">{nf(o.kcal)}</span>
                <span className="text-xs font-bold text-muted-foreground">{t("kcal")}</span>
              </span>
              <span className="block text-xs text-muted-foreground tabular mt-0.5">{o.sub}</span>
            </button>
          );
        })}
      </div>

      {!!food.corrections?.length && (
        <div className="p-3.5 rounded-[18px] bg-water/10 border border-water/20 flex items-start gap-2.5 text-start">
          <Wand2 className="size-4.5 text-water shrink-0 mt-0.5" />
          <div className="flex flex-col gap-1">
            <span className="text-xs font-bold text-water">{t("ai_corrected")}</span>
            {food.corrections.map((c, i) => (
              <p key={i} className="text-xs font-medium leading-relaxed">
                {c}
              </p>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-[18px] border border-border/70 overflow-hidden">
        <p className="px-3.5 py-2 text-xs font-bold text-muted-foreground bg-secondary/50">{t("meal_breakdown")}</p>
        <ul className="divide-y divide-border/60">
          {food.mealItems!.map((it, i) => (
            <li key={i} className="px-3.5 py-2.5 flex items-center gap-3 text-sm">
              <span className="flex-1 min-w-0 truncate font-semibold">{it.name}</span>
              <span className="text-xs text-muted-foreground tabular shrink-0">
                {nf(it.grams)}
                {t("grams")}
              </span>
              <span className="w-20 text-end font-bold tabular shrink-0">
                {nf(it.kcal)} <span className="text-xs font-medium text-muted-foreground">{t("kcal")}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
