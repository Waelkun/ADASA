"use client";

import React, { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Settings, Moon, SunMedium, Loader2, WifiOff } from "lucide-react";
import { useTheme } from "next-themes";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import { useToday } from "@/lib/api";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import type { MealEstimate, PendingFood, ScanResult } from "@/lib/types";
import { BottomNav } from "@/components/nutra/bottom-nav";
import { TodayScreen } from "@/components/nutra/screens/today";
import { LogScreen } from "@/components/nutra/screens/log";
import { ProgressScreen } from "@/components/nutra/screens/progress";
import { GoalsScreen } from "@/components/nutra/screens/goals";
import { WorkoutsScreen } from "@/components/nutra/screens/workouts";
import { SettingsScreen } from "@/components/nutra/screens/settings";
import { QuickAddSheet, WaterSheet, WeightSheet } from "@/components/nutra/sheets/quick-sheets";
import { WorkoutSheet } from "@/components/nutra/sheets/workout-sheet";
import { ScanSheet } from "@/components/nutra/sheets/scan-sheet";
import { EstimateSheet } from "@/components/nutra/sheets/estimate-sheet";
import { VoiceLogSheet } from "@/components/nutra/sheets/voice-log-sheet";
import { FoodConfirmSheet } from "@/components/nutra/sheets/food-confirm-sheet";
import { MealBuilderSheet } from "@/components/nutra/sheets/meal-builder-sheet";
import { OnboardingScreen } from "@/components/nutra/onboarding";
import { LockScreen } from "@/components/nutra/lock-screen";
import { ResetPasswordScreen } from "@/components/nutra/reset-password-screen";
import { GsapEntrance } from "@/components/nutra/gsap-entrance";
import { Splash, useColdStart } from "@/components/nutra/splash";
import { VideoLoader } from "@/components/nutra/video-loader";
import { kcalSanityOk } from "@/lib/nutrition";

const BLANK_MANUAL: PendingFood = {
  name: "",
  brand: "",
  servingSizeG: null,
  kcal100: 0,
  protein100: 0,
  carbs100: 0,
  fat100: 0,
  source: "manual",
};

/** convert scan result -> pending food (derive per-100g if only per-serving) */
function scanToPending(r: ScanResult, thumb?: string | null, full?: string | null): PendingFood {
  let kcal100 = r.per_100g?.kcal ?? null;
  let p100 = r.per_100g?.protein_g ?? null;
  let c100 = r.per_100g?.carbs_g ?? null;
  let f100 = r.per_100g?.fat_g ?? null;

  if (kcal100 == null && r.per_serving?.kcal != null && r.serving_size_g) {
    const k = 100 / r.serving_size_g;
    kcal100 = Math.round((r.per_serving.kcal ?? 0) * k);
    p100 = Math.round((r.per_serving.protein_g ?? 0) * k * 10) / 10;
    c100 = Math.round((r.per_serving.carbs_g ?? 0) * k * 10) / 10;
    f100 = Math.round((r.per_serving.fat_g ?? 0) * k * 10) / 10;
  }

  return {
    name: r.product_name ?? "",
    brand: r.brand,
    servingSizeG: r.serving_size_g,
    kcal100: kcal100 ?? 0,
    protein100: p100 ?? 0,
    carbs100: c100 ?? 0,
    fat100: f100 ?? 0,
    source: "scan",
    confidence: r.confidence,
    sanityOk:
      r.sanity_ok &&
      kcalSanityOk(kcal100 ?? 0, p100 ?? 0, c100 ?? 0, f100 ?? 0),
    notes: r.notes,
    sugar100: r.per_100g?.sugar_g ?? null,
    satFat100: r.per_100g?.sat_fat_g ?? null,
    fiber100: r.per_100g?.fiber_g ?? null,
    salt100: r.per_100g?.salt_g ?? null,
    imageUrl: thumb ?? null,
    sourceImage: full ?? null,
    estimatedWeightG: r.estimated_weight_g ?? null,
  };
}

