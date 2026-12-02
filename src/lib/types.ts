/** Shared domain types for Nutra */

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export type SourceType = "scan" | "manual" | "myfoods";
export type TabId = "today" | "log" | "goals" | "progress" | "workouts" | "settings";

export interface Profile {
  id: number;
  displayName: string;
  sex: string;
  birthYear: number;
  heightCm: number;
  activityLevel: string;
  goalType: string;
  kcalGoal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  waterGoalMl: number;
  goalWeightKg: number | null;
  workoutsPerWeek: number;
  units: string;
  /** null = welcome screen not completed yet (additive, old rows may lack it) */
  onboardingCompleted?: boolean | null;
  /** zigzag day target (Today payload: effective goal) — base is in kcalGoalBase */
  kcalGoalBase?: number;
  /** calorie zigzag plan (additive) — "plan1" | "plan2" | null */
  zigzagPlan?: string | null;
  /** zigzag cycle start day YYYY-MM-DD (additive) */
  zigzagStart?: string | null;
}

export interface Food {
  id: string;
  name: string;
  brand: string | null;
  servingSizeG: number | null;
  kcal100: number;
  protein100: number;
  carbs100: number;
  sugar100: number | null;
  fat100: number;
  satFat100: number | null;
  fiber100: number | null;
  salt100: number | null;
  imageUrl: string | null; // compressed thumbnail (data URL)
  isFavorite: boolean;
}

export interface FoodLog {
  id: string;
  foodId: string | null;
  name: string;
  loggedAt: string; // ISO
  mealType: MealType;
  grams: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  source: SourceType;
  /** client-local YYYY-MM-DD (present in API responses) */
  dayDate?: string;
  /** per-100g values + thumbnail (additive; old entries may lack them) */
  kcal100?: number | null;
  protein100?: number | null;
  carbs100?: number | null;
  fat100?: number | null;
  imageUrl?: string | null;
}

export interface WaterLog {
  id: string;
  loggedAt: string;
  amountMl: number;
}

export interface WeightEntry {
  date: string; // YYYY-MM-DD
  weightKg: number;
  note?: string | null;
}

export interface WorkoutSet {
  reps: number | null;
  kg: number | null;
}

/** one exercise inside a workout day — e.g. «بنش برس» with its sets */
export interface WorkoutExercise {
  name: string;
  muscle: string; // MuscleGroup
  sets: WorkoutSet[];
}

export interface Workout {
  id: string;
  date: string; // YYYY-MM-DD
  muscleGroups: string[];
  exercises: WorkoutExercise[];
  durationMin: number | null;
  note: string | null;
}

/** one item of a saved meal (وجباتي) — a FoodLog snapshot */
export interface SavedMealItem {
  foodId: string | null;
  name: string;
  grams: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  kcal100: number | null;
  protein100: number | null;
  carbs100: number | null;
  fat100: number | null;
  imageUrl: string | null;
}

export interface SavedMeal {
  id: string;
  name: string;
  items: SavedMealItem[];
  createdAt: string;
}

export type MuscleGroup =
  | "chest"
  | "shoulders"
  | "back"
  | "traps"
  | "biceps"
  | "triceps"
  | "forearms"
  | "abs"
  | "lower_back"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves"
  | "cardio"
  | "other"
  // legacy (older entries) — still displayed, no longer offered in the picker
  | "arms"
  | "legs";

/** muscles offered in the picker (legacy "arms"/"legs" excluded) */
export const MUSCLE_GROUPS: MuscleGroup[] = [
  "chest",
  "shoulders",
  "back",
  "traps",
  "biceps",
  "triceps",
  "forearms",
  "abs",
  "lower_back",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "cardio",
  "other",
];

export const LEGACY_GROUPS: MuscleGroup[] = ["arms", "legs"];
export const ALL_GROUPS: MuscleGroup[] = [...MUSCLE_GROUPS, ...LEGACY_GROUPS];

