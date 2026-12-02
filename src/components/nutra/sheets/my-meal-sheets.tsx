"use client";

import React, { useMemo, useState, useRef } from "react";
import { BookmarkPlus, Check, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import {
  useCreateMeal,
  useUpdateMeal,
  useDeleteMeal,
  useFoods,
  useAddFoodLog,
  useDeleteFoodLog,
  useMeals,
  localDayStr,
} from "@/lib/api";
import { MEAL_TYPES, type Food, type MealType, type FoodLog, type SavedMeal, type SavedMealItem } from "@/lib/types";
import { NumInput } from "../num-input";
import { MicButton, appendText } from "../mic-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { SheetShell } from "./sheet-shell";
import { ProductThumb } from "../product-thumb";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/* ================= save-meal sheet (from a Today meal group) ================= */

/** snapshot FoodLog entries → SavedMealItem[] */
export function toMealItems(logs: FoodLog[]): SavedMealItem[] {
  return logs.map((l) => ({
    foodId: l.foodId ?? null,
    name: l.name,
    grams: l.grams,
    kcal: l.kcal,
    proteinG: l.proteinG,
    carbsG: l.carbsG,
    fatG: l.fatG,
    kcal100: l.kcal100 ?? null,
    protein100: l.protein100 ?? null,
    carbs100: l.carbs100 ?? null,
    fat100: l.fat100 ?? null,
    imageUrl: l.imageUrl ?? null,
  }));
}

export function SaveMealSheet({
  open,
  defaultName,
  items,
  onClose,
}: {
  open: boolean;
  defaultName: string;
  items: FoodLog[];
  onClose: () => void;
}) {
  const { t, nf } = useI18n();
  const createMeal = useCreateMeal();
  const [name, setName] = useState(defaultName);
  const [nameError, setNameError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  // re-seed the name when a different group opens (keyed remount by caller)
  const kcal = items.reduce((a, l) => a + l.kcal, 0);

  const save = () => {
    if (!name.trim()) {
      setNameError(t("error_meal_name_required"));
      nameInputRef.current?.focus();
      return;
    }
    if (items.length === 0) {
      toast.error(t("error_toast"));
      return;
    }
    createMeal.mutate(
      { name: name.trim(), items: toMealItems(items) },
      {
        onSuccess: () => {
          toast.success(t("meal_saved_toast"));
          onClose();
        },
        onError: () => toast.error(t("error_toast")),
      }
    );
  };

  return (
    <SheetShell open={open} onOpenChange={(o) => !o && onClose()} title={t("save_as_meal")}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="save-meal-name" className="text-xs font-semibold text-muted-foreground">
            {t("meal_name_ph")}
          </label>
          <div className="flex items-center gap-2">
          <input
            id="save-meal-name"
            ref={nameInputRef}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(null);
            }}
            maxLength={60}
            aria-label={t("meal_name_ph")}
            aria-invalid={!!nameError}
            aria-describedby={nameError ? "save-meal-error" : undefined}
            className={cn(
              "flex-1 min-w-0 h-12 rounded-2xl bg-secondary px-4 text-base font-bold focus:outline-none focus:ring-2",
              nameError ? "border border-destructive focus:ring-destructive" : "focus:ring-primary/40"
            )}
          />
          <MicButton
            hint="food"
            onText={(txt) => {
              setName(txt.replace(/[.،!?]+$/g, "").slice(0, 60));
              if (nameError) setNameError(null);
            }}
          />
          </div>
          {nameError && (
            <p id="save-meal-error" role="alert" className="text-xs text-destructive ps-1">
              {nameError}
            </p>
          )}
        </div>

        <ul className="flex flex-col gap-1.5 max-h-[28vh] overflow-y-auto nutra-scroll">
          {items.map((l) => (
            <li key={l.id} className="flex items-center gap-2.5 bg-secondary/60 rounded-[16px] p-2">
              <ProductThumb src={l.imageUrl} name={l.name} className="size-9" />
              <span className="flex-1 min-w-0 text-[13px] font-semibold truncate">{l.name}</span>
              <span className="text-xs font-bold tabular text-muted-foreground">{nf(l.kcal)}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs font-semibold text-muted-foreground text-center tabular">
          {nf(items.length)} {t("items_count")} · {nf(kcal)} {t("kcal")}
        </p>

        <button
          onClick={save}
          disabled={createMeal.isPending}
          className="h-14 rounded-full bg-primary text-primary-foreground font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.97] transition-transform disabled:opacity-60 shadow-lg shadow-primary/25"
        >
          <BookmarkPlus className="size-5" />
          {t("save_as_meal")}
        </button>
      </div>
    </SheetShell>
  );
}

/* ================= add-meal sheet (from the وجباتي bar) ================= */

function defaultMealByHour(): MealType {
  const h = new Date().getHours();
  return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 22 ? "dinner" : "snack";
}

/** add a saved meal to any day + meal type, with undo */
export function AddMealSheet({
  meal,
  onClose,
}: {
  meal: SavedMeal | null;
  onClose: () => void;
}) {
  const { t, nf } = useI18n();
  const addLog = useAddFoodLog();
  const deleteLog = useDeleteFoodLog();

  const todayStr = localDayStr();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = localDayStr(yesterday);

  const [day, setDay] = useState<"today" | "yesterday" | "custom">("today");
  const [customDate, setCustomDate] = useState(todayStr);
  const [mealType, setMealType] = useState<MealType>(defaultMealByHour());

  const open = meal != null;
  const targetDay = day === "today" ? todayStr : day === "yesterday" ? yesterdayStr : customDate;
  const kcal = meal?.items.reduce((a, it) => a + it.kcal, 0) ?? 0;

  const add = () => {
    if (!meal) return;
    // viewed-day aware: default lands on the day shown on Today
    const dayDate = useAppStore.getState().selectedDay ?? targetDay;
    const finalDay = day === "today" ? dayDate : targetDay;
    let loggedAt: string | undefined;
    if (finalDay !== todayStr) {
      const [y, m, d] = finalDay.split("-").map(Number);
      const n = new Date();
      loggedAt = new Date(y, m - 1, d, n.getHours(), n.getMinutes(), n.getSeconds()).toISOString();
    }
    Promise.all(
      meal.items.map((it) =>
        addLog.mutateAsync({
          name: it.name,
          foodId: it.foodId,
          dayDate: finalDay,
          loggedAt,
          mealType,
          grams: it.grams,
          kcal: it.kcal,
          proteinG: it.proteinG,
          carbsG: it.carbsG,
          fatG: it.fatG,
          source: it.foodId ? "myfoods" : "manual",
          kcal100: it.kcal100 ?? undefined,
          protein100: it.protein100 ?? undefined,
          carbs100: it.carbs100 ?? undefined,
          fat100: it.fat100 ?? undefined,
          imageUrl: it.imageUrl ?? undefined,
        })
      )
    )
      .then((created) => {
        onClose();
        toast.success(t("meal_added_toast"), {
          duration: 6000,
          action: {
            label: t("undo"),
            onClick: () => {
              Promise.all(created.map((c) => deleteLog.mutateAsync(c.id))).catch(() =>
                toast.error(t("error_toast"))
              );
            },
          },
        });
      })
      .catch(() => toast.error(t("error_toast")));
  };

  return (
    <SheetShell open={open} onOpenChange={(o) => !o && onClose()} title={t("add_meal_title")}>
      {meal && (
        <div className="flex flex-col gap-4">
          {/* meal summary */}
          <div className="rounded-[18px] bg-secondary/60 p-3 flex items-center gap-3">
            <span className="size-10 rounded-2xl bg-primary/12 text-primary grid place-items-center shrink-0">
              <Check className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold truncate">{meal.name}</p>
              <p className="text-xs text-muted-foreground tabular">
                {nf(meal.items.length)} {t("items_count")} · {nf(kcal)} {t("kcal")}
              </p>
            </div>
          </div>

          {/* target day */}
          <div>
            <span className="text-xs font-semibold text-muted-foreground mb-2 block">{t("target_day")}</span>
            <div className="flex gap-2">
              {(
                [
                  ["today", t("today_log")],
                  ["yesterday", t("yesterday")],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setDay(id)}
                  className={cn(
                    "h-11 px-4 rounded-full text-xs font-bold tabular transition-all active:scale-95",
                    day === id
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-muted-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
              <input
                type="date"
                value={customDate}
                max={todayStr}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setCustomDate(e.target.value);
                  setDay("custom");
                }}
                aria-label={t("target_day")}
                className={cn(
                  "flex-1 h-11 min-w-0 rounded-full px-3 text-xs font-bold tabular bg-secondary text-center focus:outline-none focus:ring-2 focus:ring-primary/40",
                  day === "custom" && "ring-2 ring-primary/60"
                )}
              />
            </div>
          </div>

          {/* meal type */}
          <div>
            <span id="meal-type-label" className="text-xs font-semibold text-muted-foreground mb-2 block">{t("meal")}</span>
            <div
              role="radiogroup"
              aria-labelledby="meal-type-label"
              className="grid grid-cols-4 gap-2"
              onKeyDown={(e) => {
                const idx = MEAL_TYPES.indexOf(mealType);
                if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                  e.preventDefault();
                  const next = MEAL_TYPES[(idx + 1) % MEAL_TYPES.length];
                  setMealType(next);
                } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const prev = MEAL_TYPES[(idx - 1 + MEAL_TYPES.length) % MEAL_TYPES.length];
                  setMealType(prev);
                }
              }}
            >
              {MEAL_TYPES.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mealType === m}
                  tabIndex={mealType === m ? 0 : -1}
                  onClick={() => setMealType(m)}
                  className={cn(
                    "h-11 rounded-[18px] text-xs font-bold transition-all active:scale-95 focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none",
                    mealType === m
                      ? "bg-primary text-primary-foreground shadow-md shadow-primary/25"
                      : "bg-secondary text-muted-foreground"
                  )}
                >
                  {t(m as "breakfast")}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={add}
            disabled={addLog.isPending}
            className="h-14 rounded-full bg-primary text-primary-foreground font-bold text-sm active:scale-[0.97] transition-transform disabled:opacity-60 shadow-lg shadow-primary/25"
          >
            {t("add")}
          </button>
        </div>
      )}
    </SheetShell>
  );
}

/* ================= وجباتي bar (horizontal cards for the Log screen) ================= */

export function MyMealsBar({ onPick }: { onPick: (m: SavedMeal) => void }) {
  const { t, nf } = useI18n();
  const { data: meals, isLoading } = useMeals();
  // null = closed, "new" = create, SavedMeal = edit
  const [editing, setEditing] = useState<SavedMeal | "new" | null>(null);

  if (isLoading) return null;

  return (
    <section aria-label={t("my_meals")} className="flex flex-col gap-2">
      <h2 className="text-sm font-bold px-1">{t("my_meals")}</h2>
      <div className="flex gap-2 overflow-x-auto nutra-scroll pb-1 -mx-1 px-1">
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="shrink-0 w-32 p-3 rounded-[22px] border-2 border-dashed border-primary/35 text-primary flex flex-col items-start justify-between gap-1.5 text-start active:scale-[0.97] transition-transform"
        >
          <span className="size-8 rounded-xl bg-primary/12 grid place-items-center">
            <Plus className="size-4" />
          </span>
          <span className="text-[13px] font-bold">{t("new_meal")}</span>
        </button>
        {(meals ?? []).map((m) => {
          const kcal = m.items.reduce((a, it) => a + it.kcal, 0);
          return (
            <div key={m.id} className="nutra-card relative shrink-0 w-40">
              <button
                type="button"
                onClick={() => onPick(m)}
                aria-label={`${t("add")} ${m.name}`}
                className="w-full h-full p-3 pe-11 flex flex-col items-start gap-1.5 text-start active:scale-[0.97] transition-transform"
              >
                <span className="w-full flex items-center gap-1.5">
                  <span className="size-8 rounded-xl bg-primary/12 text-primary grid place-items-center shrink-0">
                    <BookmarkPlus className="size-4" />
                  </span>
                  <span className="text-[13px] font-bold truncate flex-1">{m.name}</span>
                </span>
                <span className="text-xs text-muted-foreground tabular leading-normal">
                  {nf(m.items.length)} {t("items_count")} · {nf(kcal)} {t("kcal")}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setEditing(m)}
                aria-label={`${t("edit")} ${m.name}`}
                className="absolute top-1.5 end-1.5 size-9 grid place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
              >
                <Pencil className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
      <SavedMealEditorSheet
        key={editing === null ? "closed" : editing === "new" ? "new" : editing.id}
        meal={editing}
        onClose={() => setEditing(null)}
      />
    </section>
  );
}

/* ================= create / edit a saved meal (no day logging involved) ================= */

interface EdItem {
  key: string;
  foodId: string | null;
  name: string;
  imageUrl: string | null;
  grams: number;
  k100: number;
  p100: number;
  c100: number;
  f100: number;
}

const per100 = (stored: number | null, total: number, grams: number) =>
  stored ?? (grams > 0 ? (total / grams) * 100 : 0);
const r1 = (n: number) => Math.round(n * 10) / 10;

function fromSaved(it: SavedMealItem, i: number): EdItem {
  return {
    key: `s${i}-${it.name}`,
    foodId: it.foodId,
    name: it.name,
    imageUrl: it.imageUrl,
    grams: it.grams,
    k100: per100(it.kcal100, it.kcal, it.grams),
    p100: per100(it.protein100, it.proteinG, it.grams),
    c100: per100(it.carbs100, it.carbsG, it.grams),
    f100: per100(it.fat100, it.fatG, it.grams),
  };
}

function toSaved(it: EdItem): SavedMealItem {
  const k = it.grams / 100;
  return {
    foodId: it.foodId,
    name: it.name,
    grams: Math.round(it.grams * 10) / 10,
    kcal: Math.round(it.k100 * k),
    proteinG: r1(it.p100 * k),
    carbsG: r1(it.c100 * k),
    fatG: r1(it.f100 * k),
    kcal100: r1(it.k100),
    protein100: r1(it.p100),
    carbs100: r1(it.c100),
    fat100: r1(it.f100),
    imageUrl: it.imageUrl,
  };
}

export function SavedMealEditorSheet({
  meal,
  onClose,
}: {
  meal: SavedMeal | "new" | null;
  onClose: () => void;
}) {
  const { t, nf } = useI18n();
  const existing = meal && meal !== "new" ? meal : null;
  const [name, setName] = useState(existing?.name ?? "");
  const [items, setItems] = useState<EdItem[]>(() => existing?.items.map(fromSaved) ?? []);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(!existing);
  const [nameError, setNameError] = useState<string | null>(null);

  const createMeal = useCreateMeal();
  const updateMeal = useUpdateMeal();
  const deleteMeal = useDeleteMeal();
  const { data: foods, isLoading } = useFoods("", false, "usage");

  const needle = q.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!foods) return [];
    if (!needle) return foods;
    return foods.filter(
      (f) => f.name.toLowerCase().includes(needle) || (f.brand ?? "").toLowerCase().includes(needle)
    );
  }, [foods, needle]);

  const totals = items.reduce(
    (a, it) => {
      const k = it.grams / 100;
      return { kcal: a.kcal + it.k100 * k, p: a.p + it.p100 * k, c: a.c + it.c100 * k, f: a.f + it.f100 * k };
    },
    { kcal: 0, p: 0, c: 0, f: 0 }
  );

  const addFood = (f: Food) => {
    setItems((xs) => [
      ...xs,
      {
        key: `${f.id}-${Date.now()}`,
        foodId: f.id,
        name: f.name,
        imageUrl: f.imageUrl ?? null,
        grams: Math.round(f.servingSizeG || 100),
        k100: f.kcal100,
        p100: f.protein100,
        c100: f.carbs100,
        f100: f.fat100,
      },
    ]);
    toast.success(t("added_to_meal"), { duration: 1400 });
  };

  const busy = createMeal.isPending || updateMeal.isPending;

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(t("error_meal_name_required"));
      return;
    }
    const valid = items.filter((i) => i.grams > 0);
    if (!valid.length) {
      toast.error(t("meal_needs_items"));
      return;
    }
    const body = { name: trimmed, items: valid.map(toSaved) };
    const done = {
      onSuccess: () => {
        toast.success(t("meal_saved_toast"));
        onClose();
      },
      onError: () => toast.error(t("error_toast")),
    };
    if (existing) updateMeal.mutate({ id: existing.id, ...body }, done);
    else createMeal.mutate(body, done);
  };

  return (
    <SheetShell
      open={meal !== null}
      onOpenChange={(o) => !o && onClose()}
      title={existing ? t("edit_meal") : t("new_meal")}
    >
      <div className="flex flex-col gap-3">
        {/* name */}
        <div>
          <div className="flex items-center gap-2">
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError(null);
              }}
              placeholder={t("meal_name_ph")}
              aria-label={t("meal_name_ph")}
              aria-invalid={!!nameError}
              maxLength={60}
              className={cn(
                "flex-1 min-w-0 h-12 rounded-full bg-secondary px-5 text-base font-semibold focus:outline-none focus:ring-2 focus:ring-primary/40",
                nameError && "ring-2 ring-negative/50"
              )}
            />
            <MicButton hint="food" onText={(txt) => setName((n) => appendText(n, txt).slice(0, 60))} />
          </div>
          {nameError && <p className="text-xs text-negative mt-1 px-4">{nameError}</p>}
        </div>

        {/* items */}
        <div className="rounded-[22px] bg-primary/6 border border-primary/15 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold">
              {t("meal_items")} ({nf(items.length)})
            </span>
            <span className="text-xs font-bold tabular text-primary">
              {nf(Math.round(totals.kcal))} {t("kcal")}
            </span>
          </div>
          {items.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-3">{t("meal_needs_items")}</p>
          ) : (
            <div className="flex flex-col gap-1">
              {items.map((it) => (
                <div key={it.key} className="flex items-center gap-2 bg-card rounded-[16px] p-2">
                  <ProductThumb src={it.imageUrl} name={it.name} className="size-10" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13px] font-semibold truncate">{it.name}</span>
                    <span className="block text-xs text-muted-foreground tabular leading-normal">
                      {nf(Math.round((it.k100 * it.grams) / 100))} {t("kcal")}
                    </span>
                  </span>
                  <NumInput
                    value={it.grams}
                    onChange={(v) =>
                      setItems((xs) =>
                        xs.map((x) => (x.key === it.key ? { ...x, grams: typeof v === "number" ? v : 0 } : x))
                      )
                    }
                    min={0}
                    max={5000}
                    decimals={1}
                    ariaLabel={`${t("quantity")} ${it.name}`}
                    className="w-[72px] h-10 bg-secondary text-center"
                  />
                  <span className="text-xs text-muted-foreground">{t("grams")}</span>
                  <button
                    type="button"
                    aria-label={`${t("delete")} ${it.name}`}
                    onClick={() => setItems((xs) => xs.filter((x) => x.key !== it.key))}
                    className="size-10 grid place-items-center rounded-full text-muted-foreground hover:text-negative hover:bg-negative/10 transition-colors"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {items.length > 0 && (
            <div className="grid grid-cols-3 text-center px-1 text-xs font-semibold text-muted-foreground tabular leading-normal">
              <span>{t("protein")} {nf(totals.p, 1)}{t("grams")}</span>
              <span>{t("carbs")} {nf(totals.c, 1)}{t("grams")}</span>
              <span>{t("fat")} {nf(totals.f, 1)}{t("grams")}</span>
            </div>
          )}
        </div>

        {/* add products */}
        {adding ? (
          <>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute start-4 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t("search_products")}
                  aria-label={t("search_products")}
                  className="w-full h-12 rounded-full bg-secondary ps-11 pe-4 text-base font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <MicButton hint="food" onText={(txt) => setQ(txt.replace(/[.،,!?]+$/g, ""))} />
            </div>
            <div className="max-h-[32vh] overflow-y-auto nutra-scroll flex flex-col gap-1">
              {isLoading ? (
                <p className="py-4 text-center text-xs text-muted-foreground">{t("loading")}</p>
              ) : filtered.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  {foods && foods.length > 0 ? t("no_results") : t("no_foods")}
                </p>
              ) : (
                filtered.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => addFood(f)}
                    className="w-full flex items-center gap-3 p-2 rounded-[16px] hover:bg-secondary/70 active:scale-[0.98] transition-all text-start"
                  >
                    <ProductThumb src={f.imageUrl} name={f.name} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold truncate">{f.name}</span>
                      <span className="block text-xs text-muted-foreground truncate tabular leading-normal">
                        {f.brand ? `${f.brand} · ` : ""}
                        {nf(f.kcal100)} {t("kcal")}/{t("per_100g")}
                      </span>
                    </span>
                    <span className="size-9 shrink-0 grid place-items-center rounded-full bg-primary/12 text-primary">
                      <Plus className="size-4" />
                    </span>
                  </button>
                ))
              )}
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="h-11 rounded-full border-2 border-dashed border-primary/40 text-primary text-sm font-bold flex items-center justify-center gap-2"
          >
            <Plus className="size-4" />
            {t("add_ingredient")}
          </button>
        )}

        {/* actions */}
        <div className="flex gap-2 pt-1">
          {existing && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  type="button"
                  aria-label={t("delete")}
                  className="size-14 rounded-full bg-negative/10 text-negative grid place-items-center active:scale-95 transition-transform shrink-0"
                >
                  <Trash2 className="size-5" />
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent className="rounded-[28px] max-w-sm">
                <AlertDialogHeader>
                  <AlertDialogTitle className="text-start">{t("delete_meal_q")}</AlertDialogTitle>
                  <AlertDialogDescription className="text-start leading-relaxed">
                    {t("delete_meal_desc")}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter className="flex-row gap-2 justify-end mt-2">
                  <AlertDialogCancel className="rounded-full h-11 px-5 font-bold text-xs mt-0">
                    {t("cancel")}
                  </AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() =>
                      deleteMeal.mutate(existing.id, {
                        onSuccess: () => {
                          toast.success(t("deleted_toast"));
                          onClose();
                        },
                        onError: () => toast.error(t("error_toast")),
                      })
                    }
                    className="rounded-full h-11 px-5 font-bold text-xs bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    {t("delete")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="flex-1 h-14 rounded-full bg-primary text-primary-foreground font-bold text-sm active:scale-[0.97] transition-transform disabled:opacity-60 flex items-center justify-center gap-2"
          >
            <Check className="size-5" />
            {t("save")}
          </button>
        </div>
      </div>
    </SheetShell>
  );
}