/** AI meal estimate -> pending food (per-100g of the whole plate, default = whole meal) */
function estimateToPending(r: MealEstimate, thumb: string | null, full: string | null): PendingFood {
  return {
    name: r.dish_name,
    brand: null,
    servingSizeG: null,
    kcal100: r.per_100g.kcal,
    protein100: r.per_100g.protein_g,
    carbs100: r.per_100g.carbs_g,
    fat100: r.per_100g.fat_g,
    source: "scan",
    confidence: r.confidence,
    sanityOk: true,
    notes: r.notes,
    imageUrl: thumb,
    sourceImage: full,
    estimatedWeightG: r.total_weight_g,
    mealItems: r.items,
    corrections: r.corrections,
  };
}

export default function NutraApp() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 15_000, retry: 1 } },
      })
  );

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      if (typeof window !== "undefined" && "serviceWorker" in navigator) {
        navigator.serviceWorker.getRegistrations().then((registrations) => {
          for (const registration of registrations) {
            registration.unregister();
          }
        });
        if ("caches" in window) {
          caches.keys().then((keys) => {
            for (const key of keys) {
              caches.delete(key);
            }
          });
        }
      }
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </QueryClientProvider>
  );
}

function BootLoader() {
  const { t } = useI18n();
  return <VideoLoader fullScreen message={t("loading")} />;
}

