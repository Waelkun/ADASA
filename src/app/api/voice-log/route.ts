import { NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { extractJson } from "@/lib/scan-parse";
import { mapFoodFromDb } from "@/lib/mappers";
import {
  dailyLimit,
  geminiJson,
  getGeminiKey,
  getGroqKey,
  groqJson,
  groqTranscribe,
  parseDataUrl,
  reserveAiCall,
  resolveQuotaDay,
} from "@/lib/ai-server";
import type { Food, MealType, VoiceLogItem, VoiceLogResult } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const AUDIO_RE = /^data:audio\/[a-zA-Z0-9.+-]+(;[^,]*)?;base64,/i;
const MAX_AUDIO_CHARS = 3_000_000; // ~2.2 MB of audio ≈ 2+ minutes of opus

const num = z.coerce.number().finite().min(0);

const itemSchema = z.object({
  spoken: z.string().catch(""),
  quantity: num.catch(1),
  unit: z.enum(["piece", "gram", "serving", "ml"]).catch("piece"),
  match: z.string().nullable().catch(null),
  match_kind: z.enum(["exact", "guess", "none"]).catch("none"),
  candidates: z.array(z.string()).catch([]),
  grams_per_piece: num.nullable().catch(null),
  estimate: z
    .object({
      name: z.string().catch(""),
      kcal100: num.catch(0),
      protein100: num.catch(0),
      carbs100: num.catch(0),
      fat100: num.catch(0),
    })
    .nullable()
    .catch(null),
  question: z.string().nullable().catch(null),
});
const parseSchema = z.object({
  meal_type: z.enum(["breakfast", "lunch", "dinner", "snack"]).nullable().catch(null),
  items: z.array(itemSchema).catch([]),
});

const SYSTEM = `You turn what a user says they ate (Arabic — any dialect, often Levantine/Gulf — or English, possibly mixed) into food-log items, matching each to the user's OWN saved products ("My foods") whenever possible.

My foods are given as lines: KEY | name | brand | kcal per 100g | label serving grams | times logged.
Product names are often brand/German/English names: understand their meaning (e.g. "Vollkorn"/"whole wheat"/"brown" = أسمر, "Toastbrot" = توست, "Hähnchen" = دجاج, "Skyr"/"Joghurt" = لبن/زبادي).

For each food the user mentions:
- quantity + unit: "piece" (حبة/قطعة/شريحة/رغيف/بيضة), "gram" (غرام/جرام/g), "ml", or "serving" (حصة/صحن/كوب when no grams). Arabic number words → digits (أربع = 4, نص = 0.5, ربع = 0.25). No quantity → 1 piece/serving.
- match: the KEY of the matching product.
  * "exact": only one product fits, OR the user's words clearly single one out (e.g. "توست أسمر" and exactly one toast is whole-wheat/brown).
  * "guess": several products fit and nothing distinguishes them — pick the most likely (prefer the one logged most often) and list ALL fitting KEYs in "candidates" (including the picked one), and set "question" to a short Arabic question like "أي نوع توست تقصد؟".
  * "none": nothing in My foods fits → match null and fill "estimate" with a generic Arabic name and typical per-100g values (kcal100, protein100, carbs100, fat100).
- grams_per_piece: realistic grams of ONE piece of that exact product (one toast slice ≈ 25-30 g, one egg ≈ 55 g, one pita ≈ 70 g). Use the product's label serving and name to judge (a 50 g serving may be 2 slices). null when unit is gram/ml.
- spoken: the user's words for this item.
- question: null unless match_kind is "guess" (or the quantity is truly unclear).
Also infer meal_type from words like فطور/غدا/عشا/سناك, else null.

Return ONLY raw JSON: {"meal_type": "breakfast"|"lunch"|"dinner"|"snack"|null, "items": [{"spoken": string, "quantity": number, "unit": "piece"|"gram"|"serving"|"ml", "match": string|null, "match_kind": "exact"|"guess"|"none", "candidates": [string], "grams_per_piece": number|null, "estimate": {"name": string, "kcal100": number, "protein100": number, "carbs100": number, "fat100": number}|null, "question": string|null}]}`;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return Response.json({ error: "unauthorized", message: "يجب تسجيل الدخول." }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    let text: string = typeof body?.text === "string" ? body.text.trim().slice(0, 600) : "";
    const audioUrl: string | null =
      typeof body?.audio === "string" && AUDIO_RE.test(body.audio) ? body.audio : null;

    if (!text && !audioUrl) {
      return Response.json({ error: "empty", message: "قل أو اكتب ماذا أكلت." }, { status: 400 });
    }
    if (audioUrl && audioUrl.length > MAX_AUDIO_CHARS) {
      return Response.json({ error: "payload_too_large", message: "التسجيل طويل جداً." }, { status: 413 });
    }

    const limit = dailyLimit();
    if (!(await reserveAiCall(supabase, user.id, resolveQuotaDay(body?.dayDate), limit))) {
      return Response.json(
        { error: "daily_limit_exceeded", message: `وصلت للحد اليومي لعمليات الذكاء الاصطناعي (${limit}).` },
        { status: 429 }
      );
    }

    // 1. speech → text
    if (!text && audioUrl) {
      const audio = parseDataUrl(audioUrl);
      if (!audio) return Response.json({ error: "bad_audio", message: "تسجيل غير صالح." }, { status: 400 });
      try {
        if (getGroqKey()) text = await groqTranscribe(audio);
      } catch (e) {
        console.warn("[voice-log] Groq STT failed:", (e as Error)?.message);
      }
      if (!text && getGeminiKey()) {
        try {
          const raw = await geminiJson(
            'Transcribe this voice note exactly as spoken (Arabic dialect or English). Return {"text": string}.',
            [audio],
            30_000
          );
          text = String(JSON.parse(extractJson(raw) ?? "{}")?.text ?? "").trim();
        } catch (e) {
          console.warn("[voice-log] Gemini STT failed:", (e as Error)?.message);
        }
      }
      if (!text) {
        return Response.json(
          { error: "stt_failed", message: "ما قدرت أفهم التسجيل. جرّب مرة ثانية أو اكتب." },
          { status: 422 }
        );
      }
    }

    // 2. the user's foods + how often each is logged (to break ties)
    const [foodsRes, logsRes] = await Promise.all([
      supabase.from("foods").select("*").eq("user_id", user.id).limit(400),
      supabase
        .from("food_logs")
        .select("food_id")
        .eq("user_id", user.id)
        .not("food_id", "is", null)
        .order("logged_at", { ascending: false })
        .limit(1000),
    ]);
    const foods: Food[] = (foodsRes.data ?? []).map(mapFoodFromDb);
    const uses = new Map<string, number>();
    for (const l of logsRes.data ?? []) if (l.food_id) uses.set(l.food_id, (uses.get(l.food_id) ?? 0) + 1);

    const keyToFood = new Map<string, Food>();
    const lines = foods.map((f, i) => {
      const key = `F${i + 1}`;
      keyToFood.set(key, f);
      const clean = (s: string | null) => (s ?? "").replace(/[|\n]/g, " ").slice(0, 60);
      return `${key} | ${clean(f.name)} | ${clean(f.brand)} | ${Math.round(f.kcal100)} | ${f.servingSizeG ?? "-"} | ${uses.get(f.id) ?? 0}`;
    });

    const userMsg = `MY FOODS:\n${lines.length ? lines.join("\n") : "(none saved yet)"}\n\nUSER SAID: """${text}"""`;

    // 3. parse + match
    let raw: string | null = null;
    if (getGroqKey()) {
      try {
        raw = await groqJson(SYSTEM, userMsg);
      } catch (e) {
        console.warn("[voice-log] Groq parse failed:", (e as Error)?.message);
      }
    }
    if (!raw && getGeminiKey()) {
      try {
        raw = await geminiJson(`${SYSTEM}\n\n${userMsg}`);
      } catch (e) {
        console.warn("[voice-log] Gemini parse failed:", (e as Error)?.message);
      }
    }
    if (!raw) {
      return Response.json(
        { error: "ai_failed", message: "تعذّر الوصول لخدمة الذكاء الاصطناعي.", transcript: text },
        { status: 502 }
      );
    }

    let parsed: unknown = null;
    try {
      parsed = JSON.parse(extractJson(raw) ?? "null");
    } catch {
      parsed = null;
    }
    const check = parseSchema.safeParse(parsed);
    if (!check.success || !check.data.items.length) {
      return Response.json(
        { error: "no_food", message: "ما لقيت أكل بالكلام. جرّب مثلاً: «أكلت ٤ قطع توست وبيضتين».", transcript: text },
        { status: 422 }
      );
    }

    const used = new Set<string>();
    const items: VoiceLogItem[] = check.data.items.slice(0, 15).map((it) => {
      const food = it.match ? keyToFood.get(it.match) ?? null : null;
      const candidates = it.candidates
        .map((k) => keyToFood.get(k))
        .filter((f): f is Food => !!f)
        .map((f) => f.id);
      if (food && !candidates.includes(food.id) && candidates.length) candidates.unshift(food.id);
      const qty = Math.min(Math.max(it.quantity || 1, 0.1), 100);
      const gpp = it.grams_per_piece && it.grams_per_piece > 0 ? Math.min(it.grams_per_piece, 2000) : null;

      let grams: number;
      if (it.unit === "gram" || it.unit === "ml") grams = qty;
      else if (it.unit === "serving") grams = qty * (food?.servingSizeG || gpp || 100);
      else grams = qty * (gpp || food?.servingSizeG || 100);

      // several fitting products and the user didn't single one out → ask
      const matchKind: VoiceLogItem["matchKind"] = !food
        ? "none"
        : candidates.length > 1 && it.match_kind !== "exact"
          ? "guess"
          : "exact";
      if (food) used.add(food.id);
      candidates.forEach((id) => used.add(id));

      return {
        spoken: it.spoken.slice(0, 80),
        quantity: qty,
        unit: it.unit,
        grams: Math.round(Math.min(grams, 5000)),
        foodId: food?.id ?? null,
        matchKind,
        candidateIds: matchKind === "guess" ? candidates : [],
        gramsPerPiece: gpp,
        estimate:
          !food && it.estimate
            ? {
                name: it.estimate.name.slice(0, 60) || it.spoken.slice(0, 60),
                kcal100: Math.min(it.estimate.kcal100, 900),
                protein100: Math.min(it.estimate.protein100, 100),
                carbs100: Math.min(it.estimate.carbs100, 100),
                fat100: Math.min(it.estimate.fat100, 100),
                gramsPerPiece: gpp,
              }
            : null,
        question: matchKind === "guess" ? it.question : null,
      };
    });

    const result: VoiceLogResult = {
      transcript: text,
      items: items.filter((i) => i.foodId || i.estimate),
      foods: foods.filter((f) => used.has(f.id)),
      mealType: (check.data.meal_type as MealType | null) ?? null,
    };
    if (!result.items.length) {
      return Response.json(
        { error: "no_food", message: "ما لقيت أكل بالكلام. جرّب مثلاً: «أكلت ٤ قطع توست وبيضتين».", transcript: text },
        { status: 422 }
      );
    }
    return Response.json(result);
  } catch (err) {
    console.error("Fatal /api/voice-log error:", err);
    return Response.json({ error: "server_error", message: "حدث خطأ غير متوقع." }, { status: 500 });
  }
}
