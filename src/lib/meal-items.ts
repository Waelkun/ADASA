/** server-side: clamp a client saved-meal items[] to the stored snapshot shape */
import { clampNum, clampNumOrNull } from "@/lib/server";
import type { SavedMealItem } from "@/lib/types";

export function sanitizeMealItems(raw: unknown): SavedMealItem[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) return null;
  const imgOk = (v: unknown): v is string =>
    typeof v === "string" && v.startsWith("data:image/") && v.length < 400_000;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  return raw.map((it: Record<string, unknown>) => ({
    foodId: typeof it?.foodId === "string" && it.foodId ? it.foodId : null,
    name: str(it?.name, 80) || "—",
    grams: clampNum(it?.grams),
    kcal: clampNum(it?.kcal),
    proteinG: clampNum(it?.proteinG),
    carbsG: clampNum(it?.carbsG),
    fatG: clampNum(it?.fatG),
    kcal100: clampNumOrNull(it?.kcal100),
    protein100: clampNumOrNull(it?.protein100),
    carbs100: clampNumOrNull(it?.carbs100),
    fat100: clampNumOrNull(it?.fat100),
    imageUrl: imgOk(it?.imageUrl) ? it.imageUrl : null,
  }));
}
