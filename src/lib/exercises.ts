/** Built-in exercise library (Arabic-first) + shared workout payload sanitizing.
 *  Pure module — safe on client and server. */
import { ALL_GROUPS, type MuscleGroup, type WorkoutExercise } from "./types.ts";

export interface LibraryExercise {
  ar: string;
  en: string;
  muscle: MuscleGroup;
}

export const EXERCISE_LIBRARY: LibraryExercise[] = [
  // chest
  { ar: "بنش برس بالبار", en: "Barbell bench press", muscle: "chest" },
  { ar: "بنش برس بالدمبل", en: "Dumbbell bench press", muscle: "chest" },
  { ar: "بنش عالي (مائل)", en: "Incline bench press", muscle: "chest" },
  { ar: "بنش عالي بالدمبل", en: "Incline dumbbell press", muscle: "chest" },
  { ar: "بنش نازل", en: "Decline bench press", muscle: "chest" },
  { ar: "تفتيح دمبل", en: "Dumbbell fly", muscle: "chest" },
  { ar: "كيبل كروس", en: "Cable crossover", muscle: "chest" },
  { ar: "جهاز الصدر (بيك دك)", en: "Pec deck", muscle: "chest" },
  { ar: "جهاز ضغط الصدر", en: "Machine chest press", muscle: "chest" },
  { ar: "ضغط (بوش أب)", en: "Push-up", muscle: "chest" },
  { ar: "متوازي للصدر", en: "Chest dips", muscle: "chest" },
  // shoulders
  { ar: "ضغط أكتاف بالبار", en: "Overhead press", muscle: "shoulders" },
  { ar: "ضغط أكتاف بالدمبل", en: "Dumbbell shoulder press", muscle: "shoulders" },
  { ar: "أرنولد برس", en: "Arnold press", muscle: "shoulders" },
  { ar: "رفرفة جانبي", en: "Lateral raise", muscle: "shoulders" },
  { ar: "رفرفة أمامي", en: "Front raise", muscle: "shoulders" },
  { ar: "رفرفة خلفي", en: "Rear delt fly", muscle: "shoulders" },
  { ar: "فيس بول", en: "Face pull", muscle: "shoulders" },
  { ar: "جهاز أكتاف", en: "Machine shoulder press", muscle: "shoulders" },
  // back
  { ar: "عقلة", en: "Pull-up", muscle: "back" },
  { ar: "سحب أمامي (لات بول داون)", en: "Lat pulldown", muscle: "back" },
  { ar: "سحب أرضي (سيتد رو)", en: "Seated cable row", muscle: "back" },
  { ar: "تجديف بالبار", en: "Barbell row", muscle: "back" },
  { ar: "تجديف بالدمبل", en: "Dumbbell row", muscle: "back" },
  { ar: "تي بار رو", en: "T-bar row", muscle: "back" },
  { ar: "بول أوفر", en: "Straight-arm pulldown", muscle: "back" },
  { ar: "جهاز تجديف", en: "Machine row", muscle: "back" },
  // traps
  { ar: "شراغ بالدمبل", en: "Dumbbell shrug", muscle: "traps" },
  { ar: "شراغ بالبار", en: "Barbell shrug", muscle: "traps" },
  { ar: "سحب عمودي (أبرايت رو)", en: "Upright row", muscle: "traps" },
  // biceps
  { ar: "باي بالبار", en: "Barbell curl", muscle: "biceps" },
  { ar: "باي بالدمبل", en: "Dumbbell curl", muscle: "biceps" },
  { ar: "باي هامر", en: "Hammer curl", muscle: "biceps" },
  { ar: "باي مركّز", en: "Concentration curl", muscle: "biceps" },
  { ar: "باي على الكرسي (بريتشر)", en: "Preacher curl", muscle: "biceps" },
  { ar: "باي بالكيبل", en: "Cable curl", muscle: "biceps" },
  { ar: "باي بالبار المتعرج (EZ)", en: "EZ-bar curl", muscle: "biceps" },
  // triceps
  { ar: "تراي بالكيبل (بوش داون)", en: "Triceps pushdown", muscle: "triceps" },
  { ar: "تراي بالحبل", en: "Rope pushdown", muscle: "triceps" },
  { ar: "تراي فرنسي", en: "Skull crusher", muscle: "triceps" },
  { ar: "تراي خلف الرأس", en: "Overhead triceps extension", muscle: "triceps" },
  { ar: "تراي كيك باك", en: "Triceps kickback", muscle: "triceps" },
  { ar: "متوازي للتراي", en: "Triceps dips", muscle: "triceps" },
  { ar: "بنش ضيق", en: "Close-grip bench press", muscle: "triceps" },
  // forearms
  { ar: "سواعد (ريست كيرل)", en: "Wrist curl", muscle: "forearms" },
  { ar: "سواعد عكسي", en: "Reverse wrist curl", muscle: "forearms" },
  { ar: "مشي المزارع", en: "Farmer's walk", muscle: "forearms" },
  // abs
  { ar: "كرانش", en: "Crunch", muscle: "abs" },
  { ar: "بلانك", en: "Plank", muscle: "abs" },
  { ar: "رفع أرجل معلّق", en: "Hanging leg raise", muscle: "abs" },
  { ar: "رفع أرجل على الأرض", en: "Lying leg raise", muscle: "abs" },
  { ar: "روسيان تويست", en: "Russian twist", muscle: "abs" },
  { ar: "كرانش بالكيبل", en: "Cable crunch", muscle: "abs" },
  { ar: "عجلة البطن", en: "Ab wheel rollout", muscle: "abs" },
  // lower back
  { ar: "ديدلفت", en: "Deadlift", muscle: "lower_back" },
  { ar: "ظهر سفلي (هايبر إكستنشن)", en: "Back extension", muscle: "lower_back" },
  { ar: "جود مورنينغ", en: "Good morning", muscle: "lower_back" },
  // quads
  { ar: "سكوات بالبار", en: "Barbell squat", muscle: "quads" },
  { ar: "سكوات أمامي", en: "Front squat", muscle: "quads" },
  { ar: "سكوات بالدمبل (غوبلت)", en: "Goblet squat", muscle: "quads" },
  { ar: "هاك سكوات", en: "Hack squat", muscle: "quads" },
  { ar: "مكبس الأرجل (ليغ برس)", en: "Leg press", muscle: "quads" },
  { ar: "رفرفة أمامي للأرجل (ليغ إكستنشن)", en: "Leg extension", muscle: "quads" },
  { ar: "طعنات (لانجز)", en: "Lunges", muscle: "quads" },
  { ar: "سكوات بلغاري", en: "Bulgarian split squat", muscle: "quads" },
  // hamstrings
  { ar: "ديدلفت روماني", en: "Romanian deadlift", muscle: "hamstrings" },
  { ar: "رفرفة خلفي للأرجل نائم", en: "Lying leg curl", muscle: "hamstrings" },
  { ar: "رفرفة خلفي للأرجل جالس", en: "Seated leg curl", muscle: "hamstrings" },
  // glutes
  { ar: "هيب ثرست", en: "Hip thrust", muscle: "glutes" },
  { ar: "جسر الأرداف", en: "Glute bridge", muscle: "glutes" },
  { ar: "ركلة خلفية بالكيبل", en: "Cable kickback", muscle: "glutes" },
  { ar: "جهاز تبعيد الأرجل", en: "Hip abduction machine", muscle: "glutes" },
  // calves
  { ar: "سمانة واقف", en: "Standing calf raise", muscle: "calves" },
  { ar: "سمانة جالس", en: "Seated calf raise", muscle: "calves" },
  // cardio
  { ar: "مشي على السير", en: "Treadmill walk", muscle: "cardio" },
  { ar: "جري", en: "Running", muscle: "cardio" },
  { ar: "دراجة ثابتة", en: "Stationary bike", muscle: "cardio" },
  { ar: "إليبتيكال", en: "Elliptical", muscle: "cardio" },
  { ar: "درج (ستير ماستر)", en: "Stair climber", muscle: "cardio" },
  { ar: "حبل القفز", en: "Jump rope", muscle: "cardio" },
  { ar: "سباحة", en: "Swimming", muscle: "cardio" },
  { ar: "تجديف (جهاز)", en: "Rowing machine", muscle: "cardio" },
];

