/** Pure helpers for /api/scan — kept dependency-free so they can be unit tested. */

/** strip markdown code fences and extract outermost JSON object with robust sanitization */
export function extractJson(text: string): string | null {
  let t = text.trim();
  // Strip reasoning/think tags if present
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  let jsonStr = t.slice(start, end + 1);

  // 1. If model outputs fractions like "kcal": 1056/250, take the second number (kcal)
  jsonStr = jsonStr.replace(/:\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g, ": $2");
  // 2. Fix European decimals like 4,0 -> 4.0
  jsonStr = jsonStr.replace(/:\s*(\d+),(\d+)/g, ": $1.$2");
  // 3. Remove trailing commas before closing braces/brackets
  jsonStr = jsonStr.replace(/,(\s*[}\]])/g, "$1");

  return jsonStr;
}

export interface NutrientsLike {
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  [key: string]: unknown;
}

/** Fix common kcal issues in place (model returned kJ instead of kcal, or kcal missing) */
export function fixNutrientsKcal(nutrients: NutrientsLike | null | undefined): void {
  if (!nutrients) return;
  const p = nutrients.protein_g ?? 0;
  const c = nutrients.carbs_g ?? 0;
  const f = nutrients.fat_g ?? 0;
  const derived = 4 * p + 4 * c + 9 * f;

  if (nutrients.kcal != null && nutrients.kcal !== 0 && derived > 15) {
    // kcal ≈ derived × 4.184 means the model read kJ instead of kcal
    const ratio = nutrients.kcal / derived;
    if (ratio >= 3.2 && ratio <= 5.2) {
      nutrients.kcal = Math.round(nutrients.kcal / 4.184);
    }
  } else if ((nutrients.kcal == null || nutrients.kcal === 0) && derived > 15) {
    nutrients.kcal = Math.round(derived);
  }
}

/** Escape a user search term for a PostgREST `ilike` inside an `.or()` filter. */
export function sanitizeSearchTerm(q: string): string {
  // , ( ) separate/group PostgREST filters; % _ * are LIKE wildcards; \ escapes
  return q.replace(/[,()%_*\\"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}
