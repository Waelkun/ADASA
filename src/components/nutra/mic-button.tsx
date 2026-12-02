"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { localDayStr } from "@/lib/api";
import { blobToDataUrl } from "@/lib/image";
import { cn } from "@/lib/utils";

const MAX_REC_MS = 60_000;

function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return types.find((t) => MediaRecorder.isTypeSupported?.(t));
}

/** append dictated text to what is already typed */
export function appendText(prev: string, add: string): string {
  const p = prev.trimEnd();
  return p ? `${p} ${add}` : add;
}

/**
 * Dictation button for any text field: tap → talk → tap → the words land in the field.
 * Speech → text only (no AI parsing). Uses /api/transcribe with its own daily counter.
 */
export function MicButton({
  onText,
  hint = "general",
  size = "md",
  className,
}: {
  onText: (text: string) => void;
  hint?: "food" | "workout" | "general";
  size?: "sm" | "md";
  className?: string;
}) {
  const { t } = useI18n();
  const [state, setState] = useState<"idle" | "rec" | "busy">("idle");
  const [elapsed, setElapsed] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const aliveRef = useRef(true);

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  // never leave the mic on when the field unmounts (sheet closed)
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (recRef.current?.state === "recording") recRef.current.stop();
      stopTracks();
    };
  }, []);

  const send = async (blob: Blob) => {
    setState("busy");
    try {
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio: await blobToDataUrl(blob), hint, dayDate: localDayStr() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!aliveRef.current) return;
      if (!res.ok || !data?.text) {
        toast.error(data?.message ?? t("error_toast"));
      } else {
        onText(String(data.text));
      }
    } catch {
      if (aliveRef.current) toast.error(t("error_toast"));
    } finally {
      if (aliveRef.current) setState("idle");
    }
  };

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error(t("voice_mic_denied"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = () => {
        stopTracks();
        if (!aliveRef.current) return;
        const blob = new Blob(chunks.current, { type: rec.mimeType || mime || "audio/webm" });
        if (blob.size < 1200) {
          setState("idle"); // tap-tap with no speech
          return;
        }
        void send(blob);
      };
      recRef.current = rec;
      rec.start();
      setState("rec");
      setElapsed(0);
      const t0 = Date.now();
      timerRef.current = setInterval(() => {
        const ms = Date.now() - t0;
        setElapsed(Math.floor(ms / 1000));
        if (ms >= MAX_REC_MS && rec.state === "recording") rec.stop();
      }, 250);
    } catch {
      stopTracks();
      setState("idle");
      toast.error(t("voice_mic_denied"));
    }
  };

  const stop = () => {
    if (recRef.current?.state === "recording") recRef.current.stop();
  };

  const dim = size === "sm" ? "size-9" : "size-11";
  const icon = size === "sm" ? "size-4" : "size-[18px]";

  return (
    <button
      type="button"
      onClick={state === "rec" ? stop : state === "idle" ? start : undefined}
      disabled={state === "busy"}
      aria-label={state === "rec" ? t("dictate_stop") : t("dictate")}
      aria-pressed={state === "rec"}
      title={state === "rec" ? t("dictate_stop") : t("dictate")}
      className={cn(
        "relative shrink-0 rounded-full grid place-items-center transition-all active:scale-90",
        dim,
        state === "rec"
          ? "bg-negative text-white shadow-md shadow-negative/30"
          : "bg-primary/12 text-primary hover:bg-primary/20",
        state === "busy" && "opacity-70",
        className
      )}
    >
      {state === "rec" && (
        <span className="absolute inset-0 rounded-full bg-negative/40 animate-ping" aria-hidden />
      )}
      {state === "busy" ? (
        <Loader2 className={cn(icon, "animate-spin")} />
      ) : state === "rec" ? (
        <Square className={cn(icon, "relative fill-current")} />
      ) : (
        <Mic className={icon} />
      )}
      {state === "rec" && (
        <span className="absolute -top-1.5 -end-1.5 min-w-5 h-5 px-1 rounded-full bg-card text-negative text-[10px] font-bold tabular grid place-items-center shadow">
          {elapsed}
        </span>
      )}
    </button>
  );
}
