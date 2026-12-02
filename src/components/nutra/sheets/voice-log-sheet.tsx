"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Mic, Square, Search, Sparkles, RotateCcw, Trash2, HelpCircle, Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import { localDayStr, useAddFoodLog, useFoods, useVoiceLog } from "@/lib/api";
import { blobToDataUrl } from "@/lib/image";
import { MEAL_TYPES, type Food, type MealType, type VoiceLogItem, type VoiceLogResult } from "@/lib/types";
import { SheetShell } from "./sheet-shell";
import { ProductThumb } from "../product-thumb";
import { NumInput } from "../num-input";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { MicButton } from "../mic-button";

const MAX_REC_MS = 60_000;

function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return types.find((t) => MediaRecorder.isTypeSupported?.(t));
}

function defaultMeal(): MealType {
  const h = new Date().getHours();
  return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 22 ? "dinner" : "snack";
}

/** a reviewed line: the parsed item + the user's edits */
interface Row extends VoiceLogItem {
  key: string;
}

/**
 * Log by voice or text: "أكلت ٤ قطع توست أسمر وبيضتين".
 * Each item is matched to the user's own products; a clear match is shown as
 * "picked from your foods" (changeable), an ambiguous one asks which.
 */
export function VoiceLogSheet() {
  const { t } = useI18n();
  const sheet = useAppStore((s) => s.sheet);
  const closeSheet = useAppStore((s) => s.closeSheet);
  const voice = useVoiceLog();

  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VoiceLogResult | null>(null);

  // recorder
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelledRef = useRef(false);

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  // never leave the mic on when the sheet closes / unmounts
  useEffect(() => () => stopTracks(), []);

  const submit = (body: { audio?: string; text?: string }) => {
    setError(null);
    voice.mutate(body, {
      onSuccess: (r) => {
        setResult(r);
        setText(r.transcript);
      },
      onError: (e: Error & { payload?: { message?: string; transcript?: string } }) => {
        if (e.payload?.transcript) setText(e.payload.transcript);
        setError(e.payload?.message ?? t("error_toast"));
      },
    });
  };

  const startRec = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(t("voice_mic_denied"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      cancelledRef.current = false;
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = async () => {
        stopTracks();
        setRecording(false);
        if (cancelledRef.current) return;
        const blob = new Blob(chunks.current, { type: rec.mimeType || mime || "audio/webm" });
        if (blob.size < 1200) return; // tap-tap with no speech
        submit({ audio: await blobToDataUrl(blob) });
      };
      recRef.current = rec;
      rec.start();
      setRecording(true);
      setElapsed(0);
      const t0 = Date.now();
      timerRef.current = setInterval(() => {
        const ms = Date.now() - t0;
        setElapsed(Math.floor(ms / 1000));
        if (ms >= MAX_REC_MS && rec.state === "recording") rec.stop();
      }, 250);
    } catch {
      stopTracks();
      setError(t("voice_mic_denied"));
    }
  };

  const stopRec = () => {
    if (recRef.current?.state === "recording") recRef.current.stop();
  };

  const resetAll = () => {
    cancelledRef.current = true;
    stopRec();
    stopTracks();
    setRecording(false);
    setResult(null);
    setText("");
    setError(null);
    voice.reset();
  };

  return (
    <SheetShell
      open={sheet === "voice-log"}
      onOpenChange={(o) => {
        if (!o) {
          closeSheet();
          resetAll();
        }
      }}
      title={t("voice_log")}
    >
      {result ? (
        <Review key={result.transcript} result={result} onRestart={resetAll} onDone={() => { closeSheet(); resetAll(); }} />
      ) : (
        <div className="flex flex-col items-center gap-4">
          {/* mic */}
          <button
            type="button"
            onClick={recording ? stopRec : startRec}
            disabled={voice.isPending}
            aria-label={recording ? t("voice_listening") : t("voice_tap_to_talk")}
            aria-pressed={recording}
            className={cn(
              "relative size-28 rounded-full grid place-items-center text-primary-foreground transition-transform active:scale-95 disabled:opacity-60",
              recording ? "bg-negative" : "bg-primary shadow-xl shadow-primary/30"
            )}
          >
            {recording && (
              <span aria-hidden className="absolute inset-0 rounded-full bg-negative/40 animate-ping motion-reduce:animate-none" />
            )}
            {voice.isPending ? (
              <Loader2 className="size-10 animate-spin" />
            ) : recording ? (
              <Square className="size-9 relative" fill="currentColor" />
            ) : (
              <Mic className="size-11" />
            )}
          </button>
          <p className="text-sm font-bold text-center" aria-live="polite">
            {voice.isPending
              ? t("voice_working")
              : recording
                ? `${t("voice_listening")} · ${elapsed}s`
                : t("voice_tap_to_talk")}
          </p>
          {!recording && !voice.isPending && (
            <p className="-mt-2 text-xs text-muted-foreground text-center leading-relaxed max-w-xs">
              {t("voice_log_hint")}
            </p>
          )}

          {/* or type */}
          <div className="w-full flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t("voice_or_type")}
            <span className="h-px flex-1 bg-border" />
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("voice_text_ph")}
            aria-label={t("voice_or_type")}
            maxLength={600}
            rows={2}
            disabled={recording || voice.isPending}
            className="w-full rounded-[18px] bg-card border border-border px-4 py-3 text-base font-medium leading-relaxed placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 resize-none disabled:opacity-60"
          />

          {error && (
            <div role="alert" className="w-full p-3.5 rounded-[18px] bg-negative/10 flex items-start gap-2.5 text-start">
              <AlertTriangle className="size-4.5 text-negative shrink-0 mt-0.5" />
              <p className="text-sm font-semibold text-negative leading-relaxed">{error}</p>
            </div>
          )}

          <button
            type="button"
            onClick={() => submit({ text: text.trim() })}
            disabled={text.trim().length < 2 || recording || voice.isPending}
            className="w-full h-14 rounded-full bg-primary text-primary-foreground font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.97] transition-transform disabled:opacity-40 shadow-lg shadow-primary/25"
          >
            <Sparkles className="size-5" />
            {t("voice_understand")}
          </button>
        </div>
      )}
    </SheetShell>
  );
}

