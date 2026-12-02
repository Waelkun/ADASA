import { NextRequest } from "next/server";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { jsonError } from "@/lib/server";
import { mapSavedMealFromDb } from "@/lib/mappers";
import { sanitizeMealItems } from "@/lib/meal-items";

/** DELETE /api/meals/[id] — remove a saved meal */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUser();
  if (!user) return jsonError("Unauthorized", 401);

  const { id } = await params;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("saved_meals")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");

  if (error) {
    console.error("saved_meals DELETE error:", error);
    return jsonError("Failed to delete", 500);
  }
  if (!data?.length) {
    return jsonError("not found", 404);
  }

  return Response.json({ ok: true });
}

/** PATCH /api/meals/[id] { name?, items? } — edit a saved meal */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUser();
  if (!user) return jsonError("Unauthorized", 401);
  const { id } = await params;

  try {
    const b = await req.json();
    const updates: Record<string, unknown> = {};
    if (b?.name !== undefined) {
      const name = typeof b.name === "string" ? b.name.trim().slice(0, 60) : "";
      if (!name) return jsonError("name required", 400);
      updates.name = name;
    }
    if (b?.items !== undefined) {
      const items = sanitizeMealItems(b.items);
      if (!items) return jsonError("items required (1-50)", 400);
      updates.items = items;
    }
    if (!Object.keys(updates).length) return jsonError("nothing to update", 400);

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("saved_meals")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();
    if (error || !data) return jsonError("not found", 404);
    return Response.json(mapSavedMealFromDb(data));
  } catch {
    return jsonError("invalid payload", 400);
  }
}