/** normalize Arabic/English for loose search (hamza/ya/ta-marbuta folding) */
export function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

const GROUP_SET = new Set<string>(ALL_GROUPS);
export const isMuscle = (g: unknown): g is MuscleGroup => typeof g === "string" && GROUP_SET.has(g);

const numOrNull = (v: unknown, max: number): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return Math.round(n * 100) / 100;
};

/** server-side: clamp a client exercises[] to a safe shape (≤30 exercises, ≤20 sets each) */
export function sanitizeExercises(raw: unknown): WorkoutExercise[] {
  if (!Array.isArray(raw)) return [];
  const out: WorkoutExercise[] = [];
  for (const e of raw.slice(0, 30)) {
    if (!e || typeof e !== "object") continue;
    const r = e as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 60) : "";
    if (!name) continue;
    const muscle = isMuscle(r.muscle) ? r.muscle : "other";
    const sets = (Array.isArray(r.sets) ? r.sets : [])
      .slice(0, 20)
      .map((s) => {
        const ss = (s ?? {}) as Record<string, unknown>;
        return { reps: numOrNull(ss.reps, 1000), kg: numOrNull(ss.kg, 1000) };
      })
      .filter((s) => s.reps != null || s.kg != null);
    out.push({ name, muscle, sets });
  }
  return out;
}

/** muscles = picked muscles ∪ muscles of the exercises, valid only, de-duplicated */
export function mergeGroups(groups: unknown, exercises: WorkoutExercise[]): string[] {
  const picked = Array.isArray(groups) ? groups.filter(isMuscle) : [];
  return [...new Set<string>([...picked, ...exercises.map((e) => e.muscle)])];
}
