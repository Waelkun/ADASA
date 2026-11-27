"use client";

import React, { useId, useState } from "react";
import { KeyRound, Loader2, AlertCircle, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { useAuth, getAuthErrorMessage } from "@/lib/auth-context";

/** Shown after the user opens a password-reset email link: set a new password. */
export function ResetPasswordScreen({ onDone }: { onDone: () => void }) {
  const { t, lang } = useI18n();
  const { updatePassword } = useAuth();
  const pwId = useId();
  const confirmId = useId();
  const errId = useId();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError(t("error_password_min"));
      return;
    }
    if (password !== confirm) {
      setError(t("error_password_mismatch"));
      return;
    }
    setLoading(true);
    const { error: err } = await updatePassword(password);
    setLoading(false);
    if (err) {
      setError(getAuthErrorMessage(err, lang));
      return;
    }
    toast.success(t("new_password_saved"));
    onDone();
  };

  const inputCls =
    "w-full h-12 px-4 rounded-2xl bg-secondary/50 border border-border focus:border-primary focus:bg-background text-base transition-colors";

  return (
    <div className="fixed inset-0 z-40 bg-background flex flex-col items-center justify-center p-4 md:p-8 overflow-y-auto">
      <div className="mx-auto w-full max-w-md flex flex-col items-center gap-5 px-6 py-8 text-center md:p-10 md:rounded-[32px] md:bg-card md:border md:border-border/60 md:shadow-2xl md:shadow-primary/5">
        <span className="size-16 rounded-[24px] bg-primary/10 text-primary grid place-items-center">
          <KeyRound className="size-7" />
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-extrabold leading-snug">{t("new_password_title")}</h1>
          <p className="text-xs text-muted-foreground leading-relaxed max-w-xs">{t("new_password_sub")}</p>
        </div>

        <form onSubmit={submit} noValidate className="w-full flex flex-col gap-3 text-start">
          {error && (
            <div
              id={errId}
              role="alert"
              aria-live="assertive"
              className="p-3.5 rounded-2xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium flex items-start gap-2"
            >
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}
          <div className="flex flex-col gap-1">
            <label htmlFor={pwId} className="text-xs font-semibold text-muted-foreground ps-1">
              {t("new_password_label")}
            </label>
            <div className="relative">
              <input
                id={pwId}
                type={show ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-describedby={error ? errId : undefined}
                dir="ltr"
                className={`${inputCls} pe-12`}
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? t("hide_password") : t("show_password")}
                className="absolute inset-y-0 end-1 my-auto size-10 grid place-items-center rounded-full text-muted-foreground hover:bg-secondary"
              >
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={confirmId} className="text-xs font-semibold text-muted-foreground ps-1">
              {t("confirm_password_label")}
            </label>
            <input
              id={confirmId}
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              aria-describedby={error ? errId : undefined}
              dir="ltr"
              className={inputCls}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="mt-2 h-12 rounded-full bg-primary text-primary-foreground text-sm font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-60"
          >
            {loading && <Loader2 className="size-4 animate-spin" />}
            {t("save")}
          </button>
        </form>
      </div>
    </div>
  );
}
