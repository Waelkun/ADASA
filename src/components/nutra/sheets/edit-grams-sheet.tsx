"use client";

import React, { useMemo, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useUpdateFoodLog } from "@/lib/api";
import { MEAL_TYPES, type FoodLog, type MealType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SheetShell } from "./sheet-shell";
import { ProductThumb } from "../product-thumb";
import { NumInput } from "../num-input";
import { toast } from "sonner";
import { MicButton } from "../mic-button";

/**
 * Per-100g values of a log entry — stored values if present,
 * otherwise derived from stored totals (kcal ÷ grams × 100).
 * Returns null when weight editing is impossible (no per-100g basis).
 */
export function per100OfLog(l: FoodLog): {
  kcal100: number;
  p: number;
  c: number;
  f: number;
} | null {
  if (l.kcal100 != null && l.kcal100 > 0) {
    return {
      kcal100: l.kcal100,
      p: l.protein100 ?? 0,
      c: l.carbs100 ?? 0,
      f: l.fat100 ?? 0,
    };
  }
  if (l.grams > 0) {
    const k = 100 / l.grams; // grams > 0 → no division by zero
    return {
      kcal100: l.kcal * k,
      p: l.proteinG * k,
      c: l.carbsG * k,
      f: l.fatG * k,
    };
  }
  return null;
}

/** small sheet: edit the grams of a logged entry; kcal/macros recompute proportionally */
export function EditGramsSheet({
  log,
  onClose,
}: {
  log: FoodLog | null;
  onClose: () => void;
}) {
  const { t, nf } = useI18n();
  const updateLog = useUpdateFoodLog();

  // every entry is editable (name, meal, values, amount)
  const canEdit = log != null;
  const open = canEdit;

  return (
    <SheetShell
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={t("edit_entry")}
    >
      {open && log && canEdit && (
        <EditGramsForm key={log.id} log={log} onClose={onClose} />
      )}
    </SheetShell>
  );
}

function EditGramsForm({ log, onClose }: { log: FoodLog; onClose: () => void }) {
  const { t, nf } = useI18n();
  const updateLog = useUpdateFoodLog();
  const base = per100OfLog(log) ?? { kcal100: 0, p: 0, c: 0, f: 0 };
  const [name, setName] = useState(log.name);
  const [meal, setMeal] = useState<MealType>(log.mealType);
  const [showValues, setShowValues] = useState(false);
  const [per100, setPer100] = useState({
    kcal100: Math.round(base.kcal100),
    p: Math.round(base.p * 10) / 10,
    c: Math.round(base.c * 10) / 10,
    f: Math.round(base.f * 10) / 10,
  });

  // free-typing grams (commit on blur/Enter) — live totals follow the commit
  const [grams, setGrams] = useState<number | "">(Math.round(log.grams));

  const g = typeof grams === "number" ? Math.max(0, grams) : 0;
  const totals = useMemo(() => {
    const k = g / 100;
    return {
      kcal: Math.round(per100.kcal100 * k),
      p: Math.round(per100.p * k * 10) / 10,
      c: Math.round(per100.c * k * 10) / 10,
      f: Math.round(per100.f * k * 10) / 10,
    };
  }, [g, per100]);

  const save = () => {
    if (!Number.isFinite(g) || g <= 0 || !name.trim()) {
      toast.error(t("error_toast"));
      return;
    }
    updateLog.mutate(
      {
        id: log.id,
        name: name.trim(),
        mealType: meal,
        grams: Math.round(g),
        kcal: totals.kcal,
        proteinG: totals.p,
        carbsG: totals.c,
        fatG: totals.f,
        // keep/derive per-100g so future edits stay consistent
        kcal100: Math.round(per100.kcal100),
        protein100: Math.round(per100.p * 10) / 10,
        carbs100: Math.round(per100.c * 10) / 10,
        fat100: Math.round(per100.f * 10) / 10,
      },
      {
        onSuccess: () => {
          toast.success(t("saved_toast"));
          onClose();
        },
        onError: () => toast.error(t("error_toast")),
      }
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {/* item: editable name */}
      <div className="flex items-center gap-3">
        <ProductThumb src={log.imageUrl} name={name || log.name} shape="circle" className="size-14" />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label={t("food_name")}
          placeholder={t("food_name")}
          maxLength={80}
          className="flex-1 min-w-0 h-12 rounded-[18px] bg-secondary px-4 text-base font-bold focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <MicButton hint="food" onText={(txt) => setName(txt.replace(/[.،!?]+$/g, "").slice(0, 80))} />
      </div>

      {/* meal */}
      <div className="grid grid-cols-4 gap-2">
        {MEAL_TYPES.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMeal(m)}
            aria-pressed={meal === m}
            className={cn(
              "h-11 rounded-[18px] text-xs font-bold transition-all active:scale-95",
              meal === m ? "bg-primary text-primary-foreground shadow-md shadow-primary/25" : "bg-secondary text-muted-foreground"
            )}
          >
            {t(m as "breakfast")}
          </button>
        ))}
      </div>

      {/* per-100g values */}
      <div className="rounded-2xl bg-secondary/50 border border-border/60 p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold tabular">
            {nf(per100.kcal100)} {t("kcal")} / {t("per_100g")}
          </span>
          <button
            type="button"
            onClick={() => setShowValues((v) => !v)}
            aria-expanded={showValues}
            className="text-xs font-semibold text-primary min-h-[36px] px-1"
          >
            {showValues ? `− ${t("hide_values")}` : `+ ${t("edit_values")}`}
          </button>
        </div>
        {showValues && (
          <div className="grid grid-cols-4 gap-2">
            {(
              [
                ["kcal100", t("kcal"), 0, 900],
                ["p", t("protein"), 1, 100],
                ["c", t("carbs"), 1, 100],
                ["f", t("fat"), 1, 100],
              ] as const
            ).map(([k, label, dec, max]) => (
              <label key={k} className="flex flex-col gap-1">
                <span className="text-xs font-bold text-center text-muted-foreground">{label}</span>
                <NumInput
                  value={per100[k]}
                  onChange={(v) => setPer100((prev) => ({ ...prev, [k]: typeof v === "number" ? v : 0 }))}
                  min={0}
                  max={max}
                  decimals={dec}
                  ariaLabel={label}
                  className="h-11 bg-background text-center font-bold border border-border"
                />
              </label>
            ))}
          </div>
        )}
      </div>

      {/* grams input — 16px+ font, 48px height (no mobile zoom, easy touch) */}
      <div className="nutra-card p-5 flex flex-col items-center gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">{t("quantity")}</span>
        <div className="flex items-baseline gap-2">
          <NumInput
            value={grams}
            onChange={setGrams}
            min={1}
            max={5000}
            decimals={1}
            ariaLabel={t("quantity")}
            className="w-36 text-center nutra-hero-num text-5xl"
          />
          <span className="text-sm font-bold text-muted-foreground">{t("gramsFull")}</span>
        </div>
        {/* quick chips */}
        <div className="flex gap-2 mt-2">
          {[50, 100, 200].map((v) => (
            <button
              key={v}
              onClick={() => setGrams(v)}
              className="nutra-chip h-11 px-4 text-[13px] bg-secondary text-secondary-foreground tabular active:scale-95 transition-transform"
            >
              {v}
              {t("grams")}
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

      <button
        onClick={save}
        disabled={updateLog.isPending}
        className="w-full h-14 rounded-full bg-primary text-primary-foreground font-bold text-sm active:scale-[0.97] transition-transform disabled:opacity-60 shadow-lg shadow-primary/25"
      >
        {t("save")}
      </button>
    </div>
  );
}