/* ---------------- review & log ---------------- */

function Review({
  result,
  onRestart,
  onDone,
}: {
  result: VoiceLogResult;
  onRestart: () => void;
  onDone: () => void;
}) {
  const { t, nf } = useI18n();
  const addLog = useAddFoodLog();
  const [meal, setMeal] = useState<MealType>(result.mealType ?? defaultMeal());
  const [foods, setFoods] = useState<Map<string, Food>>(() => new Map(result.foods.map((f) => [f.id, f])));
  const [rows, setRows] = useState<Row[]>(() => result.items.map((it, i) => ({ ...it, key: `${i}` })));
  const [picking, setPicking] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const per100 = (r: Row) => {
    const f = r.foodId ? foods.get(r.foodId) : null;
    if (f) return { name: f.name, kcal: f.kcal100, p: f.protein100, c: f.carbs100, fa: f.fat100, img: f.imageUrl };
    const e = r.estimate!;
    return { name: e.name, kcal: e.kcal100, p: e.protein100, c: e.carbs100, fa: e.fat100, img: null };
  };

  const total = rows.reduce((a, r) => a + (per100(r).kcal * r.grams) / 100, 0);
  const unresolved = rows.some((r) => r.matchKind === "guess");

  const update = (key: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const choose = (key: string, f: Food) => {
    setFoods((m) => new Map(m).set(f.id, f));
    setRows((rs) =>
      rs.map((r) => {
        if (r.key !== key) return r;
        // pieces/servings: re-derive grams for the new product when we know its size
        let grams = r.grams;
        if (r.unit === "serving" && f.servingSizeG) grams = Math.round(r.quantity * f.servingSizeG);
        else if (r.unit === "piece" && !r.gramsPerPiece && f.servingSizeG) grams = Math.round(r.quantity * f.servingSizeG);
        return { ...r, foodId: f.id, matchKind: "exact", question: null, grams };
      })
    );
    setPicking(null);
  };

  const logAll = async () => {
    if (!rows.length) return;
    setSaving(true);
    const dayDate = useAppStore.getState().selectedDay ?? localDayStr();
    const now = new Date();
    const [y, m, d] = dayDate.split("-").map(Number);
    const loggedAt =
      dayDate === localDayStr()
        ? now.toISOString()
        : new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds()).toISOString();
    try {
      for (const r of rows) {
        if (r.grams <= 0) continue;
        const v = per100(r);
        const k = r.grams / 100;
        await addLog.mutateAsync({
          name: v.name,
          foodId: r.foodId,
          dayDate,
          loggedAt,
          mealType: meal,
          grams: Math.round(r.grams),
          kcal: Math.round(v.kcal * k),
          proteinG: Math.round(v.p * k * 10) / 10,
          carbsG: Math.round(v.c * k * 10) / 10,
          fatG: Math.round(v.fa * k * 10) / 10,
          source: r.foodId ? "myfoods" : "manual",
          kcal100: v.kcal,
          protein100: v.p,
          carbs100: v.c,
          fat100: v.fa,
          imageUrl: v.img ?? undefined,
        });
      }
      toast.success(t("added_toast"));
      onDone();
    } catch {
      toast.error(t("error_toast"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col">
      <div className="max-h-[58dvh] overflow-y-auto nutra-scroll flex flex-col gap-3 -mx-1 px-1 pb-1">
        {/* what I heard */}
        <div className="rounded-[18px] bg-secondary/60 px-4 py-3 text-start">
          <p className="text-xs font-bold text-muted-foreground">{t("voice_heard")}</p>
          <p className="text-sm font-medium leading-relaxed mt-0.5">«{result.transcript}»</p>
        </div>

        {rows.map((r) => {
          const v = per100(r);
          const kcal = Math.round((v.kcal * r.grams) / 100);
          const candidates = r.candidateIds.map((id) => foods.get(id)).filter((f): f is Food => !!f);
          return (
            <div
              key={r.key}
              className={cn(
                "rounded-[20px] border p-3 flex flex-col gap-2.5",
                r.matchKind === "guess" ? "border-carbs/50 bg-carbs/5" : "border-border bg-card"
              )}
            >
              <div className="flex items-center gap-3">
                <div className="flex-1 min-w-0 text-start">
                  <p className="text-[15px] font-bold leading-snug line-clamp-2">{v.name}</p>
                  <p
                    className={cn(
                      "text-xs font-semibold mt-0.5 flex items-center gap-1",
                      r.matchKind === "exact" ? "text-primary" : r.matchKind === "guess" ? "text-carbs-text" : "text-muted-foreground"
                    )}
                  >
                    {r.matchKind === "exact" ? (
                      <Check className="size-3.5" strokeWidth={3} />
                    ) : r.matchKind === "guess" ? (
                      <HelpCircle className="size-3.5" />
                    ) : (
                      <Sparkles className="size-3.5" />
                    )}
                    {r.matchKind === "exact"
                      ? t("voice_picked")
                      : r.matchKind === "guess"
                        ? r.question || t("voice_pick_one")
                        : t("voice_estimated")}
                  </p>
                </div>
                <ProductThumb src={v.img} name={v.name} shape="circle" className="size-14" />
              </div>

              {/* ambiguous → candidate chips */}
              {r.matchKind === "guess" && candidates.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {candidates.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => choose(r.key, f)}
                      aria-pressed={r.foodId === f.id}
                      className={cn(
                        "h-11 ps-1.5 pe-3.5 rounded-full border inline-flex items-center gap-2 text-xs font-bold max-w-full active:scale-95 transition-transform",
                        r.foodId === f.id ? "border-primary bg-primary/10 text-primary" : "border-border bg-card"
                      )}
                    >
                      <ProductThumb src={f.imageUrl} name={f.name} shape="circle" className="size-8" />
                      <span className="truncate">{f.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* grams + kcal */}
              <div className="flex items-center gap-2">
                <NumInput
                  value={r.grams}
                  onChange={(n) => typeof n === "number" && update(r.key, { grams: n })}
                  min={0}
                  max={5000}
                  decimals={0}
                  inputMode="numeric"
                  ariaLabel={`${t("quantity")}: ${v.name}`}
                  className="w-24 h-11 bg-secondary text-center font-bold"
                />
                <span className="text-xs font-bold text-muted-foreground">{t("grams")}</span>
                {r.unit === "piece" && (
                  <span className="text-xs text-muted-foreground tabular truncate">
                    ({nf(r.quantity)} {t("piece_short")})
                  </span>
                )}
                <span className="ms-auto text-base font-bold tabular whitespace-nowrap">
                  {nf(kcal)} <span className="text-xs font-medium text-muted-foreground">{t("kcal")}</span>
                </span>
              </div>

              <div className="flex items-center gap-1 -mb-1">
                <button
                  type="button"
                  onClick={() => setPicking(picking === r.key ? null : r.key)}
                  aria-expanded={picking === r.key}
                  className="h-10 px-3 rounded-full text-xs font-bold text-primary hover:bg-primary/10 inline-flex items-center gap-1.5"
                >
                  <Search className="size-3.5" />
                  {t("voice_change")}
                </button>
                <button
                  type="button"
                  onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                  className="h-10 px-3 rounded-full text-xs font-bold text-muted-foreground hover:bg-secondary inline-flex items-center gap-1.5"
                >
                  <Trash2 className="size-3.5" />
                  {t("voice_remove")}
                </button>
              </div>

              {picking === r.key && (
                <FoodPicker
                  initial={r.estimate?.name ?? r.spoken}
                  onPick={(f) => choose(r.key, f)}
                  onEstimate={
                    r.estimate && r.foodId
                      ? () => {
                          update(r.key, { foodId: null, matchKind: "none", question: null });
                          setPicking(null);
                        }
                      : undefined
                  }
                />
              )}
            </div>
          );
        })}

        {/* meal */}
        <div className="grid grid-cols-4 gap-2 mt-1">
          {MEAL_TYPES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMeal(m)}
              aria-pressed={meal === m}
              className={cn(
                "h-11 rounded-[18px] text-xs font-bold transition-all active:scale-95",
                meal === m ? "bg-primary text-primary-foreground shadow-md shadow-primary/25" : "bg-secondary text-muted-foreground"
              )}
            >
              {t(m as "breakfast")}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2 mt-4">
        <button
          type="button"
          onClick={onRestart}
          aria-label={t("voice_try_again")}
          className="h-14 px-4 rounded-full bg-secondary text-foreground text-sm font-bold inline-flex items-center gap-1.5 active:scale-95 transition-transform"
        >
          <RotateCcw className="size-4" />
          {t("voice_try_again")}
        </button>
        <button
          type="button"
          onClick={logAll}
          disabled={saving || !rows.length || unresolved}
          className="flex-1 h-14 rounded-full bg-primary text-primary-foreground font-bold text-sm active:scale-[0.97] transition-transform disabled:opacity-50 shadow-lg shadow-primary/25 inline-flex items-center justify-center gap-2"
        >
          {saving && <Loader2 className="size-4 animate-spin" />}
          {t("voice_log_all")} · <span className="tabular">{nf(Math.round(total))}</span> {t("kcal")}
        </button>
      </div>
      {unresolved && (
        <p className="mt-2 text-xs text-carbs-text font-semibold text-center">{t("voice_pick_one")} ↑</p>
      )}
    </div>
  );
}

/** inline search over My foods */
function FoodPicker({
  initial,
  onPick,
  onEstimate,
}: {
  initial: string;
  onPick: (f: Food) => void;
  onEstimate?: () => void;
}) {
  const { t, nf } = useI18n();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  useEffect(() => {
    const h = setTimeout(() => setDq(q), 250);
    return () => clearTimeout(h);
  }, [q]);
  const { data, isLoading } = useFoods(dq, false, "usage");
  const list = useMemo(() => (data ?? []).slice(0, 12), [data]);

  return (
    <div className="rounded-[18px] bg-secondary/50 p-2 flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
      <div className="relative flex-1 min-w-0">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={initial ? `${t("voice_search_foods")} — ${initial}` : t("voice_search_foods")}
          aria-label={t("voice_search_foods")}
          className="w-full h-11 rounded-full bg-card border border-border ps-9 pe-3 text-base font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
      </div>
      <MicButton hint="food" size="sm" onText={(txt) => setQ(txt.replace(/[.،,!?]+$/g, ""))} />
      </div>
      <ul className="max-h-56 overflow-y-auto nutra-scroll flex flex-col">
        {isLoading && !data ? (
          <li className="py-4 grid place-items-center">
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          </li>
        ) : !list.length ? (
          <li className="py-3 text-center text-xs text-muted-foreground">{t("no_results")}</li>
        ) : (
          list.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => onPick(f)}
                className="w-full min-h-[48px] px-2 rounded-xl flex items-center gap-2.5 text-start hover:bg-card active:scale-[0.99]"
              >
                <ProductThumb src={f.imageUrl} name={f.name} shape="circle" className="size-9" />
                <span className="flex-1 min-w-0 text-sm font-semibold truncate">{f.name}</span>
                <span className="text-xs text-muted-foreground tabular shrink-0">
                  {nf(f.kcal100)} {t("kcal")}
                </span>
              </button>
            </li>
          ))
        )}
      </ul>
      {onEstimate && (
        <button type="button" onClick={onEstimate} className="h-10 text-xs font-bold text-muted-foreground">
          {t("voice_use_estimate")}
        </button>
      )}
    </div>
  );
}
