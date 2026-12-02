/** Server-only AI helpers shared by /api/estimate and /api/voice-log.
 *  Groq (fast text + Whisper) is preferred when GROQ_API_KEY is set; Gemini is the fallback. */
import type { createClient } from "@/lib/supabase/server";

type Supa = Awaited<ReturnType<typeof createClient>>;

export function getGeminiKey(): string | null {
  return process.env.GOOGLE_GEMINI_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || null;
}
export function getGroqKey(): string | null {
  return process.env.GROQ_API_KEY?.trim() || null;
}

export function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const m = dataUrl.match(/^data:([a-zA-Z0-9+.\-/]+)(?:;[^,]*)?;base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

async function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    return await fn(c.signal);
  } finally {
    clearTimeout(t);
  }
}

/** Gemini generateContent with text + optional inline media (images / audio), JSON output */
export async function geminiJson(
  prompt: string,
  media: { mimeType: string; data: string }[] = [],
  timeoutMs = 40_000
): Promise<string> {
  const key = getGeminiKey();
  if (!key) throw new Error("GEMINI key missing");
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const parts: unknown[] = [{ text: prompt }];
  for (const m of media) parts.push({ inline_data: { mime_type: m.mimeType, data: m.data } });
  return withTimeout(timeoutMs, async (signal) => {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { response_mime_type: "application/json", temperature: 0.2 },
        }),
        signal,
      }
    );
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("");
    if (!text) throw new Error("Gemini empty");
    return text;
  });
}

/** Groq chat completion in JSON mode */
export async function groqJson(system: string, user: string, timeoutMs = 25_000): Promise<string> {
  const key = getGroqKey();
  if (!key) throw new Error("GROQ key missing");
  const model = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
  return withTimeout(timeoutMs, async (signal) => {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal,
    });
    if (!res.ok) throw new Error(`Groq HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error("Groq empty");
    return text;
  });
}

/** Groq Whisper transcription of a base64 audio clip */
const FOOD_STT_HINT = "أكلت 4 قطع توست أسمر، صدر دجاج 150 غرام، رز، كبسة، لبن، بيض. I ate toast, rice, chicken.";

export async function groqTranscribe(
  audio: { mimeType: string; data: string },
  hint: string = FOOD_STT_HINT
): Promise<string> {
  const key = getGroqKey();
  if (!key) throw new Error("GROQ key missing");
  const ext = audio.mimeType.includes("mp4") || audio.mimeType.includes("m4a")
    ? "m4a"
    : audio.mimeType.includes("ogg")
      ? "ogg"
      : audio.mimeType.includes("wav")
        ? "wav"
        : audio.mimeType.includes("mpeg")
          ? "mp3"
          : "webm";
  const form = new FormData();
  form.append("file", new Blob([Buffer.from(audio.data, "base64")], { type: audio.mimeType }), `voice.${ext}`);
  form.append("model", process.env.GROQ_STT_MODEL || "whisper-large-v3-turbo");
  form.append("response_format", "json");
  form.append("temperature", "0");
  // vocabulary hint — keeps food words and numbers spelled sensibly
  form.append("prompt", hint);
  return withTimeout(30_000, async (signal) => {
    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal,
    });
    if (!res.ok) throw new Error(`Groq STT HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
    const data = await res.json();
    return String(data?.text ?? "").trim();
  });
}

/* ---------- shared daily AI quota (same counter as /api/scan) ---------- */

const DAY_MS = 86_400_000;

export function resolveQuotaDay(clientDay: unknown): string {
  const utc = new Date().toISOString().slice(0, 10);
  if (typeof clientDay !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(clientDay)) return utc;
  const diff = Math.abs(Date.parse(clientDay + "T00:00:00Z") - Date.parse(utc + "T00:00:00Z"));
  return Number.isFinite(diff) && diff <= DAY_MS ? clientDay : utc;
}

export async function reserveAiCall(supabase: Supa, userId: string, day: string, limit: number): Promise<boolean> {
  const { data, error } = await supabase.rpc("reserve_scan", { p_day: day, p_limit: limit });
  if (!error) return data === true;
  console.warn("[AI] reserve_scan RPC unavailable, using legacy counter:", error.message);
  const { data: row } = await supabase
    .from("scan_usage")
    .select("id, count")
    .eq("user_id", userId)
    .eq("day_date", day)
    .maybeSingle();
  const count = row?.count ?? 0;
  if (count >= limit) return false;
  if (row) await supabase.from("scan_usage").update({ count: count + 1 }).eq("id", row.id);
  else await supabase.from("scan_usage").insert({ user_id: userId, day_date: day, count: 1 });
  return true;
}

/** separate, generous daily counter for plain dictation (speech → text only).
 *  Fails open if the RPC is missing — dictation is cheap and must not break typing. */
export async function reserveDictation(supabase: Supa, day: string, limit: number): Promise<boolean> {
  const { data, error } = await supabase.rpc("reserve_dictation", { p_day: day, p_limit: limit });
  if (error) {
    console.warn("[AI] reserve_dictation RPC unavailable:", error.message);
    return true;
  }
  return data === true;
}

export function dictationLimit(): number {
  return Number(process.env.DICTATION_DAILY_LIMIT) || 100;
}

export function dailyLimit(): number {
  return Number(process.env.SCAN_DAILY_LIMIT) || 30;
}