function AppShell() {
  const { t } = useI18n();
  const { theme, setTheme } = useTheme();
  const tab = useAppStore((s) => s.tab);
  const lastNavTab = useAppStore((s) => s.lastNavTab);
  const setTab = useAppStore((s) => s.setTab);
  const sheet = useAppStore((s) => s.sheet);
  const closeSheet = useAppStore((s) => s.closeSheet);
  const locked = useAppStore((s) => s.locked);
  const { user, loading: authLoading, recovering, clearRecovering } = useAuth();
  const { data: today, isLoading, isError, isFetching, refetch } = useToday(undefined, !!user && !locked);

  const [pendingFood, setPendingFood] = useState<PendingFood | null>(null);

  // session lock (log out) — persisted in localStorage, hydrated after mount
  const [sessionKnown, setSessionKnown] = useState(false);
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (window.localStorage.getItem("nutra-locked") === "1") {
        useAppStore.getState().lockApp();
      }
      setSessionKnown(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // password-reset link lands on /?recovery=1 (via /auth/callback)
  const [recoveryParam, setRecoveryParam] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      if (new URLSearchParams(window.location.search).get("recovery") === "1") {
        setRecoveryParam(true);
      }
    });
  }, []);
  const finishRecovery = () => {
    setRecoveryParam(false);
    clearRecovering();
    window.history.replaceState(null, "", window.location.pathname);
  };

  // A live session always wins over the persisted lock flag: sign-in paths that
  // leave the page (Google OAuth, email links) never reach unlockApp() themselves,
  // so without this the app would re-lock a freshly signed-in user forever.
  useEffect(() => {
    if (user && sessionKnown && useAppStore.getState().locked) {
      useAppStore.getState().unlockApp();
    }
  }, [user, sessionKnown]);

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setMounted(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // cold-start splash: only shown for authenticated sessions while loading profile
  const [splashOff, setSplashOff] = useState(false);
  const coldStart = useColdStart();
  const splashReady = !authLoading && (!user || (!isLoading && !!today?.profile));
  const splash =
    mounted && coldStart && !splashOff ? (
      <Splash ready={splashReady} onDone={() => setSplashOff(true)} />
    ) : null;

  if (!mounted || authLoading || !sessionKnown) {
    return (
      <>
        {splash}
        <BootLoader />
      </>
    );
  }

  if (user && (recovering || recoveryParam)) {
    return <ResetPasswordScreen onDone={finishRecovery} />;
  }

  // Not logged in or app explicitly locked: render Auth UI / LockScreen
  // React Query will NOT fetch /api/today because enabled is false when !user || locked
  if (!user || locked) {
    return (
      <>
        {splash}
        <LockScreen name={user?.user_metadata?.full_name || today?.profile?.displayName || ""} />
      </>
    );
  }

  if (isLoading) {
    return (
      <>
        {splash}
        <BootLoader />
      </>
    );
  }
  // connection failure after retries: explicit retry screen — never fall
  // through to the welcome screen or an empty app by mistake (item 29)
  if (isError) {
    return (
      <div className="min-h-dvh bg-background grid place-items-center px-6">
        <div
          role="alert"
          aria-live="assertive"
          className="nutra-card p-6 flex flex-col items-center gap-3 text-center max-w-xs"
        >
          <WifiOff className="size-10 text-muted-foreground" />
          <p className="text-sm font-bold">{t("conn_error")}</p>
          <p className="text-xs text-muted-foreground leading-relaxed">{t("conn_error_hint")}</p>
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="mt-1 h-11 px-6 rounded-full bg-primary text-primary-foreground text-sm font-bold active:scale-95 transition-transform disabled:opacity-60 inline-flex items-center gap-2"
          >
            {isFetching && <Loader2 className="size-4 animate-spin" />}
            {t("retry")}
          </button>
        </div>
      </div>
    );
  }
  // logged out: lock screen until the user signs back in (data untouched)
  if (locked) {
    return (
      <>
        {splash}
        <LockScreen name={today?.profile?.displayName ?? ""} />
      </>
    );
  }
  if (today?.profile && !today.profile.onboardingCompleted) {
    return (
      <>
        {splash}
        <OnboardingScreen profile={today.profile} />
      </>
    );
  }

  const isManual = sheet === "manual-food";
  const confirmOpen = pendingFood != null || isManual;

  const handleScanResult = (r: ScanResult, thumb: string | null, full: string | null) => {
    closeSheet(); // close scan sheet
    setPendingFood(scanToPending(r, thumb, full));
  };

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? t("good_morning") : hour < 18 ? t("good_afternoon") : t("good_evening");

  const headerTitle: React.ReactNode =
    tab === "today" ? (
      <>
        {greeting}
        {today?.profile?.displayName ? "، " + today.profile.displayName : ""}{" "}
        <bdi>👋</bdi>
      </>
    ) : tab === "log" ? (
      t("food_log")
    ) : tab === "goals" ? (
      t("tab_goals")
    ) : tab === "progress" ? (
      t("progress")
    ) : tab === "workouts" ? (
      t("workouts")
    ) : (
      t("settings")
    );

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      {splash}
      {/* header */}
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/40 pt-safe">
        <div className="mx-auto max-w-md md:max-w-3xl lg:max-w-4xl px-4 md:px-6 h-16 flex items-center gap-3">
          <h1 className="text-base font-bold truncate flex-1">{headerTitle}</h1>
          <button
            aria-label={theme === "dark" ? t("switch_to_light") : t("switch_to_dark")}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="size-11 grid place-items-center rounded-full hover:bg-secondary transition-colors text-muted-foreground"
          >
            {theme === "dark" ? <SunMedium className="size-5" /> : <Moon className="size-5" />}
          </button>
          <button
            aria-label={t("settings")}
            onClick={() => {
              const returnTab = lastNavTab && lastNavTab !== "settings" ? lastNavTab : "today";
              setTab(tab === "settings" ? returnTab : "settings");
            }}
            className="size-11 grid place-items-center rounded-full hover:bg-secondary transition-colors text-muted-foreground data-[active=true]:text-primary data-[active=true]:bg-accent"
            data-active={tab === "settings"}
          >
            <Settings className="size-5" />
          </button>
        </div>
      </header>

      {/* screens */}
      <main className="flex-1 mx-auto w-full max-w-md md:max-w-3xl lg:max-w-4xl px-4 md:px-6 pb-[var(--dock-clearance)]">
        <GsapEntrance tabKey={tab}>
          {tab === "today" && <TodayScreen />}
          {tab === "log" && (
            <LogScreen
              onPickFood={(f) => {
                setPendingFood(f);
              }}
            />
          )}
          {tab === "progress" && <ProgressScreen />}
          {tab === "goals" && <GoalsScreen />}
          {tab === "workouts" && <WorkoutsScreen />}
          {tab === "settings" && <SettingsScreen />}
        </GsapEntrance>
      </main>

      <BottomNav />

      {/* sheets */}
      <QuickAddSheet />
      <ScanSheet onResult={handleScanResult} />
      <EstimateSheet
        onResult={(r, thumb, full) => {
          closeSheet();
          setPendingFood(estimateToPending(r, thumb, full));
        }}
      />
      <VoiceLogSheet />
      <WaterSheet />
      <WeightSheet />
      <WorkoutSheet />
      <FoodConfirmSheet
        open={confirmOpen}
        food={pendingFood ?? (isManual ? BLANK_MANUAL : null)}
        onClose={() => {
          setPendingFood(null);
          if (isManual) closeSheet();
        }}
      />
      <MealBuilderSheet />
    </div>
  );
}
