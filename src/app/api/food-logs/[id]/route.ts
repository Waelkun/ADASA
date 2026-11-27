import { NextRequest } from "next/server";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { clampNum, clampNumOrNull, jsonError } from "@/lib/server";
import { mapFoodLogFromDb } from "@/lib/mappers";

/** PATCH /api/food-logs/:id — edit grams and values */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUser();
  if (!user) return jsonError("Unauthorized", 401);

  const { id } = await params;

  try {
    const b = await req.json();

    const supabase = await createClient();

    const updates: Record<string, any> = {};
    if (typeof b.name === "string" && b.name.trim()) updates.name = b.name.trim().slice(0, 80);
    if (["breakfast", "lunch", "dinner", "snack"].includes(b.mealType)) updates.meal_type = b.mealType;
    if (b.grams != null) updates.grams = clampNum(b.grams);
    if (b.kcal != null) updates.kcal = clampNum(b.kcal);
    if (b.proteinG != null) updates.protein_g = clampNum(b.proteinG);
    if (b.carbsG != null) updates.carbs_g = clampNum(b.carbsG);
    if (b.fatG != null) updates.fat_g = clampNum(b.fatG);

    if (b.kcal100 !== undefined) updates.kcal100 = clampNumOrNull(b.kcal100);
    if (b.protein100 !== undefined) updates.protein100 = clampNumOrNull(b.protein100);
    if (b.carbs100 !== undefined) updates.carbs100 = clampNumOrNull(b.carbs100);
    if (b.fat100 !== undefined) updates.fat100 = clampNumOrNull(b.fat100);

    if (!Object.keys(updates).length) return jsonError("nothing to update", 400);

    const { data, error } = await supabase
      .from("food_logs")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error || !data) {
      return jsonError("not found", 404);
    }

    return Response.json(mapFoodLogFromDb(data));
  } catch (e) {
    console.error("food-logs PATCH error:", e);
    return jsonError("invalid payload", 400);
  }
}

/** DELETE /api/food-logs/:id */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUser();
  if (!user) return jsonError("Unauthorized", 401);

  const { id } = await params;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("food_logs")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");

  if (error) {
    console.error("food_logs DELETE error:", error);
    return jsonError("Failed to delete", 500);
  }
  if (!data?.length) {
    return jsonError("not found", 404);
  }

  return Response.json({ ok: true });
}
