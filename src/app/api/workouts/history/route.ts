import { createClient, getAuthUser } from "@/lib/supabase/server";
import { jsonError } from "@/lib/server";
import type { WorkoutSet } from "@/lib/types";

/** GET /api/workouts/history — the user's own exercises (most recent first),
 *  each with its muscle, how often it was done and the sets from last time. */
export async function GET() {
  const user = await getAuthUser();
  if (!user) return jsonError("Unauthorized", 401);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workouts")
    .select("date, exercises")
    .eq("user_id", user.id)
    .order("date", { ascending: false })
    .limit(400);

  if (error) {
    console.error("workouts history error:", error);
    return jsonError("Failed to fetch", 500);
  }

  const map = new Map<
    string,
    { name: string; muscle: string; count: number; lastDate: string; lastSets: WorkoutSet[] }
  >();
  for (const row of data || []) {
    const list = Array.isArray(row.exercises) ? row.exercises : [];
    for (const e of list) {
      if (!e || typeof e.name !== "string") continue;
      const key = e.name.trim().toLowerCase();
      const hit = map.get(key);
      if (hit) hit.count++;
      else
        map.set(key, {
          name: e.name,
          muscle: typeof e.muscle === "string" ? e.muscle : "other",
          count: 1,
          lastDate: String(row.date),
          lastSets: Array.isArray(e.sets) ? e.sets : [],
        });
    }
  }

  return Response.json([...map.values()]);
}
