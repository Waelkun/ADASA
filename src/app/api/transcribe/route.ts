import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { extractJson } from "@/lib/scan-parse";
import {
  dictationLimit,
  geminiJson,
  getGeminiKey,
  getGroqKey,
  groqTranscribe,
  parseDataUrl,
  reserveDictation,
  resolveQuotaDay,
} from "@/lib/ai-server";

export const runtime = "nodejs";
export const maxDuration = 45;

const AUDIO_RE = /^data:audio\/[a-zA-Z0-9.+-]+(;[^,]*)?;base64,/i;
const MAX_AUDIO_CHARS = 3_000_000;

/** vocabulary hints per field — keeps domain words spelled sensibly */
const HINTS: Record<string, string> = {
  food: "أكلت 4 قطع توست أسمر، صدر دجاج 150 غرام، رز، كبسة، لبن، بيض، شاورما، فلافل. Chicken, rice, toast.",
  workout:
    "بنش برس، سكوات، ديدلفت، باي، تراي، رفرفة جانبي، سحب أمامي، 3 مجموعات 10 تكرارات 60 كيلو. Bench press, squat.",
  general: "عدسة، تطبيق تغذية ورياضة. Nutrition and fitness app.",
};

/** POST /api/transcribe { audio: dataUrl, hint?: "food"|"workout"|"general", dayDate? } → { text }
 *  Plain dictation for any text field. Own daily counter, separate from scan/estimate. */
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
    const audioUrl: string | null =
      typeof body?.audio === "string" && AUDIO_RE.test(body.audio) ? body.audio : null;
    if (!audioUrl) {
      return Response.json({ error: "bad_audio", message: "تسجيل غير صالح." }, { status: 400 });
    }
    if (audioUrl.length > MAX_AUDIO_CHARS) {
      return Response.json({ error: "payload_too_large", message: "التسجيل طويل جداً." }, { status: 413 });
    }
    const audio = parseDataUrl(audioUrl);
    if (!audio) return Response.json({ error: "bad_audio", message: "تسجيل غير صالح." }, { status: 400 });

    const limit = dictationLimit();
    if (!(await reserveDictation(supabase, resolveQuotaDay(body?.dayDate), limit))) {
      return Response.json(
        { error: "daily_limit_exceeded", message: `وصلت للحد اليومي للإملاء الصوتي (${limit}).` },
        { status: 429 }
      );
    }

    const hint = HINTS[typeof body?.hint === "string" ? body.hint : "general"] ?? HINTS.general;
    let text = "";
    try {
      if (getGroqKey()) text = await groqTranscribe(audio, hint);
    } catch (e) {
      console.warn("[transcribe] Groq STT failed:", (e as Error)?.message);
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
        console.warn("[transcribe] Gemini STT failed:", (e as Error)?.message);
      }
    }
    if (!text) {
      return Response.json(
        { error: "stt_failed", message: "ما قدرت أفهم التسجيل. جرّب مرة ثانية." },
        { status: 422 }
      );
    }
    return Response.json({ text: text.slice(0, 1000) });
  } catch (e) {
    console.error("transcribe error:", e);
    return Response.json({ error: "server", message: "صار خطأ. جرّب مرة ثانية." }, { status: 500 });
  }
}
