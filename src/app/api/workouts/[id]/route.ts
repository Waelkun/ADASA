import { NextRequest } from "next/server";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { jsonError } from "@/lib/server";
import { mapWorkoutFromDb } from "@/lib/mappers";
import { mergeGroups, sanitizeExercises } from "@/lib/exercises";

/** DELETE /api/workouts/:id */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUser();
  if (!user) return jsonError("Unauthorized", 401);

  const { id } = await params;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("workouts")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");

  if (error) {
    console.error("workouts DELETE error:", error);
    return jsonError("Failed to delete", 500);
  }
  if (!data?.length) {
    return jsonError("not found", 404);
  }

  return Response.json({ ok: true });
}

/** PATCH /api/workouts/:id { muscleGroups?, exercises?, durationMin?, note? } */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUser();
  if (!user) return jsonError("Unauthorized", 401);

  const { id } = await params;

  try {
    const b = await req.json();
    const updates: Record<string, any> = {};

    // muscles + exercises are sent together by the sheet — recompute the union
    if (Array.isArray(b.muscleGroups) || Array.isArray(b.exercises)) {
      const exercises = sanitizeExercises(b.exercises);
      const groups = mergeGroups(b.muscleGroups, exercises);
      if (!groups.length) return jsonError("no valid muscle groups", 400);
      updates.muscle_groups = groups;
      if (Array.isArray(b.exercises)) updates.exercises = exercises;
    }
    if (b.durationMin !== undefined) {
      const d = Number(b.durationMin);
      updates.duration_min = Number.isFinite(d) && d > 0 && d < 600 ? Math.round(d) : null;
    }
    if (b.note !== undefined) {
      updates.note =
        typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 300) : null;
    }

    if (!Object.keys(updates).length) return jsonError("nothing to update", 400);

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("workouts")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error || !data) {
      return jsonError("not found", 404);
    }

    return Response.json(mapWorkoutFromDb(data));
  } catch {
    return jsonError("invalid payload", 400);
  }
}