/** picker layout — muscles grouped by body region */
export const MUSCLE_REGIONS: { key: string; groups: MuscleGroup[] }[] = [
  { key: "region_upper", groups: ["chest", "shoulders", "back", "traps"] },
  { key: "region_arms", groups: ["biceps", "triceps", "forearms"] },
  { key: "region_core", groups: ["abs", "lower_back"] },
  { key: "region_legs", groups: ["quads", "hamstrings", "glutes", "calves"] },
  { key: "region_other", groups: ["cardio", "other"] },
];

export const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];

/** Scan result returned by /api/scan (already validated) */
export interface ScanResult {
  product_name: string;
  brand: string | null;
  serving_size_g: number | null;
  servings_per_container: number | null;
  /** AI estimate of total visible food weight (prepared meals / trusted hints) */
  estimated_weight_g: number | null;
  per_100g: {
    kcal: number;
    protein_g: number;
    carbs_g: number;
    sugar_g: number | null;
    fat_g: number;
    sat_fat_g: number | null;
    fiber_g: number | null;
    salt_g: number | null;
  };
  per_serving: ScanResult["per_100g"] | null;
  confidence: number;
  notes: string | null;
  sanity_ok: boolean;
  source?: "ai" | "demo";
}

/** /api/estimate — AI calorie estimate of a whole meal (photo and/or description) */
export interface MealEstimateItem {
  name: string;
  grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}
export interface MealEstimate {
  dish_name: string;
  items: MealEstimateItem[];
  total_weight_g: number;
  totals: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  per_100g: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  /** what the AI fixed in the user's description (Arabic sentences) */
  corrections: string[];
  confidence: number;
  notes: string | null;
}

/** /api/voice-log — one parsed item from "I ate 4 slices of toast…" */
export interface VoiceLogItem {
  /** words from the user's sentence this item came from */
  spoken: string;
  quantity: number;
  unit: "piece" | "gram" | "serving" | "ml";
  /** resolved grams for the chosen food */
  grams: number;
  /** id of the matched food in My foods, or null (AI estimate) */
  foodId: string | null;
  /** how the match was made: exact = unique / named clearly, guess = picked best of several */
  matchKind: "exact" | "guess" | "none";
  /** other My-foods ids that could fit (asked when matchKind = guess) */
  candidateIds: string[];
  /** generic per-100g values when nothing in My foods matches */
  estimate: { name: string; kcal100: number; protein100: number; carbs100: number; fat100: number; gramsPerPiece: number | null } | null;
  /** grams per piece the AI assumed when the food has no serving size */
  gramsPerPiece: number | null;
  question: string | null;
}
export interface VoiceLogResult {
  transcript: string;
  items: VoiceLogItem[];
  /** My-foods rows referenced by the items (matches + candidates) */
  foods: Food[];
  mealType: MealType | null;
}

/** Aggregated today payload */
export interface TodayPayload {
  profile: Profile;
  logs: FoodLog[];
  totals: { kcal: number; protein: number; carbs: number; fat: number };
  waterToday: { total: number; entries: WaterLog[] };
  weightToday: WeightEntry | null;
  workoutToday: Workout | null;
  streak: number;
}

/** food awaiting confirmation (from scan / my-foods / manual) */
export interface PendingFood {
  id?: string;
  name: string;
  brand?: string | null;
  servingSizeG?: number | null;
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
  source: "myfoods" | "scan" | "manual";
  confidence?: number;
  sanityOk?: boolean;
  notes?: string | null;
  sugar100?: number | null;
  satFat100?: number | null;
  fiber100?: number | null;
  salt100?: number | null;
  /** compressed thumbnail kept with the scan */
  imageUrl?: string | null;
  /** AI-estimated total weight in grams (meal photos) */
  estimatedWeightG?: number | null;
  /** meal-estimate breakdown + what the AI corrected (estimate flow only) */
  mealItems?: MealEstimateItem[];
  corrections?: string[];
  /** full (compressed) original photo — lets the user re-position the round thumbnail */
  sourceImage?: string | null;
}
