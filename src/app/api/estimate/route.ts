import { NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { extractJson } from "@/lib/scan-parse";
import {
  dailyLimit,
  geminiJson,
  getGeminiKey,
  getGroqKey,
  groqJson,
  parseDataUrl,
  reserveAiCall,
  resolveQuotaDay,
} from "@/lib/ai-server";
import type { MealEstimate } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const num = z.coerce.number().finite().min(0).catch(0);

const itemSchema = z.object({
  name: z.string().catch(""),
  grams: num,
  kcal: num,
  protein_g: num,
  carbs_g: num,
  fat_g: num,
});

const estimateSchema = z.object({
  dish_name: z.string().catch(""),
  items: z.array(itemSchema).catch([]),
  corrections: z.array(z.string()).catch([]),
  confidence: z.coerce.number().min(0).max(1).catch(0.6),
  notes: z.string().nullable().catch(null),
});

const MAX_IMAGE_CHARS = 700_000;
const IMG_RE = /^data:image\/(jpe?g|png|webp|heic|heif);base64,/i;

const PROMPT = `You are a meticulous dietitian estimating the calories of a meal the user ate (often at a restaurant with no nutrition info).
Input: a photo of the meal, a free-text description in Arabic (any dialect) or English, or both.

Rules:
- Break the meal into its components (e.g. Kabsa → rice, chicken, oil/ghee, nuts, sauce). Include hidden fats (cooking oil, butter, ghee) realistically for restaurant cooking.
- The user's description is TRUSTED for what was eaten and quantities ("نص دجاجة", "300 غرام رز مطبوخ", "رغيف", "4 قطع").
  Convert household units to grams (half chicken with bone ≈ 450-550 g raw weight → edible cooked meat ≈ 250-300 g; one Arabic pita ≈ 60-90 g; etc.) and state the grams of EDIBLE food.
- BUT if a stated quantity is physically implausible or clearly mistaken (e.g. "300 g of rice" when the photo shows a huge platter, raw vs cooked confusion, "1 kg of chicken breast" for one person, kJ instead of kcal), still produce your best realistic estimate, and add a short Arabic sentence to "corrections" explaining what you adjusted and why. If nothing needed correcting, return an empty array.
- With only a photo, estimate portion sizes from visual cues (plate ≈ 26 cm, spoon, hand).
- Per item: grams, kcal, protein_g, carbs_g, fat_g for THAT item's grams (not per 100 g). kcal must agree with 4*protein + 4*carbs + 9*fat within ~10%.
- "dish_name": short Arabic name for the whole meal (e.g. "كبسة دجاج"). Item names in Arabic.
- "confidence": 0..1 — lower when only a photo is given or portions are unclear.
- "notes": one short Arabic tip or null.

Return ONLY raw JSON:
{"dish_name": string, "items": [{"name": string, "grams": number, "kcal": number, "protein_g": number, "carbs_g": number, "fat_g": number}], "corrections": [string], "confidence": number, "notes": string|null}`;

const r1 = (n: number) => Math.round(n * 10) / 10;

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
    const image: string | null = typeof body?.image === "string" && IMG_RE.test(body.image) ? body.image : null;
    const description: string =
      typeof body?.description === "string" ? body.description.trim().slice(0, 800) : "";

    if (body?.image != null && !image) {
      return Response.json({ error: "bad_image", message: "صيغة الصورة غير مدعومة." }, { status: 400 });
    }
    if (!image && description.length < 2) {
      return Response.json(
        { error: "empty", message: "أضف صورة للوجبة أو اكتب وصفاً لها." },
        { status: 400 }
      );
    }
    if (image && image.length > MAX_IMAGE_CHARS) {
      return Response.json({ error: "payload_too_large", message: "حجم الصورة كبير جداً." }, { status: 413 });
    }

    const limit = dailyLimit();
    const ok = await reserveAiCall(supabase, user.id, resolveQuotaDay(body?.dayDate), limit);
    if (!ok) {
      return Response.json(
        {
          error: "daily_limit_exceeded",
          message: `وصلت للحد اليومي لعمليات الذكاء الاصطناعي (${limit}). جرّب غداً أو أدخل القيم يدوياً.`,
        },
        { status: 429 }
      );
    }

    const userBlock = description
      ? `USER DESCRIPTION (trusted, may contain mistakes to correct): """${description}"""`
      : "No description — estimate from the photo only.";

    let raw: string | null = null;
    const errors: string[] = [];

    // text-only → Groq is much faster; photo → Gemini vision
    if (!image && getGroqKey()) {
      try {
        raw = await groqJson(PROMPT, userBlock);
      } catch (e) {
        errors.push(String((e as Error)?.message ?? e));
      }
    }
    if (!raw && getGeminiKey()) {
      try {
        const media = image ? [parseDataUrl(image)!].filter(Boolean) : [];
        raw = await geminiJson(`${PROMPT}\n\n${userBlock}`, media);
      } catch (e) {
        errors.push(String((e as Error)?.message ?? e));
      }
    }
    if (!raw) {
      console.error("[estimate] providers failed:", errors.join(" | "));
      return Response.json(
        { error: "vision_failed", message: "تعذّر الوصول لخدمة الذكاء الاصطناعي، حاول مجدداً." },
        { status: 502 }
      );
    }

    const jsonStr = extractJson(raw);
    let parsed: unknown = null;
    try {
      parsed = jsonStr ? JSON.parse(jsonStr) : null;
    } catch {
      parsed = null;
    }
    const check = estimateSchema.safeParse(parsed);
    if (!check.success) {
      return Response.json({ error: "unparseable", message: "تعذّر فهم رد النموذج، حاول مجدداً." }, { status: 422 });
    }
    const r = check.data;

    // normalise items: kcal from macros when missing / clearly off
    const items = r.items
      .filter((it) => it.name.trim() && it.grams > 0)
      .slice(0, 20)
      .map((it) => {
        const derived = 4 * it.protein_g + 4 * it.carbs_g + 9 * it.fat_g;
        let kcal = it.kcal;
        if (derived > 10 && (kcal <= 0 || Math.abs(kcal - derived) / derived > 0.25)) kcal = derived;
        return {
          name: it.name.trim().slice(0, 60),
          grams: Math.round(Math.min(it.grams, 5000)),
          kcal: Math.round(Math.min(kcal, 9000)),
          protein_g: r1(it.protein_g),
          carbs_g: r1(it.carbs_g),
          fat_g: r1(it.fat_g),
        };
      });

    if (!items.length) {
      return Response.json(
        { error: "no_food", message: "لم أتعرّف على أي طعام. جرّب وصفاً أوضح أو صورة أقرب." },
        { status: 422 }
      );
    }

    const totals = items.reduce(
      (a, it) => ({
        grams: a.grams + it.grams,
        kcal: a.kcal + it.kcal,
        protein_g: a.protein_g + it.protein_g,
        carbs_g: a.carbs_g + it.carbs_g,
        fat_g: a.fat_g + it.fat_g,
      }),
      { grams: 0, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
    );
    const k = totals.grams > 0 ? 100 / totals.grams : 0;

    const result: MealEstimate = {
      dish_name: r.dish_name.trim().slice(0, 60) || items[0].name,
      items,
      total_weight_g: Math.round(totals.grams),
      totals: {
        kcal: Math.round(totals.kcal),
        protein_g: r1(totals.protein_g),
        carbs_g: r1(totals.carbs_g),
        fat_g: r1(totals.fat_g),
      },
      per_100g: {
        kcal: Math.round(totals.kcal * k),
        protein_g: r1(totals.protein_g * k),
        carbs_g: r1(totals.carbs_g * k),
        fat_g: r1(totals.fat_g * k),
      },
      corrections: r.corrections.map((c) => c.trim()).filter(Boolean).slice(0, 5),
      confidence: image && description ? Math.max(r.confidence, 0.5) : r.confidence,
      notes: r.notes,
    };
    return Response.json(result);
  } catch (err) {
    console.error("Fatal /api/estimate error:", err);
    return Response.json({ error: "server_error", message: "حدث خطأ غير متوقع." }, { status: 500 });
  }
}
