import { NextRequest } from "next/server";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { jsonError } from "@/lib/server";
import { sanitizeMealItems } from "@/lib/meal-items";
import { mapSavedMealFromDb } from "@/lib/mappers";

/**
 * GET /api/meals — saved meals ("وجباتي"), newest first
 * POST /api/meals — save a meal snapshot {name, items[]}
 */
export async function GET() {
  const user = await getAuthUser();
  if (!user) return jsonError("Unauthorized", 401);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_meals")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("meals GET error:", error);
    return jsonError("Failed to fetch meals", 500);
  }

  return Response.json((data || []).map(mapSavedMealFromDb));
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser();
  if (!user) return jsonError("Unauthorized", 401);

  try {
    const b = await req.json();
    const name = typeof b?.name === "string" && b.name.trim() ? b.name.trim().slice(0, 60) : "";
    if (!name) return jsonError("name required", 400);
    const items = sanitizeMealItems(b?.items);
    if (!items) return jsonError("items required (1-50)", 400);

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("saved_meals")
      .insert({
        user_id: user.id,
        name,
        items,
      })
      .select()
      .single();

    if (error || !data) {
      console.error("meals POST error:", error);
      return jsonError("Failed to save meal", 500);
    }

    return Response.json(mapSavedMealFromDb(data), { status: 201 });
  } catch (e) {
    console.error("meals POST error:", e);
    return jsonError("invalid payload", 400);
  }
}
