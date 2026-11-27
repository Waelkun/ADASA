import { NextRequest } from "next/server";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { clampNum, clampNumOrNull, jsonError } from "@/lib/server";
import { mapFoodFromDb } from "@/lib/mappers";

/** PATCH /api/foods/:id — toggle favorite / edit basic fields */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUser();
  if (!user) return jsonError("Unauthorized", 401);

  const { id } = await params;

  try {
    const body = await req.json();
    const supabase = await createClient();

    const updates: Record<string, any> = {};
    if (typeof body.isFavorite === "boolean") {
      updates.is_favorite = body.isFavorite;
    }
    // editable product fields (same caps as POST)
    if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim().slice(0, 80);
    if (body.brand !== undefined) {
      updates.brand = typeof body.brand === "string" && body.brand.trim() ? body.brand.trim().slice(0, 60) : null;
    }
    if (body.servingSizeG !== undefined) updates.serving_size_g = clampNumOrNull(body.servingSizeG);
    if (body.kcal100 != null) updates.kcal100 = clampNum(body.kcal100);
    if (body.protein100 != null) updates.protein100 = clampNum(body.protein100);
    if (body.carbs100 != null) updates.carbs100 = clampNum(body.carbs100);
    if (body.fat100 != null) updates.fat100 = clampNum(body.fat100);

    // replace / remove the product photo (compressed data URL, same cap as POST)
    if (body.imageUrl === null) {
      updates.image_url = null;
    } else if (
      typeof body.imageUrl === "string" &&
      body.imageUrl.startsWith("data:image/") &&
      body.imageUrl.length < 400_000
    ) {
      updates.image_url = body.imageUrl;
    }

    if (!Object.keys(updates).length) return jsonError("nothing to update", 400);

    const { data, error } = await supabase
      .from("foods")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error || !data) {
      return jsonError("not found", 404);
    }

    return Response.json(mapFoodFromDb(data));
  } catch (e) {
    return jsonError("invalid payload", 400);
  }
}

/** DELETE /api/foods/:id */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUser();
  if (!user) return jsonError("Unauthorized", 401);

  const { id } = await params;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("foods")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");

  if (error) {
    console.error("foods DELETE error:", error);
    return jsonError("Failed to delete", 500);
  }
  if (!data?.length) {
    return jsonError("not found", 404);
  }

  return Response.json({ ok: true });
}
